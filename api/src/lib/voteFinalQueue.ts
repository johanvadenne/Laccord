import PgBoss from "pg-boss";
import type { VoteFinalRepository } from "../domain/repositories";
import type { VoteFinalService } from "../domain/voteFinalService";

/** Dépouillement planifié du vote final et reprise de la conversion des anciens votes (tranche 14). */
export const SWEEP_VOTE_FINAL_QUEUE = "sweep-vote-final";

/**
 * Toutes les 5 minutes : (1) relance la conversion des anciens votes restants (un sujet en échec au démarrage), (2) clôt et scelle les
 * votes dont l'échéance est passée même si personne ne consulte le sujet. Idempotent : chaque étape revendique sous verrou et relit l'état.
 * L'horloge est lue ICI (bord du système), jamais dans le domaine.
 */
export async function registerVoteFinalWorkers(
  boss: PgBoss,
  deps: { voteFinalService: Pick<VoteFinalService, "sweepDue">; voteFinalRepo: Pick<VoteFinalRepository, "convertLegacyVotes"> },
  options: { sweepCron?: string | null } = {},
): Promise<void> {
  const cron = options.sweepCron === undefined ? "*/5 * * * *" : options.sweepCron;
  if (!cron) return;
  await boss.work(SWEEP_VOTE_FINAL_QUEUE, async () => {
    await runVoteFinalSweep(deps, new Date());
  });
  await boss.schedule(SWEEP_VOTE_FINAL_QUEUE, cron);
}

export async function runVoteFinalSweep(
  deps: { voteFinalService: Pick<VoteFinalService, "sweepDue">; voteFinalRepo: Pick<VoteFinalRepository, "convertLegacyVotes"> },
  now: Date,
): Promise<{ converted: number; closed: number }> {
  const conversion = await deps.voteFinalRepo.convertLegacyVotes(now);
  const closed = await deps.voteFinalService.sweepDue({ now });
  return { converted: conversion.converted + conversion.sealed, closed };
}
