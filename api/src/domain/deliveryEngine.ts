import { NotificationEmitError } from "./notificationService";

/**
 * Moteur commun des envois differes (tranche 14) : « revendiquer -> envoyer -> terminer -> relacher -> balayer ».
 * Il remplace quatre copies (annonces, evenements, sondages, acces exterieurs) sans changer leurs comportements.
 *
 *  1. `claim` : revendication atomique ; `null` = rien a faire (deja pris, deja fait, plus du).
 *  2. `run` : l'envoi. Il peut finir sur
 *       - `undefined` / "done"  : on TERMINE (`complete`) ;
 *       - "abandon"            : `run` a deja tout regle (ex. invitation revoquee) : ni terminer ni relacher ;
 *       - "release"            : on RELACHE la revendication sans erreur (rien a envoyer maintenant, reprise au balayage).
 *  3. exception de `run` : la revendication est RELACHEE (la nouvelle tentative demarre aussitot) puis l'exception remonte,
 *     SAUF echec partiel d'emission avec `partial: "complete"` : journalise, puis on termine.
 *  Crash entre 1 et 3 : la revendication expire cote depot (`*_CLAIM_RETRY_MS`) et le balayage reprend.
 */
export type DeliveryRunOutcome = "done" | "abandon" | "release" | void;

export interface ClaimAndDeliverSpec<C> {
  /** Prefixe de journal, ex. "sondage". */
  label: string;
  claim: () => Promise<C | null>;
  run: (claimed: C) => Promise<DeliveryRunOutcome>;
  release: (claimed: C) => Promise<void>;
  /** Pose la marque « termine ». Retourne `false` si la marque n'a pas pu etre posee (revendication perdue). */
  complete: (claimed: C) => Promise<boolean | void>;
  /** Apres une terminaison reussie (ex. invalider l'accueil). */
  afterComplete?: (claimed: C) => Promise<void>;
  /** Echec PARTIEL d'emission : "complete" (journaliser et terminer) ou "release" (journaliser, relacher, relancer). */
  partial: "complete" | "release";
  /** Complement du message de journal (ex. l'etape). */
  detail?: string;
}

export function isPartialEmitFailure(err: unknown): err is NotificationEmitError {
  return err instanceof NotificationEmitError && err.failures.length < err.total;
}

export async function claimAndDeliver<C>(spec: ClaimAndDeliverSpec<C>): Promise<{ delivered: boolean }> {
  const claimed = await spec.claim();
  if (claimed === null) return { delivered: false };
  const where = spec.detail ? `${spec.label} ${spec.detail}` : spec.label;
  let outcome: DeliveryRunOutcome;
  try {
    outcome = await spec.run(claimed);
  } catch (err: unknown) {
    if (isPartialEmitFailure(err)) {
      if (spec.partial === "complete") {
        // eslint-disable-next-line no-console
        console.error(`[${where}] diffusion partielle : ${err.failures.length} destinataire(s) sur ${err.total} non notifié(s)`);
        outcome = "done";
      } else {
        // eslint-disable-next-line no-console
        console.error(`[${where}] diffusion partielle, ${err.failures.length} destinataire(s) sur ${err.total} non notifié(s), reprise planifiée`);
        await safeRelease(spec, claimed);
        throw err;
      }
    } else {
      // Rien n'a pu etre diffuse : on libere la revendication pour qu'une nouvelle tentative demarre aussitot ; la cle de
      // deduplication protege de tout doublon pour les personnes deja notifiees.
      await safeRelease(spec, claimed);
      throw err;
    }
  }
  if (outcome === "abandon") return { delivered: false };
  if (outcome === "release") {
    await spec.release(claimed);
    return { delivered: false };
  }
  const done = await spec.complete(claimed);
  if (done === false) return { delivered: false };
  await spec.afterComplete?.(claimed);
  return { delivered: true };
}

/** Relacher ne doit jamais masquer l'erreur d'origine : un echec du relachement est journalise, l'erreur d'envoi remonte. */
async function safeRelease<C>(spec: ClaimAndDeliverSpec<C>, claimed: C): Promise<void> {
  try {
    await spec.release(claimed);
  } catch (releaseErr: unknown) {
    // eslint-disable-next-line no-console
    console.error(`[${spec.label}] relachement de la revendication impossible (elle expirera)`, releaseErr);
  }
}

/**
 * Balayage : traite chaque element isolement. Un element en echec n'empeche pas les suivants (il sera repris au prochain
 * passage). Retourne le nombre d'elements pour lesquels `fn` a repondu vrai.
 */
export async function sweepEach<T>(
  label: string,
  items: readonly T[],
  idOf: (item: T) => string,
  fn: (item: T) => Promise<boolean>,
  /** Message de journal personnalise (ex. sans donnee personnelle : n'imprimer que le message de l'erreur). */
  describeFailure?: (item: T, err: unknown) => string,
): Promise<number> {
  let count = 0;
  for (const item of items) {
    try {
      if (await fn(item)) count += 1;
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      if (describeFailure) console.error(describeFailure(item, err));
      else console.error(`[${label}] balayage : ${idOf(item)} impossible`, err);
    }
  }
  return count;
}
