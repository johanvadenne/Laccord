    import { canCreateEvent } from "./eventLifecycle";
    import type { EventSchedulerPort } from "./eventSchedulerPort";
    import { claimAndDeliver, sweepEach } from "./deliveryEngine";
    import { listActiveMemberships } from "./groupRecipients";
    import type { HomeInvalidator } from "./homeInvalidation";
    import { NotificationEmitError, type NotificationService } from "./notificationService";
    import { formatParisWhen } from "./parisTime";
    import type { EventRepository, GroupRepository, ModerationRepository } from "./repositories";
    import type { CalendarEvent, CalendarEventResponse, NotificationType } from "./types";

    /**
     * Tranche 10 : diffusion des notifications d'événement, avec les garanties posées en tranche 9 pour les annonces.
     *
     *  - AVIS (proposition, publication, modification, annulation, refus) : `noticeRevision` est incrémentée à chaque
     *    changement à notifier ; la diffusion revendique la révision (atomique), émet, puis marque `noticedRevision`
     *    APRÈS l'émission. Une revendication jamais terminée (crash) expire et le balayage reprend ; un rejeu ne crée ni
     *    doublon (clé de déduplication par personne, type et révision) ni second e-mail.
     *  - RAPPEL DE LA VEILLE : `rappelAt` est dû, revendiqué atomiquement, émis puis marqué envoyé. Annulé, déplacé,
     *    terminé ou déjà envoyé : rien. Les droits (membre actif, non suspendu) sont relus à l'envoi.
     *  - PROMOTION (liste d'attente) : `promuAt` posé dans la transaction de promotion ; `promuNotifieAt` APRÈS l'émission,
     *    le balayage reprend les promotions jamais notifiées.
     *  - Un échec d'émission n'annule jamais l'opération métier : il est journalisé et une relance est planifiée.
     */

    export const NOTICE_CLAIM_RETRY_MS = 10 * 60 * 1000;
    /** Fenêtre de calme : les modifications rapprochées d'un événement sont fusionnées en UN avis, diffusé 2 minutes après la dernière. */
    export const NOTICE_QUIET_MS = 2 * 60 * 1000;
    /** Avis de modification notifiés au plus 3 fois par heure et par événement (au-delà : modification enregistrée sans nouvel avis). */
    export const NOTICE_MAX_PER_HOUR = 3;
    export const REMINDER_CLAIM_RETRY_MS = 10 * 60 * 1000;
    /** Une promotion récente est laissée à l'émission immédiate ; au-delà, le balayage la reprend. */
    export const PROMOTION_RETRY_MS = 5 * 60 * 1000;
    const IMMEDIATE_RETRY_DELAY_MS = 30 * 1000;
    const SWEEP_LIMIT = 50;

    export interface EventNotifier {
      /** Diffuse l'avis de la révision courante (idempotent) ; lève seulement si RIEN n'a pu être diffusé. */
      deliverNotice(input: { eventId: string; now: Date }): Promise<{ delivered: boolean }>;
      /** Après une écriture : diffusion immédiate, un échec est journalisé et une relance planifiée (jamais propagé). */
      deliverNoticeAfterWrite(input: { eventId: string; now: Date }): Promise<void>;
      /** Rappel de la veille (idempotent) : annulé, déplacé, passé ou déjà envoyé -> rien. */
      sendReminderDue(input: { eventId: string; now: Date }): Promise<{ sent: boolean }>;
      /** Notifie les personnes promues depuis la liste d'attente (idempotent). */
      notifyPromotions(input: { event: CalendarEvent; promoted: CalendarEventResponse[]; now: Date }): Promise<void>;
      /** Prévient la personne dont un organisateur vient de retirer la réponse (ou la place en liste d'attente). */
      notifyResponseRemoved(input: { event: CalendarEvent; userId: string; actorUserId: string; state: CalendarEventResponse["reponse"]; now: Date }): Promise<void>;
      /** Planifie le rappel de la veille (`event.rappelAt`), sans effet s'il n'y en a pas. */
      scheduleReminder(event: Pick<CalendarEvent, "id" | "rappelAt">): Promise<void>;
      /** Filet périodique : avis, rappels et promotions jamais terminés. */
      sweepDue(input: { now: Date; limit?: number }): Promise<{ notices: number; reminders: number; promotions: number }>;
    }

    const NOTICE_TYPE: Record<CalendarEvent["noticeKind"], NotificationType | null> = {
      PROPOSE: "EVENEMENT_PROPOSE",
      PUBLIE: "EVENEMENT_PUBLIE",
      MODIFIE: "EVENEMENT_MODIFIE",
      ANNULE: "EVENEMENT_ANNULE",
      REFUSE: null,
    };

    export function eventLink(event: Pick<CalendarEvent, "groupId" | "id">): string {
      return `/groupes/${event.groupId}/evenements/${event.id}`;
    }

    export function createEventNotifier(deps: {
      groupRepo: GroupRepository;
      eventRepo: EventRepository;
      notificationService?: NotificationService;
      homeInvalidator?: HomeInvalidator;
      scheduler?: EventSchedulerPort;
      moderationRepo?: ModerationRepository;
    }): EventNotifier {
      const { groupRepo, eventRepo, notificationService, homeInvalidator, scheduler, moderationRepo } = deps;

      async function deliverNotice({ eventId, now }: { eventId: string; now: Date }): Promise<{ delivered: boolean }> {
        return claimAndDeliver({
          label: "evenement",
          detail: "avis",
          // Échec partiel : revendication relâchée et reprise ; la clé de déduplication protège les personnes déjà notifiées.
          partial: "release",
          claim: () => eventRepo.claimNotice(eventId, now, NOTICE_CLAIM_RETRY_MS),
      run: (claimed) => sendNotice(claimed, claimed.noticeRevision, now),
      release: (claimed) => eventRepo.releaseNoticeClaim(claimed.id, claimed.noticeClaimedAt ?? now),
      complete: async (claimed) => {
        await eventRepo.completeNotice(claimed.id, claimed.noticeClaimedAt ?? now, claimed.noticeRevision);
      },
      afterComplete: async (claimed) => {
        if (claimed.noticeKind === "PROPOSE") await homeInvalidator?.invalidate({ groupId: claimed.groupId, audience: "MANAGERS" });
        else await homeInvalidator?.invalidate({ groupId: claimed.groupId });
      },
    });
  }

  async function sendNotice(event: CalendarEvent, revision: number, now: Date): Promise<void> {
    if (!notificationService) return;
    const group = await groupRepo.findGroupById(event.groupId);
    if (!group) return;
    const detail = event.noticeDetail;
    // Modification dont les changements se sont annulés (retour à l'état précédent) : rien à dire.
    if (event.noticeKind === "MODIFIE" && (detail?.changes?.length ?? 0) === 0) return;
    const link = eventLink(event);
    const context = { evenementTitre: event.titre, evenementQuand: formatParisWhen(event.startsAt), groupName: group.name };
    const active = await listActiveMemberships(groupRepo, moderationRepo, event.groupId, now);
    const activeIds = new Set(active.map((m) => m.userId));

    switch (event.noticeKind) {
      case "PROPOSE": {
        const managers = active.filter((m) => m.role === "ADMINISTRATEUR" || m.role === "MODERATEUR").map((m) => m.userId);
        await notificationService.emit({
          type: "EVENEMENT_PROPOSE",
          actorUserId: event.createdByUserId,
          recipientUserIds: managers,
          groupId: event.groupId,
          lienUrl: link,
          important: false,
          dedupKey: `EVENEMENT_PROPOSE:${event.id}:${revision}`,
          groupable: false,
          context,
          now,
        });
        return;
      }
      case "PUBLIE": {
        if (!detail?.fromProposal) {
          // Droits relus à l'heure de la diffusion : un organisateur rétrogradé, exclu ou suspendu entre-temps
          // n'envoie plus rien (la publication elle-même reste).
          const organizer = await groupRepo.findMembership(event.organizerUserId, event.groupId, now);
          if (!canCreateEvent(organizer)) {
            // eslint-disable-next-line no-console
            console.error(`[evenement] ${event.id} : l'auteur n'a plus le droit de publier, aucune notification`);
            return;
          }
        }
        // Ni l'organisateur, ni l'auteur de la proposition, ni la personne qui vient de valider.
        const recipients = active
          .map((m) => m.userId)
          .filter((id) => id !== event.organizerUserId && id !== event.createdByUserId && id !== detail?.actorUserId);
        await notificationService.emit({
          type: "EVENEMENT_PUBLIE",
          actorUserId: event.organizerUserId,
          recipientUserIds: recipients,
          groupId: event.groupId,
          lienUrl: link,
          important: false,
          dedupKey: `EVENEMENT_PUBLIE:${event.id}:${revision}`,
          groupable: false,
          context,
          now,
        });
        if (detail?.fromProposal && activeIds.has(event.createdByUserId)) {
          await notificationService.emit({
            type: "EVENEMENT_DECISION",
            actorUserId: detail.actorUserId ?? null,
            recipientUserIds: [event.createdByUserId],
            groupId: event.groupId,
            lienUrl: link,
            important: true,
            dedupKey: `EVENEMENT_DECISION:${event.id}:${revision}`,
            groupable: false,
            context: { ...context, evenementDecision: "VALIDEE" },
            now,
          });
        }
        return;
      }
      case "REFUSE": {
        if (!activeIds.has(event.createdByUserId)) return;
        await notificationService.emit({
          type: "EVENEMENT_DECISION",
          actorUserId: detail?.actorUserId ?? null,
          recipientUserIds: [event.createdByUserId],
          groupId: event.groupId,
          lienUrl: link,
          important: true,
          dedupKey: `EVENEMENT_DECISION:${event.id}:${revision}`,
          groupable: false,
          context: { ...context, evenementDecision: "REFUSEE", motif: event.motifRefus },
          now,
        });
        return;
      }
      case "MODIFIE":
      case "ANNULE": {
        const type = NOTICE_TYPE[event.noticeKind];
        if (!type) return;
        // « Je viens » et « Peut-être » (R-1070) ; à l'annulation, les personnes en liste d'attente sont prévenues aussi.
        const kinds = event.noticeKind === "ANNULE" ? ["VIENT", "PEUT_ETRE", "EN_ATTENTE"] : ["VIENT", "PEUT_ETRE"];
        const responses = await eventRepo.listResponses(event.id);
        const recipients = responses.filter((r) => kinds.includes(r.reponse) && activeIds.has(r.userId)).map((r) => r.userId);
        await notificationService.emit({
          type,
          actorUserId: detail?.actorUserId ?? null,
          recipientUserIds: recipients,
          groupId: event.groupId,
          lienUrl: link,
          important: true,
          dedupKey: `${type}:${event.id}:${revision}`,
          groupable: false,
          context: { ...context, evenementChangements: detail?.changes ?? [], motif: event.motifAnnulation },
          now,
        });
        return;
      }
    }
  }

  async function deliverNoticeAfterWrite({ eventId, now }: { eventId: string; now: Date }): Promise<void> {
    try {
      const { delivered } = await deliverNotice({ eventId, now });
      if (!delivered) {
        // Modification dans la fenêtre de calme : la diffusion est planifiée à la fin de la fenêtre.
        const pending = await eventRepo.findById(eventId);
        if (pending && pending.noticedRevision < pending.noticeRevision && pending.noticeDueAt && pending.noticeDueAt.getTime() > now.getTime()) {
          await scheduler?.scheduleNotice({ eventId, at: pending.noticeDueAt });
        }
      }
    } catch (err: unknown) {
      // L'opération est faite : une relance rapprochée est planifiée, le balayage périodique reste le filet.
      // eslint-disable-next-line no-console
      console.error("[evenement] diffusion impossible, nouvelle tentative planifiée", err);
      try {
        await scheduler?.scheduleNotice({ eventId, at: new Date(now.getTime() + IMMEDIATE_RETRY_DELAY_MS) });
      } catch {
        // Le balayage périodique reste le filet.
      }
    }
  }

  async function sendReminderDue({ eventId, now }: { eventId: string; now: Date }): Promise<{ sent: boolean }> {
    const { delivered } = await claimAndDeliver({
      label: "evenement",
      detail: "rappel",
      partial: "release",
      claim: async () => {
        const claimed = await eventRepo.claimReminder(eventId, now, REMINDER_CLAIM_RETRY_MS);
        return claimed && claimed.rappelAt !== null ? claimed : null;
      },
      run: async (claimed) => {
        if (notificationService) {
          const group = await groupRepo.findGroupById(claimed.groupId);
          if (group) {
            // Droits relus à l'envoi : membre actif non suspendu seulement.
            const active = await listActiveMemberships(groupRepo, moderationRepo, claimed.groupId, now);
            const activeIds = new Set(active.map((m) => m.userId));
            const responses = await eventRepo.listResponses(claimed.id);
            const recipients = responses.filter((r) => (r.reponse === "VIENT" || r.reponse === "PEUT_ETRE") && activeIds.has(r.userId)).map((r) => r.userId);
            await notificationService.emit({
              type: "EVENEMENT_RAPPEL",
              actorUserId: null,
              recipientUserIds: recipients,
              groupId: claimed.groupId,
              lienUrl: eventLink(claimed),
              important: true,
              // Une date différente (événement déplacé) donne une autre clé : le rappel suit la nouvelle date.
              dedupKey: `EVENEMENT_RAPPEL:${claimed.id}:${claimed.rappelAt?.getTime() ?? 0}`,
              groupable: false,
              context: { evenementTitre: claimed.titre, evenementQuand: formatParisWhen(claimed.startsAt), groupName: group.name },
              now,
            });
          }
        }
      },
      release: (claimed) => eventRepo.releaseReminderClaim(claimed.id, claimed.rappelClaimedAt ?? now),
      complete: async (claimed) => {
        await eventRepo.completeReminder(claimed.id, claimed.rappelClaimedAt ?? now, now);
      },
    });
    return { sent: delivered };
  }

  async function notifyPromotions({ event, promoted, now }: { event: CalendarEvent; promoted: CalendarEventResponse[]; now: Date }): Promise<void> {
    if (promoted.length === 0) return;
    const active = await listActiveMemberships(groupRepo, moderationRepo, event.groupId, now);
    const activeIds = new Set(active.map((m) => m.userId));
    for (const response of promoted) {
      if (response.promuAt === null) continue;
      try {
        // Seule une place encore occupée, sur un événement encore publié, donne lieu à une notification.
        if (notificationService && event.status === "PUBLIE" && response.reponse === "VIENT" && activeIds.has(response.userId)) {
          await notificationService.emit({
            type: "EVENEMENT_PLACE_LIBEREE",
            actorUserId: null,
            recipientUserIds: [response.userId],
            groupId: event.groupId,
            lienUrl: eventLink(event),
            important: true,
            dedupKey: `EVENEMENT_PLACE_LIBEREE:${event.id}:${response.promuAt.getTime()}`,
            groupable: false,
            context: { evenementTitre: event.titre, evenementQuand: formatParisWhen(event.startsAt) },
            now,
          });
        }
        await eventRepo.markPromotionNotified(event.id, response.userId, response.promuAt, now);
      } catch (err: unknown) {
        // La promotion est déjà enregistrée : l'échec est journalisé et compté, le balayage reprendra cette personne.
        // eslint-disable-next-line no-console
        console.error(`[evenement] promotion de ${response.userId} sur ${event.id} : notification non émise`, err);
        try {
          await eventRepo.recordPromotionFailure(event.id, response.userId, response.promuAt);
        } catch {
          // Le balayage reprendra de toute façon.
        }
      }
    }
  }

  async function notifyResponseRemoved({ event, userId, actorUserId, state, now }: { event: CalendarEvent; userId: string; actorUserId: string; state: CalendarEventResponse["reponse"]; now: Date }): Promise<void> {
    if (!notificationService || userId === actorUserId) return;
    try {
      const active = await listActiveMemberships(groupRepo, moderationRepo, event.groupId, now);
      if (!active.some((m) => m.userId === userId)) return;
      await notificationService.emit({
        type: "EVENEMENT_DECISION",
        actorUserId,
        recipientUserIds: [userId],
        groupId: event.groupId,
        lienUrl: eventLink(event),
        important: true,
        dedupKey: `EVENEMENT_REPONSE_RETIREE:${event.id}:${userId}:${now.getTime()}`,
        groupable: false,
        context: { evenementTitre: event.titre, evenementQuand: formatParisWhen(event.startsAt), evenementDecision: state === "EN_ATTENTE" ? "ATTENTE_RETIREE" : "REPONSE_RETIREE" },
        now,
      });
    } catch (err: unknown) {
      // Le retrait est fait : une notification manquée est journalisée.
      // eslint-disable-next-line no-console
      console.error(`[evenement] retrait de la réponse de ${userId} sur ${event.id} : notification non émise`, err);
    }
  }

  async function scheduleReminder(event: Pick<CalendarEvent, "id" | "rappelAt">): Promise<void> {
    if (!scheduler || event.rappelAt === null) return;
    try {
      await scheduler.scheduleReminder({ eventId: event.id, at: event.rappelAt });
    } catch (err: unknown) {
      // Filet : `sweepDue` enverra le rappel à l'heure même si la planification a échoué.
      // eslint-disable-next-line no-console
      console.error("[evenement] planification du rappel impossible (le filet périodique prendra le relais)", err);
    }
  }

  return {
    deliverNotice,
    deliverNoticeAfterWrite,
    sendReminderDue,
    notifyPromotions,
    notifyResponseRemoved,
    scheduleReminder,

    async sweepDue({ now, limit = SWEEP_LIMIT }) {
      const notices = await sweepEach("evenement avis", await eventRepo.listNoticePending(now, limit, NOTICE_CLAIM_RETRY_MS), (e) => e.id, async (e) => (await deliverNotice({ eventId: e.id, now })).delivered);
      const reminders = await sweepEach("evenement rappel", await eventRepo.listReminderDue(now, limit, REMINDER_CLAIM_RETRY_MS), (e) => e.id, async (e) => (await sendReminderDue({ eventId: e.id, now })).sent);
      let promotions = 0;
      const pending = await eventRepo.listPendingPromotions(new Date(now.getTime() - PROMOTION_RETRY_MS), limit);
      const byEvent = new Map<string, CalendarEventResponse[]>();
      for (const r of pending) byEvent.set(r.eventId, [...(byEvent.get(r.eventId) ?? []), r]);
      for (const [eventId, list] of byEvent) {
        const event = await eventRepo.findById(eventId);
        if (!event) continue;
        await notifyPromotions({ event, promoted: list, now });
        promotions += list.length;
      }
      return { notices, reminders, promotions };
    },
  };
}
