import PgBoss from "pg-boss";
import type { DataExportService, ExportScheduler } from "../domain/dataExportService";

/**
 * Taches differees du compte (tranche 15). Les taches ne portent QUE des identifiants : ni adresse, ni jeton, ni nom dans pg-boss.
 * Elles sont idempotentes (revendication atomique cote depot) : une tache rejouee, trop tot ou apres un arret de l'API est un no-op ;
 * le balayage periodique reprend ce qui a ete manque. Une erreur remontee a pg-boss est NEUTRE (code seul) : le message d'une erreur
 * d'envoi contient souvent l'adresse du destinataire, et pg-boss le conserverait dans sa colonne « output ».
 */
export const PREPARE_EXPORT_QUEUE = "prepare-data-export";
export const ACCOUNT_SWEEP_QUEUE = "sweep-account";

export interface ExportJobData {
  exportId: string;
}

export function createPgBossExportScheduler(boss: PgBoss): ExportScheduler {
  return {
    async enqueuePrepare(exportId) {
      await boss.send(PREPARE_EXPORT_QUEUE, { exportId } satisfies ExportJobData, { singletonKey: `export:${exportId}`, retryLimit: 5, retryDelay: 120, retryBackoff: true });
    },
  };
}

/** Nom du type d'une erreur (jamais son message : il peut citer une adresse, un nom ou un jeton). */
export function errorKind(err: unknown): string {
  return err instanceof Error ? err.name : typeof err;
}

/** Transforme toute erreur en erreur neutre : seul un code court est conserve ; le NOM du type d'erreur est journalise, jamais le message. */
export async function neutralErrors<T>(code: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error(`[${code}] ${errorKind(err)}`);
    throw new Error(code);
  }
}

export interface SweepStep {
  label: string;
  run: (now: Date) => Promise<unknown>;
}

/**
 * Execute les etapes du balayage dans l'ordre, CHACUNE isolee : l'echec d'une etape (ex. envoi des exports) n'empeche pas les suivantes
 * (en particulier la suppression des comptes arrivee a echeance, placee en premier). Une erreur agregee neutre est relancee a la fin pour que
 * pg-boss la voie ; seul le nom du type d'erreur est journalise.
 */
export async function runSweepSteps(steps: SweepStep[], now: Date): Promise<string[]> {
  const failed: string[] = [];
  for (const step of steps) {
    try {
      await step.run(now);
    } catch (err: unknown) {
      failed.push(step.label);
      // eslint-disable-next-line no-console
      console.error(`[sweep-account] etape « ${step.label} » en echec : ${errorKind(err)}`);
    }
  }
  return failed;
}

export async function registerAccountWorkers(
  boss: PgBoss,
  services: { exports: Pick<DataExportService, "prepare">; sweepSteps: SweepStep[] },
  options: { sweepCron?: string | null } = {},
): Promise<void> {
  // L'horloge est lue ICI (bord du systeme), jamais dans le domaine.
  await boss.work<ExportJobData>(PREPARE_EXPORT_QUEUE, async (job) => {
    await neutralErrors("EXPORT_PREPARE_FAILED", () => services.exports.prepare({ exportId: job.data.exportId, now: new Date() }));
  });
  const cron = options.sweepCron === undefined ? "*/5 * * * *" : options.sweepCron;
  if (cron) {
    await boss.work(ACCOUNT_SWEEP_QUEUE, async () => {
      const failed = await runSweepSteps(services.sweepSteps, new Date());
      if (failed.length > 0) throw new Error(`ACCOUNT_SWEEP_FAILED:${failed.length}`);
    });
    await boss.schedule(ACCOUNT_SWEEP_QUEUE, cron);
  }
}
