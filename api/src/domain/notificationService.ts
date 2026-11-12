import { nameInGroup } from "./memberNames";
import {
  groupByDay,
  isGroupable,
  renderTitre,
  resolveActorLabel,
  resolveEffectiveCanalEmail,
  shouldSendEmail,
  type NotificationTemplateContext,
} from "./notificationLifecycle";
import { isActiveMember } from "./permissions";
import type { AuthRepository, GroupRepository, NotificationRepository } from "./repositories";
import type { NotificationMailPort } from "./notificationMailPort";
import type { RealtimePort } from "./realtimePort";
import {
  fail,
  ok,
  type GroupNotificationMode,
  type GroupNotificationPreference,
  type Notification,
  type NotificationCanalEmail,
  type NotificationType,
  type Result,
} from "./types";

export type NotificationError = "FORBIDDEN" | "NOT_FOUND";

/**
 * Échec d'une émission pour une partie (ou la totalité) des destinataires. Les autres destinataires ont, eux,
 * bien été traités (chaque personne est indépendante des autres) : l'appelant décide de réessayer ou non.
 */
export class NotificationEmitError extends Error {
  constructor(
    readonly failures: Array<{ userId: string; error: unknown }>,
    readonly total: number,
  ) {
    super(`Notification non émise pour ${failures.length} destinataire(s) sur ${total}.`);
    this.name = "NotificationEmitError";
  }
}

export interface EmitNotificationInput {
  type: NotificationType;
  /** R-1614 : toujours exclu des destinataires par `emit`, quel que soit l'appelant. */
  actorUserId: string | null;
  /** R-1622 : si vrai, jamais de nom réel dans le titre, quel que soit `actorUserId`. */
  actorAnonyme?: boolean;
  recipientUserIds: string[];
  groupId: string;
  sujetId?: string | null;
  lienUrl: string;
  important: boolean;
  /**
   * Tranche 9 (R-1021) : envoie l'e-mail même si la préférence effective du destinataire est `AUCUNE`
   * (annonce urgente). Ne contourne JAMAIS l'absence d'adresse e-mail exploitable (utilisateur introuvable, adresse vide ou invalide).
   */
  forceEmail?: boolean;
  /**
   * Tranche 9 : clé de déduplication (notification d'annonce). Une seule notification par personne et par annonce,
   * même si l'émission est rejouée après un crash : le rejeu ne ré-annonce rien et n'envoie pas deux fois l'e-mail.
   */
  announcementId?: string;
  /**
   * Tranche 10 : clé de déduplication générique par objet source et occurrence (ex. `EVENEMENT_RAPPEL:<événement>:<rappel>`).
   * Même garantie que `announcementId` : une seule notification par personne et par clé, un rejeu ne ré-annonce rien
   * et n'envoie pas deux fois l'e-mail.
   */
  dedupKey?: string;
  /** Faux : chaque émission crée sa propre notification (jamais regroupée, ex. annonces dont le titre doit rester lisible). Vrai par défaut. */
  groupable?: boolean;
  context: NotificationTemplateContext;
  now: Date;
}

export interface NotificationDayGroup {
  day: string;
  notifications: Notification[];
}

/** Pagination du centre de notifications : page par défaut et plafond (la liste n'est plus jamais illimitée). */
export const NOTIFICATIONS_PAGE_DEFAULT = 100;
export const NOTIFICATIONS_PAGE_MAX = 200;
/** Décalage maximal accepté (un OFFSET profond coûte cher) : au-delà, 400. */
export const NOTIFICATIONS_OFFSET_MAX = 10_000;

export interface NotificationService {
  /**
   * Point d'émission centralisé unique (gan-harness/spec.md, "Émission et
   * règles d'envoi") : tout déclencheur futur n'a qu'à appeler cette méthode,
   * jamais de nouvelle route exposée directement (voir Permissions).
   */
  emit(input: EmitNotificationInput): Promise<void>;

  /** Marque lues les notifications « nouvelle demande d'adhésion » d'un groupe (plus aucune demande en attente à traiter). */
  resolveMembershipRequestNotifications(input: { groupId: string; now: Date }): Promise<void>;

  /** Page de notifications (du plus récent au plus ancien), regroupées par jour ; `total` = toutes les notifications correspondantes. */
  listForUser(input: { userId: string; groupId?: string | null; limit?: number; offset?: number }): Promise<{ days: NotificationDayGroup[]; total: number }>;

  getUnreadCount(input: { userId: string }): Promise<number>;

  markRead(input: { notificationId: string; requestingUserId: string; now: Date }): Promise<Result<Notification, NotificationError>>;

  markAllRead(input: {
    requestingUserId: string;
    groupId?: string | null;
    now: Date;
  }): Promise<Result<{ count: number }, NotificationError>>;

  getGeneralPreference(input: { userId: string }): Promise<NotificationCanalEmail>;

  setGeneralPreference(input: { userId: string; canalEmail: NotificationCanalEmail; now: Date }): Promise<NotificationCanalEmail>;

  listGroupPreferences(input: { userId: string }): Promise<GroupNotificationPreference[]>;

  setGroupPreference(input: {
    userId: string;
    groupId: string;
    mode: GroupNotificationMode;
    now: Date;
  }): Promise<Result<GroupNotificationPreference, NotificationError>>;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Format minimal : un seul « @ », du texte de part et d'autre, aucun espace ni saut de ligne. */
export function isDeliverableEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(value);
}

/** Objet d'e-mail sur une seule ligne : aucun saut de ligne ne peut injecter d'en-tête. */
function singleLine(value: string): string {
  return value.replace(/[\x0d\x0a\u{2028}\u{2029}]+/gu, " ").trim();
}

function renderEmailHtml(subject: string, lienUrl: string): string {
  return `<p>${escapeHtml(subject)}</p><p><a href="${escapeHtml(lienUrl)}">Voir dans Laccord</a></p>`;
}

export function createNotificationService(deps: {
  groupRepo: GroupRepository;
  notificationRepo: NotificationRepository;
  authRepo: Pick<AuthRepository, "findUserById">;
  mail: NotificationMailPort;
  realtime: RealtimePort;
  /** Base pour construire un lien absolu dans l'e-mail (jamais un chemin relatif dans un message envoyé hors navigateur). */
  webBaseUrl: string;
}): NotificationService {
  const { groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl } = deps;

  async function resolveEffectivePreference(userId: string, groupId: string): Promise<NotificationCanalEmail> {
    const [general, groupPref] = await Promise.all([
      notificationRepo.getPreference(userId),
      notificationRepo.getGroupPreference(userId, groupId),
    ]);
    return resolveEffectiveCanalEmail(general?.canalEmail ?? "IMPORTANTES", groupPref?.mode ?? "DEFAUT");
  }

  async function resolveActorLabelFor(actorUserId: string | null, actorAnonyme: boolean, groupId: string): Promise<string | null> {
    if (actorAnonyme || !actorUserId) return resolveActorLabel(null, actorAnonyme);
    const user = await authRepo.findUserById(actorUserId);
    // Tranche 15 (R-1301) : le nom choisi DANS CE GROUPE prime sur le nom principal.
    const membership = (await groupRepo.findMembershipsByUserIds(groupId, [actorUserId]))[0];
    const group = await groupRepo.findGroupById(groupId);
    const name = nameInGroup(user ?? undefined, membership, group).name;
    return resolveActorLabel(name ?? user?.email ?? null, false);
  }

  return {
    async emit({
      type,
      actorUserId,
      actorAnonyme,
      recipientUserIds,
      groupId,
      sujetId,
      lienUrl,
      important,
      forceEmail,
      announcementId,
      dedupKey,
      groupable,
      context,
      now,
    }) {
      // R-1614 : centralisé ici, pas seulement laissé à la discrétion de l'appelant.
      const targets = Array.from(new Set(recipientUserIds)).filter((id) => id !== actorUserId);
      if (targets.length === 0) return;

      const resolvedSujetId = sujetId ?? null;
      const actorLabel = await resolveActorLabelFor(actorUserId, actorAnonyme ?? false, groupId);

      // Chaque destinataire est indépendant : un échec n'interrompt pas les autres (allSettled), il est journalisé,
      // puis signalé à l'appelant par une erreur agrégée.
      const results = await Promise.allSettled(
        targets.map(async (userId) => {
          // Séquence "lire l'existante -> décider -> incrémenter ou créer"
          // encapsulée atomiquement par le dépôt (verrou consultatif
          // Postgres scopé à la clé de regroupement, voir
          // prismaNotificationRepo.ts) : deux `emit()` concurrents pour la
          // même clé ne peuvent plus créer deux notifications séparées au
          // lieu d'une regroupée (correction de la course, revue #6,
          // itération 3). `isGroupable`/`renderTitre` restent des fonctions
          // pures du domaine, fournies ici en callback.
          let notification: Notification;
          let created = true;
          if (announcementId !== undefined) {
            const once = await notificationRepo.createForAnnouncementOnce({
              userId,
              groupId,
              announcementId,
              titre: renderTitre(type, actorLabel, context, 1),
              lienUrl,
              important,
              now,
            });
            notification = once.notification;
            created = once.created;
          } else if (dedupKey !== undefined) {
            const once = await notificationRepo.createOnceByKey({
              userId,
              groupId,
              type,
              dedupKey,
              titre: renderTitre(type, actorLabel, context, 1),
              lienUrl,
              important,
              now,
            });
            notification = once.notification;
            created = once.created;
          } else {
            notification = await notificationRepo.createOrIncrementGrouped({
              userId,
              type,
              groupId,
              sujetId: resolvedSujetId,
              lienUrl,
              important,
              now,
              isGroupable: (existingNotification) => groupable !== false && isGroupable(existingNotification, now),
              renderTitre: (groupedCount) => renderTitre(type, actorLabel, context, groupedCount),
            });
          }
          // Rejeu d'une diffusion interrompue : l'e-mail déjà parti ne repart pas.
          const emailAlreadySent = !created && notification.emailEnvoyeAt !== null;

          const effective = await resolveEffectivePreference(userId, groupId);
          if (!emailAlreadySent && (forceEmail === true || shouldSendEmail(effective, important))) {
            const user = await authRepo.findUserById(userId);
            // Sans adresse exploitable (vide, espaces, format absurde) : aucune mise en file et surtout pas
            // d'`emailEnvoyeAt` — la notification du centre reste, y compris quand l'envoi est forcé.
            const to = user ? user.email.trim() : "";
            if (user && isDeliverableEmail(to)) {
              await mail.enqueue({
                to,
                subject: singleLine(notification.titre),
                text: `${notification.titre}\n\n${webBaseUrl}${lienUrl}`,
                html: renderEmailHtml(notification.titre, `${webBaseUrl}${lienUrl}`),
              });
              await notificationRepo.markEmailSent(notification.id, now);
            }
          }

          // Rejeu : la personne a déjà été prévenue en temps réel lors de la première tentative.
          if (!created) return;
          const unreadCount = await notificationRepo.countUnreadForUser(userId);
          await realtime.publish({
            kind: "notification",
            targetUserIds: [userId],
            payload: { groupId, sujetId: resolvedSujetId, unreadCount },
          });
        }),
      );

      const failures: Array<{ userId: string; error: unknown }> = [];
      results.forEach((result, index) => {
        if (result.status === "rejected") failures.push({ userId: targets[index]!, error: result.reason });
      });
      if (failures.length > 0) {
        for (const failure of failures) {
          // eslint-disable-next-line no-console
          console.error(`[notification] ${type} non émise pour l'utilisateur ${failure.userId}`, failure.error);
        }
        throw new NotificationEmitError(failures, targets.length);
      }
    },

    async resolveMembershipRequestNotifications({ groupId, now }) {
      await notificationRepo.markTypeReadForGroup(groupId, "NOUVELLE_DEMANDE_ADHESION", now);
    },

    async listForUser({ userId, groupId, limit = NOTIFICATIONS_PAGE_DEFAULT, offset = 0 }) {
      const bounded = { limit: Math.min(Math.max(1, limit), NOTIFICATIONS_PAGE_MAX), offset: Math.min(Math.max(0, offset), NOTIFICATIONS_OFFSET_MAX) };
      const [notifications, total] = await Promise.all([notificationRepo.listForUser(userId, groupId ?? null, bounded), notificationRepo.countForUser(userId, groupId ?? null)]);
      return { days: groupByDay(notifications).map((g) => ({ day: g.day, notifications: g.items })), total };
    },

    async getUnreadCount({ userId }) {
      return notificationRepo.countUnreadForUser(userId);
    },

    async markRead({ notificationId, requestingUserId, now }) {
      const notification = await notificationRepo.findById(notificationId);
      if (!notification) return fail("NOT_FOUND", "Notification introuvable.");
      if (notification.userId !== requestingUserId) {
        return fail("FORBIDDEN", "Vous ne pouvez marquer comme lues que vos propres notifications.");
      }
      // Garde "membre actif" (leçon tranche 5) : un membre suspendu dans ce
      // groupe précis ne peut plus interagir avec son contenu, y compris
      // marquer ses notifications comme lues pour ce groupe.
      const membership = await groupRepo.findMembership(requestingUserId, notification.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut marquer cette notification comme lue.");
      }
      const updated = await notificationRepo.markReadIfOwned(notificationId, requestingUserId, now);
      // Idempotent : déjà lue (par ce même appel ou un appel concurrent) -> renvoie l'état actuel.
      return ok(updated ?? notification);
    },

    async markAllRead({ requestingUserId, groupId, now }) {
      if (groupId) {
        const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
        if (!isActiveMember(membership)) {
          return fail("FORBIDDEN", "Seul un membre actif du groupe peut marquer ses notifications comme lues pour ce groupe.");
        }
        const count = await notificationRepo.markAllReadForUser(requestingUserId, now, groupId);
        return ok({ count });
      }

      // Portée globale (bouton « Tout lire » du centre de notifications) : correction du Bug Critique #1 de l'itération 1 - les groupes où la
      // personne n'est pas membre ACTIF (suspendue, exclue, partie) sont exclus du périmètre, leurs notifications restent non lues. Depuis la
      // tranche 14 : UNE seule requête (le dépôt évalue l'appartenance dans le même UPDATE), au lieu d'un contrôle par groupe.
      const count = await notificationRepo.markAllReadForActiveMemberships(requestingUserId, now);
      return ok({ count });
    },

    async getGeneralPreference({ userId }) {
      const pref = await notificationRepo.getPreference(userId);
      return pref?.canalEmail ?? "IMPORTANTES";
    },

    async setGeneralPreference({ userId, canalEmail, now }) {
      const pref = await notificationRepo.upsertPreference(userId, canalEmail, now);
      return pref.canalEmail;
    },

    async listGroupPreferences({ userId }) {
      return notificationRepo.listGroupPreferencesForUser(userId);
    },

    async setGroupPreference({ userId, groupId, mode, now }) {
      const membership = await groupRepo.findMembership(userId, groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut régler sa préférence pour ce groupe.");
      }
      const updated = await notificationRepo.upsertGroupPreference(userId, groupId, mode, now);
      return ok(updated);
    },
  };
}
