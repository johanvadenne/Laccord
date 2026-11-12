import { claimAndDeliver, sweepEach } from "./deliveryEngine";
import { listActiveMemberships } from "./groupRecipients";
import type { HomeInvalidator } from "./homeInvalidation";
import type { NotificationService } from "./notificationService";
import { pollEndInstant } from "./pollLifecycle";
import type { PollSchedulerPort } from "./pollSchedulerPort";
import type { GroupRepository, ModerationRepository, PollDeliveryStage, PollRepository } from "./repositories";
import type { Poll } from "./types";

/**
 * Tranche 11 : diffusion des notifications de sondage, avec les garanties posées en tranches 9 et 10.
 *
 *  - Trois étapes : PUBLICATION (nouveau sondage), RAPPEL (24 h avant la clôture, aux non-répondants) et RÉSULTATS (à la
 *    clôture : échéance atteinte ou clôture anticipée). Chacune est REVENDIQUÉE atomiquement, émise, puis marquée terminée
 *    APRÈS l'émission : une revendication jamais terminée (crash) expire et le balayage reprend, sans doublon (clé de
 *    déduplication par personne et par objet source) ni second e-mail.
 *  - Les droits (membre actif non suspendu) sont relus à l'envoi : un membre parti entre-temps ne reçoit rien.
 *  - Un échec d'émission n'annule jamais l'opération métier : il est journalisé et une relance est planifiée.
 *  - Aucun titre ni aucune notification ne contient une réponse, un résultat ou un nom de répondant.
 */

export const POLL_CLAIM_RETRY_MS = 10 * 60 * 1000;
const IMMEDIATE_RETRY_DELAY_MS = 30 * 1000;
const SWEEP_LIMIT = 50;
const RESULTS_DELAY_MS = 1000;

/** Instant de la revendication de l'étape (celui que le dépôt compare à la terminaison / au relâchement). */
function claimedAtOf(poll: Poll, stage: PollDeliveryStage, now: Date): Date {
  return (stage === "publish" ? poll.publishClaimedAt : stage === "reminder" ? poll.reminderClaimedAt : poll.resultsClaimedAt) ?? now;
}

export interface PollNotifier {
  /** Diffuse l'étape (idempotent) ; lève seulement si RIEN n'a pu être diffusé. */
  deliver(input: { pollId: string; stage: PollDeliveryStage; now: Date }): Promise<{ delivered: boolean }>;
  /** Après une écriture : diffusion immédiate, un échec est journalisé et une relance planifiée (jamais propagé). */
  deliverAfterWrite(input: { pollId: string; stage: PollDeliveryStage; now: Date }): Promise<void>;
  /** Planifie le rappel (24 h avant) et la diffusion des résultats à l'échéance. */
  scheduleLifecycle(poll: Pick<Poll, "id" | "reminderAt" | "endsAt">): Promise<void>;
  /** Filet périodique : étapes dues jamais terminées (planification perdue, arrêt prolongé, crash). */
  sweepDue(input: { now: Date; limit?: number }): Promise<{ publish: number; reminder: number; results: number }>;
}

export function pollLink(poll: Pick<Poll, "groupId" | "id">): string {
  return `/groupes/${poll.groupId}/sondages/${poll.id}`;
}

export function createPollNotifier(deps: {
  groupRepo: GroupRepository;
  pollRepo: PollRepository;
  notificationService?: NotificationService;
  homeInvalidator?: HomeInvalidator;
  scheduler?: PollSchedulerPort;
  moderationRepo?: ModerationRepository;
}): PollNotifier {
  const { groupRepo, pollRepo, notificationService, homeInvalidator, scheduler, moderationRepo } = deps;

  async function send(poll: Poll, stage: PollDeliveryStage, now: Date): Promise<void> {
    if (!notificationService) return;
    const group = await groupRepo.findGroupById(poll.groupId);
    if (!group) return;
    const active = await listActiveMemberships(groupRepo, moderationRepo, poll.groupId, now);
    const context = { sondageQuestion: poll.question, groupName: group.name };
    // Resultats : destinataires BORNES a la fin du sondage (un rejeu ne notifie pas un membre arrive apres la cloture).
    const endedAt = pollEndInstant(poll);
    const link = pollLink(poll);

    if (stage === "publish") {
      // Droits relus : un auteur qui n'est plus administrateur ou modérateur actif n'annonce plus rien (le sondage reste).
      const author = active.find((m) => m.userId === poll.createdByUserId);
      if (!author || (author.role !== "ADMINISTRATEUR" && author.role !== "MODERATEUR")) {
        // eslint-disable-next-line no-console
        console.error(`[sondage] ${poll.id} : l'auteur n'a plus le droit de publier, aucune notification`);
        return;
      }
      await notificationService.emit({
        type: "SONDAGE_PUBLIE",
        actorUserId: poll.createdByUserId,
        recipientUserIds: active.map((m) => m.userId).filter((id) => id !== poll.createdByUserId),
        groupId: poll.groupId,
        lienUrl: link,
        important: false,
        dedupKey: `SONDAGE_PUBLIE:${poll.id}`,
        groupable: false,
        context,
        now,
      });
      return;
    }

    if (stage === "reminder") {
      // Seulement les NON-répondants encore membres actifs (le sondage est encore ouvert, vérifié à la revendication).
      // Une seule lecture pour tout le groupe (pas une requête par membre).
      const answered = await pollRepo.listParticipantIds(poll.id);
      await notificationService.emit({
        type: "SONDAGE_RAPPEL",
        actorUserId: null,
        recipientUserIds: active.map((m) => m.userId).filter((id) => !answered.has(id)),
        groupId: poll.groupId,
        lienUrl: link,
        important: false,
        dedupKey: `SONDAGE_RAPPEL:${poll.id}:${poll.reminderAt?.getTime() ?? 0}`,
        groupable: false,
        context,
        now,
      });
      return;
    }

    // Résultats : à tous les membres actifs, sauf la personne qui a clôturé (elle vient de le faire). Sondage anonyme sous le
    // seuil de répondants : on prévient que le sondage est terminé SANS annoncer de résultats (il n'y en a pas à afficher).
    const respondents = await pollRepo.countRespondents(poll.id, poll.anonyme);
    const masked = poll.anonyme && respondents < poll.anonMinRespondents;
    await notificationService.emit({
      type: "SONDAGE_RESULTATS",
      actorUserId: poll.closedByUserId,
      recipientUserIds: active.filter((m) => m.createdAt.getTime() <= endedAt.getTime()).map((m) => m.userId),
      groupId: poll.groupId,
      lienUrl: link,
      important: false,
      dedupKey: `SONDAGE_RESULTATS:${poll.id}`,
      groupable: false,
      context: { ...context, sondageSansResultats: masked },
      now,
    });
  }

  async function deliver({ pollId, stage, now }: { pollId: string; stage: PollDeliveryStage; now: Date }): Promise<{ delivered: boolean }> {
    return claimAndDeliver({
      label: "sondage",
      detail: stage,
      // Un échec partiel relâche aussi la revendication : la reprise ne notifie que les personnes manquantes (clé de déduplication).
      partial: "release",
      claim: () => pollRepo.claimDelivery(stage, pollId, now, POLL_CLAIM_RETRY_MS),
      run: async (claimed) => {
        // Sondage anonyme : les bulletins sont scellés AVANT toute notification de résultats (idempotent, sous verrou).
        if (stage === "results" && claimed.anonyme) await pollRepo.sealBallots(claimed.id, now);
        await send(claimed, stage, now);
      },
      release: (claimed) => pollRepo.releaseDeliveryClaim(stage, pollId, claimedAtOf(claimed, stage, now)),
      complete: async (claimed) => {
        await pollRepo.completeDelivery(stage, pollId, claimedAtOf(claimed, stage, now), now);
      },
      afterComplete: async (claimed) => {
        await homeInvalidator?.invalidate({ groupId: claimed.groupId });
      },
    });
  }

  async function deliverAfterWrite({ pollId, stage, now }: { pollId: string; stage: PollDeliveryStage; now: Date }): Promise<void> {
    try {
      await deliver({ pollId, stage, now });
    } catch (err: unknown) {
      // L'opération est faite : une relance rapprochée est planifiée, le balayage périodique reste le filet.
      // eslint-disable-next-line no-console
      console.error(`[sondage] diffusion (${stage}) impossible, nouvelle tentative planifiée`, err);
      try {
        await scheduler?.scheduleDelivery({ pollId, stage, at: new Date(now.getTime() + IMMEDIATE_RETRY_DELAY_MS) });
      } catch {
        // Le balayage périodique reste le filet.
      }
    }
  }

  return {
    deliver,
    deliverAfterWrite,

    async scheduleLifecycle(poll) {
      if (!scheduler) return;
      try {
        if (poll.reminderAt) await scheduler.scheduleDelivery({ pollId: poll.id, stage: "reminder", at: poll.reminderAt });
        // Une seconde APRES l'echeance : la tache ne part jamais avant que le sondage soit terminé.
        await scheduler.scheduleDelivery({ pollId: poll.id, stage: "results", at: new Date(poll.endsAt.getTime() + RESULTS_DELAY_MS) });
      } catch (err: unknown) {
        // Filet : `sweepDue` enverra le rappel et les résultats à l'heure même si la planification a échoué.
        // eslint-disable-next-line no-console
        console.error("[sondage] planification impossible (le filet périodique prendra le relais)", err);
      }
    },

    async sweepDue({ now, limit = SWEEP_LIMIT }) {
      // Publication et rappel d'un sondage termine n'ont plus de sens : marques abandonnes, ils sortent des balayages.
      await pollRepo.abandonEndedStages(now);
      const done = { publish: 0, reminder: 0, results: 0 };
      for (const stage of ["publish", "reminder", "results"] as const) {
        done[stage] = await sweepEach(
          `sondage ${stage}`,
          await pollRepo.listDeliveryDue(stage, now, limit, POLL_CLAIM_RETRY_MS),
          (poll) => poll.id,
          async (poll) => (await deliver({ pollId: poll.id, stage, now })).delivered,
        );
      }
      return done;
    },
  };
}
