import { notifyMemberInactive, type MemberInactivityPort } from "./memberInactivityPort";
import { generateInvitationToken } from "../lib/crypto";
import type { HomeInvalidator } from "./homeInvalidation";
import type { NotificationService } from "./notificationService";
import type { GroupRepository, ModerationRepository, RoleChangeTx } from "./repositories";
import {
  ROLE_REFUSAL_MESSAGES,
  decideRoleChange,
  decideTransfer,
  type RoleActor,
  type RoleChangeRefusal,
  type RoleTarget,
  type TransferRefusal,
} from "./rolePolicy";
import { fail, ok, type AnonymatMode, type Group, type Membership, type MembershipRole, type Result } from "./types";

export type GroupError = "FORBIDDEN" | "NOT_FOUND" | "NOT_PENDING" | "INVALID_INPUT";
/** Tranche 8 : `LAST_ADMIN` — le dernier administrateur actif ne peut pas quitter le groupe (R-301). */
export type LeaveGroupError = "FORBIDDEN" | "NOT_FOUND" | "LAST_ADMIN";
/** Tranche 17 : changement de rôle et transfert d'administration (voir `rolePolicy.ts`). */
export type ChangeRoleError = RoleChangeRefusal;
export type TransferAdministrationError = TransferRefusal;
export interface ChangeRoleOutcome {
  userId: string;
  role: MembershipRole;
  previousRole: MembershipRole;
  /** Faux quand le rôle demandé était déjà le sien : ni écriture ni journal. */
  changed: boolean;
}
export interface TransferOutcome {
  userId: string;
  previousRole: MembershipRole;
  formerAdministratorRole: MembershipRole;
}
export type CancelRequestError = "NOT_FOUND" | "NOT_PENDING";
export type AcknowledgeRefusalError = "NOT_FOUND";
export type InvitationError = "INVALID" | "REVOKED" | "EXPIRED";
/** `REQUEST_REFUSED` : une demande refusée depuis moins de {@link REFUSAL_COOLDOWN_DAYS} jours ne peut pas être redéposée. */
export type JoinError = InvitationError | "SUSPENDED" | "EXCLUDED" | "REQUEST_REFUSED";

/** SEC-2 : délai avant de pouvoir redemander à rejoindre un groupe qui a refusé la demande (évite le harcèlement des administrateurs par notifications). */
export const REFUSAL_COOLDOWN_DAYS = 30;

/** R-01 : seul un membre au statut Actif peut voter / contribuer. */
export function canContribute(membership: Membership): boolean {
  return membership.status === "ACTIF";
}

function isActiveAdministrator(membership: Membership | null): membership is Membership {
  return !!membership && membership.role === "ADMINISTRATEUR" && membership.status === "ACTIF";
}

export interface GroupService {
  createGroup(input: {
    userId: string;
    name: string;
  }): Promise<Result<{ group: Group; membership: Membership }, "INVALID_NAME">>;

  /**
   * Tranche 5 : `now` est obligatoire et transmis à `findMembership` pour
   * que le `status` renvoyé pour chaque groupe reflète une éventuelle
   * Sanction(SUSPENSION) active (R-131/§4.2) — avant l'itération 002, cette
   * méthode lisait `Membership` brut sans jamais passer par `findMembership`,
   * et affichait donc "ACTIF" pour un membre pourtant suspendu.
   */
  listGroupsForUser(userId: string, now: Date): Promise<Array<{ group: Group; membership: Membership }>>;

  createInvitation(input: {
    groupId: string;
    requestingUserId: string;
    expiresAt?: Date | null;
    now: Date;
  }): Promise<Result<{ id: string; token: string; expiresAt: Date | null }, GroupError>>;

  revokeInvitation(input: {
    invitationId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ id: string }, GroupError | "NOT_FOUND">>;

  /** Tranche 19 : liens d'invitation actifs (administrateur actif seulement, comme la création). */
  listActiveInvitations(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Array<{ id: string; token: string; expiresAt: Date | null; createdAt: Date }>, GroupError>>;

  getInvitationPublicInfo(
    token: string,
    now: Date,
  ): Promise<Result<{ groupId: string; groupName: string }, InvitationError>>;

  /** Demande d'adhésion à un groupe identifié (depuis un lien public, tranche 12) : mêmes règles que l'invitation de groupe. */
  requestToJoin(input: { groupId: string; userId: string; now: Date }): Promise<Result<Membership, Exclude<JoinError, InvitationError>>>;
  joinViaInvitation(input: {
    token: string;
    userId: string;
    now: Date;
  }): Promise<Result<Membership, JoinError>>;

  listMembershipRequests(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Membership[], GroupError>>;

  /**
   * Tous les memberships d'un groupe, pour résoudre l'affichage du nom de
   * l'auteur d'une contribution (R-25 : pas d'anonymisation dans cette
   * tranche). Accessible à tout membre Actif du groupe, pas seulement à un
   * administrateur/modérateur (contrairement à listMembershipRequests).
   */
  listGroupMembers(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Membership[], GroupError>>;

  validateMembership(input: {
    groupId: string;
    membershipId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Membership, GroupError>>;

  /**
   * Tranche 8 (onglet Participants) : membres actifs du groupe avec leur rôle.
   * Jamais les demandes en attente ni les anciens membres ; réservé à un
   * membre actif.
   */
  listParticipants(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Membership[], "FORBIDDEN">>;

  /** Tranche 17 : personnes du groupe dont une suspension (sanction non expirée) est en cours. Vide sans dépôt de modération. */
  listSuspendedUserIds(groupId: string, now: Date): Promise<Set<string>>;

  /**
   * Tranche 8 (R-300/R-301) : départ volontaire. La confirmation est une
   * affaire d'interface (web) ; ici, refus explicite du dernier administrateur
   * actif, atomique côté dépôt (jamais zéro administrateur).
   */
  leaveGroup(input: { groupId: string; userId: string; now: Date }): Promise<Result<{ groupId: string }, LeaveGroupError>>;

  /** Tranche 8 (états particuliers de l'accueil) : annule sa propre demande d'adhésion En attente. */
  cancelMembershipRequest(input: {
    groupId: string;
    userId: string;
    now: Date;
  }): Promise<Result<{ groupId: string }, CancelRequestError>>;

  /** Tranche 8 : un administrateur actif refuse une demande En attente ; le demandeur est notifié. */
  refuseMembership(input: {
    groupId: string;
    membershipId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Membership, GroupError>>;

  /** Tranche 8 : le demandeur a vu le message de refus (« message unique, puis le bloc disparaît »). Idempotent. */
  acknowledgeRefusal(input: {
    groupId: string;
    userId: string;
    now: Date;
  }): Promise<Result<{ groupId: string }, AcknowledgeRefusalError>>;

  /**
   * Tranche 17 (doc §4.2, R-03, R-1240) : un administrateur actif change le rôle d'un membre ACTIF. Tout se passe dans une transaction
   * sous le verrou du groupe : relecture, règles (`rolePolicy`), écriture du rôle ET de l'entrée de journal. Idempotent.
   */
  changeMemberRole(input: {
    groupId: string;
    requestingUserId: string;
    targetUserId: string;
    role: MembershipRole;
    now: Date;
  }): Promise<Result<ChangeRoleOutcome, ChangeRoleError>>;

  /** Tranche 17 : la cible devient administrateur et l'appelant modérateur, atomiquement, avec une seule entrée de journal. */
  transferAdministration(input: {
    groupId: string;
    requestingUserId: string;
    targetUserId: string;
    now: Date;
  }): Promise<Result<TransferOutcome, TransferAdministrationError>>;

  /** Tranche 15 (R-1242, R-1240) : exige (ou non) un nom et un prénom dans le groupe ; réservé à un administrateur, inscrit au journal. */
  updateNomPrenomExiges(input: { groupId: string; requestingUserId: string; value: boolean; now: Date }): Promise<Result<Group, GroupError>>;

  /** Tranche 5 (§14, section "Confidentialité" des paramètres du groupe) : réservé à un administrateur. */
  updateAnonymatMode(input: {
    groupId: string;
    requestingUserId: string;
    mode: AnonymatMode;
    now: Date;
  }): Promise<Result<Group, GroupError>>;

  /** Tranche 5 (§15, section "Modération" des paramètres du groupe) : réservé à un administrateur. */
  updateSeuilMasquageAuto(input: {
    groupId: string;
    requestingUserId: string;
    seuil: number;
    now: Date;
  }): Promise<Result<Group, GroupError>>;
}

export function createGroupService(deps: {
  repo: GroupRepository;
  /** Tranche 8 : optionnel — prévient l'accueil des administrateurs quand une demande apparaît ou disparaît. */
  homeInvalidator?: HomeInvalidator;
  moderationRepo?: ModerationRepository;
  /** Tranche 6 : optionnel (même raison que les autres services) — sans lui, aucune notification n'est émise. */
  notificationService?: NotificationService;
  /** Tranche 10 : libère les places aux événements à venir d'un membre qui quitte le groupe. */
  memberInactivity?: MemberInactivityPort;
}): GroupService {
  const { repo, moderationRepo, notificationService, homeInvalidator, memberInactivity } = deps;

  async function requireActiveAdmin(
    groupId: string,
    requestingUserId: string,
    now: Date,
  ): Promise<Result<Membership, GroupError>> {
    const membership = await repo.findMembership(requestingUserId, groupId, now);
    if (!isActiveAdministrator(membership)) {
      return fail("FORBIDDEN", "Seul un administrateur actif du groupe peut effectuer cette action.");
    }
    return ok(membership);
  }

  /** §4.4 : "Nouvelle demande d'adhésion" (administrateurs, important). */
  async function notifyAdminsOfRequest(groupId: string, requesterUserId: string, now: Date): Promise<void> {
    await homeInvalidator?.invalidate({ groupId, audience: "ADMINS" });
    if (!notificationService) return;
    const members = await repo.listMembershipsForGroup(groupId);
    const adminUserIds = members.filter((m) => m.role === "ADMINISTRATEUR" && m.status === "ACTIF").map((m) => m.userId);
    const group = await repo.findGroupById(groupId);
    await notificationService.emit({
      type: "NOUVELLE_DEMANDE_ADHESION",
      actorUserId: requesterUserId,
      recipientUserIds: adminUserIds,
      groupId,
      lienUrl: `/groupes/${groupId}/membres`,
      important: true,
      context: { groupName: group?.name ?? "ce groupe" },
      now,
    });
  }

  /**
   * Demande d'adhésion à un groupe (statut En attente), idempotente : suspendu et exclu refusés, ancien membre parti ou refusé géré
   * (délai de reprise). Partagée par l'invitation de groupe et par le lien public en lecture seule (tranche 12).
   */
  async function joinGroup(groupId: string, userId: string, now: Date): Promise<Result<Membership, Exclude<JoinError, InvitationError>>> {
    const existing = await repo.findMembership(userId, groupId, now);
    if (existing) {
      if (existing.status === "SUSPENDU") {
        return fail("SUSPENDED", "Votre adhésion à ce groupe est suspendue.");
      }
      // R-1257 : un membre exclu ne peut jamais rejoindre à nouveau par
      // QR/lien — seule une invitation nominative d'un administrateur
      // permet de le réintégrer (hors périmètre de cette tranche). Avant
      // cette vérification explicite, l'accès restait bloqué dans les
      // faits (le membership `PARTI`/`exclu` n'était jamais remis à
      // `EN_ATTENTE` par la branche générique ci-dessous), mais sans
      // message dédié ni entrée de journal — corrigé ici, symétriquement
      // au traitement de SUSPENDU.
      if (existing.exclu) {
        await moderationRepo?.addJournalEntry({
          groupId: groupId,
          type: "REJOINDRE_EXCLU_REFUSE",
          authorUserId: userId,
          resumeJson: { userId, membershipId: existing.id },
          now,
        });
        return fail(
          "EXCLUDED",
          "Ce membre a été exclu du groupe, seule une nouvelle invitation nominative d'un administrateur permet de le réintégrer.",
        );
      }
      // Tranche 8 : un ancien membre parti volontairement, ou dont la demande
      // a été refusée, peut refaire une demande (jamais un exclu, traité
      // plus haut). Il repasse En attente avec le rôle Membre.
      if (existing.status === "PARTI") {
        if (existing.refuseAt && now.getTime() - existing.refuseAt.getTime() < REFUSAL_COOLDOWN_DAYS * 86_400_000) {
          return fail(
            "REQUEST_REFUSED",
            "Votre précédente demande pour rejoindre ce groupe n'a pas été acceptée. Vous pourrez en déposer une nouvelle dans quelques semaines.",
          );
        }
        const reopened = await repo.reopenFormerMembership(existing.id);
        if (reopened) {
          await notifyAdminsOfRequest(groupId, userId, now);
          return ok(reopened);
        }
      }
      // R-02: on ne duplique jamais un membership; une demande déjà en cours
      // (ou déjà active) est renvoyée telle quelle, de façon idempotente.
      return ok(existing);
    }

    try {
      const membership = await repo.createMembership({
        userId,
        groupId: groupId,
        role: "MEMBRE",
        status: "EN_ATTENTE",
      });

      await notifyAdminsOfRequest(groupId, userId, now);

      return ok(membership);
    } catch (err) {
      // R-02: une requête concurrente (double-clic, deux onglets) a créé le
      // membership entre notre vérification et cet appel. On renvoie son état
      // actuel de façon idempotente plutôt que de laisser l'erreur remonter.
      if (err instanceof Error && err.message.includes("UNIQUE_CONSTRAINT")) {
        const concurrent = await repo.findMembership(userId, groupId, now);
        if (concurrent) return ok(concurrent);
      }
      throw err;
    }
  }

  /** Adhésion relue sous verrou, avec le statut EFFECTIF (une suspension en cours compte comme SUSPENDU). */
  async function readEffective(tx: RoleChangeTx, userId: string, now: Date): Promise<{ membership: Membership; view: RoleActor } | null> {
    const membership = await tx.findMembershipByUser(userId);
    if (!membership) return null;
    const suspended = membership.status === "ACTIF" && (await tx.hasActiveSuspension(userId, now));
    return { membership, view: { role: membership.role, status: suspended ? "SUSPENDU" : membership.status } };
  }

  return {
    async createGroup({ userId, name }) {
      const trimmed = name.trim();
      if (trimmed.length === 0) {
        return fail("INVALID_NAME", "Le nom du groupe est obligatoire.");
      }
      // R-251: le créateur devient administrateur, actif immédiatement. Le groupe
      // et ce membership sont créés atomiquement (cf. GroupRepository) pour ne
      // jamais laisser un groupe orphelin sans administrateur.
      const { group, membership } = await repo.createGroupWithAdminMembership({
        name: trimmed,
        type: "village",
        adminUserId: userId,
      });
      return ok({ group, membership });
    },

    async listGroupsForUser(userId, now) {
      const memberships = await repo.listMembershipsForUser(userId);
      const results: Array<{ group: Group; membership: Membership }> = [];
      for (const membership of memberships) {
        const group = await repo.findGroupById(membership.groupId);
        if (!group) continue;
        // Tranche 5 : relit le membership via `findMembership` (plutôt que la
        // ligne brute ci-dessus) pour que `status` reflète une éventuelle
        // Sanction(SUSPENSION) active — sinon un membre suspendu continuait
        // d'apparaître "ACTIF" dans sa propre liste de groupes.
        const effective = (await repo.findMembership(userId, membership.groupId, now)) ?? membership;
        results.push({ group, membership: effective });
      }
      return results;
    },

    async createInvitation({ groupId, requestingUserId, expiresAt = null, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;

      const invitation = await repo.createInvitation({
        groupId,
        token: generateInvitationToken(),
        expiresAt,
        createdByUserId: requestingUserId,
      });
      return ok({ id: invitation.id, token: invitation.token, expiresAt: invitation.expiresAt });
    },

    async listActiveInvitations({ groupId, requestingUserId, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      const list = await repo.listActiveInvitations(groupId, now);
      return ok(list.map((i) => ({ id: i.id, token: i.token, expiresAt: i.expiresAt, createdAt: i.createdAt })));
    },

    async revokeInvitation({ invitationId, requestingUserId, now }) {
      const invitation = await repo.findInvitationById(invitationId);
      if (!invitation) return fail("NOT_FOUND", "Invitation introuvable.");

      const adminCheck = await requireActiveAdmin(invitation.groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;

      const revoked = await repo.revokeInvitation(invitationId, now);
      return ok({ id: revoked.id });
    },

    async getInvitationPublicInfo(token, now) {
      const invitation = await repo.findInvitationByToken(token);
      if (!invitation) return fail("INVALID", "Cette invitation n'est pas valide.");
      if (invitation.revokedAt) {
        return fail("REVOKED", "Cette invitation n'est plus valide. Demandez-en une nouvelle à l'administrateur du groupe.");
      }
      if (invitation.expiresAt && now.getTime() >= invitation.expiresAt.getTime()) {
        return fail("EXPIRED", "Cette invitation n'est plus valide. Demandez-en une nouvelle à l'administrateur du groupe.");
      }
      const group = await repo.findGroupById(invitation.groupId);
      if (!group) return fail("INVALID", "Cette invitation n'est pas valide.");
      return ok({ groupId: group.id, groupName: group.name });
    },

    async joinViaInvitation({ token, userId, now }) {
      const invitation = await repo.findInvitationByToken(token);
      if (!invitation) return fail("INVALID", "Cette invitation n'est pas valide.");
      if (invitation.revokedAt) {
        return fail("REVOKED", "Cette invitation n'est plus valide. Demandez-en une nouvelle à l'administrateur du groupe.");
      }
      if (invitation.expiresAt && now.getTime() >= invitation.expiresAt.getTime()) {
        return fail("EXPIRED", "Cette invitation n'est plus valide. Demandez-en une nouvelle à l'administrateur du groupe.");
      }

      return joinGroup(invitation.groupId, userId, now);
    },

    async requestToJoin({ groupId, userId, now }) {
      return joinGroup(groupId, userId, now);
    },

    async listMembershipRequests({ groupId, requestingUserId, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      const pending = await repo.listMembershipsForGroupByStatus(groupId, "EN_ATTENTE");
      return ok(pending);
    },

    async listGroupMembers({ groupId, requestingUserId, now }) {
      const membership = await repo.findMembership(requestingUserId, groupId, now);
      if (!membership || membership.status !== "ACTIF") {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter la liste des membres.");
      }
      const members = await repo.listMembershipsForGroup(groupId);
      return ok(members);
    },

    async validateMembership({ groupId, membershipId, requestingUserId, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;

      const membership = await repo.findMembershipById(membershipId);
      if (!membership || membership.groupId !== groupId) {
        return fail("NOT_FOUND", "Demande d'adhésion introuvable.");
      }
      // Garde de transition : seul un membre En attente peut devenir Actif par cette
      // action. Empêche qu'une validation rejouée (double-clic, requête dupliquée)
      // ne réactive silencieusement un membre Suspendu ou Parti.
      const updated = await repo.updateMembershipStatusIfCurrent(membershipId, "EN_ATTENTE", "ACTIF");
      if (!updated) {
        return fail(
          "NOT_PENDING",
          "Cette demande n'est plus en attente de validation (déjà traitée, ou membre dans un autre état).",
        );
      }

      await homeInvalidator?.invalidate({ groupId, audience: "ADMINS" });

      // §4.4 : "Adhésion acceptée ou refusée" (demandeur, important, e-mail).
      // Seule la branche "acceptée" est câblée dans cette tranche : aucune
      // route de refus de demande d'adhésion n'existe encore dans ce produit
      // (voir gan-harness/spec.md, écarts honnêtes) — ajouter ce déclencheur
      // n'est, là aussi, qu'un appel supplémentaire à `notificationService.emit`.
      if (notificationService) {
        const group = await repo.findGroupById(groupId);
        await notificationService.emit({
          type: "ADHESION_DECISION",
          actorUserId: requestingUserId,
          recipientUserIds: [updated.userId],
          groupId,
          lienUrl: `/groupes/${groupId}`,
          important: true,
          context: { groupName: group?.name ?? "ce groupe", adhesionDecision: "ACCEPTEE" },
          now,
        });
      }

      return ok(updated);
    },

    async listParticipants({ groupId, requestingUserId, now }) {
      const membership = await repo.findMembership(requestingUserId, groupId, now);
      if (!membership || membership.status !== "ACTIF") {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ses participants.");
      }
      const members = await repo.listMembershipsForGroupByStatus(groupId, "ACTIF");
      return ok(members);
    },

    async listSuspendedUserIds(groupId, now) {
      if (!moderationRepo) return new Set();
      const sanctions = await moderationRepo.listSanctionsForGroup(groupId);
      return new Set(sanctions.filter((s) => s.niveau === "SUSPENSION" && s.expireAt !== null && s.expireAt.getTime() > now.getTime()).map((s) => s.userId));
    },

    async leaveGroup({ groupId, userId, now }) {
      const membership = await repo.findMembership(userId, groupId, now);
      if (!membership) return fail("NOT_FOUND", "Vous ne faites pas partie de ce groupe.");
      if (membership.status !== "ACTIF" && membership.status !== "SUSPENDU") {
        return fail("FORBIDDEN", "Seul un membre du groupe peut le quitter.");
      }
      const result = await repo.leaveMembershipUnlessLastAdmin(membership.id, now);
      if (result.outcome === "LAST_ADMIN") {
        return fail(
          "LAST_ADMIN",
          "Vous êtes le dernier administrateur de ce groupe. Désignez d'abord un autre administrateur avant de le quitter.",
        );
      }
      if (result.outcome === "NOT_ACTIVE") return fail("FORBIDDEN", "Seul un membre du groupe peut le quitter.");
      await notifyMemberInactive(memberInactivity, { groupId, userId, now });
      return ok({ groupId });
    },

    async cancelMembershipRequest({ groupId, userId, now }) {
      const membership = await repo.findMembership(userId, groupId, now);
      if (!membership) return fail("NOT_FOUND", "Aucune demande d'adhésion trouvée pour ce groupe.");
      if (membership.status !== "EN_ATTENTE") {
        return fail("NOT_PENDING", "Cette demande n'est plus en attente : elle ne peut pas être annulée.");
      }
      const deleted = await repo.deleteMembershipIfPending(membership.id);
      if (!deleted) return fail("NOT_PENDING", "Cette demande n'est plus en attente : elle ne peut pas être annulée.");
      await homeInvalidator?.invalidate({ groupId, audience: "ADMINS" });
      // La notification « nouvelle demande » ne doit pas mener à une liste vide : si plus
      // aucune demande n'attend, elle est marquée lue (sinon elle reste, la liste n'étant pas vide).
      if (notificationService) {
        try {
          const stillPending = await repo.listMembershipsForGroupByStatus(groupId, "EN_ATTENTE");
          if (stillPending.length === 0) await notificationService.resolveMembershipRequestNotifications({ groupId, now });
        } catch (err: unknown) {
          console.error("[group] annulation de demande : notification aux administrateurs non résolue", err);
        }
      }
      return ok({ groupId });
    },

    async refuseMembership({ groupId, membershipId, requestingUserId, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      const target = await repo.findMembershipById(membershipId);
      if (!target || target.groupId !== groupId) return fail("NOT_FOUND", "Demande d'adhésion introuvable.");
      const refused = await repo.refuseMembershipIfPending(membershipId, now);
      if (!refused) {
        return fail("NOT_PENDING", "Cette demande n'est plus en attente de validation (déjà traitée).");
      }
      await homeInvalidator?.invalidate({ groupId, audience: "ADMINS" });
      if (notificationService) {
        // La demande est déjà refusée : un échec de notification ne doit pas faire croire à l'administrateur que le refus a échoué.
        try {
          const group = await repo.findGroupById(groupId);
          await notificationService.emit({
            type: "ADHESION_DECISION",
            actorUserId: requestingUserId,
            recipientUserIds: [refused.userId],
            groupId,
            lienUrl: "/",
            important: true,
            context: { groupName: group?.name ?? "ce groupe", adhesionDecision: "REFUSEE" },
            now,
          });
        } catch (err: unknown) {
          console.error("[group] refus de demande : notification au demandeur non émise", err);
        }
      }
      return ok(refused);
    },

    async acknowledgeRefusal({ groupId, userId, now }) {
      const membership = await repo.findMembership(userId, groupId, now);
      if (!membership || !membership.refuseAt) return fail("NOT_FOUND", "Aucune demande refusée pour ce groupe.");
      const acknowledged = await repo.acknowledgeRefusal(membership.id, now);
      if (!acknowledged) return fail("NOT_FOUND", "Aucune demande refusée pour ce groupe.");
      return ok({ groupId });
    },

    async updateAnonymatMode({ groupId, requestingUserId, mode, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      const before = await repo.findGroupById(groupId);
      const updated = await repo.updateGroupAnonymatMode(groupId, mode);
      await moderationRepo?.addJournalEntry({
        groupId,
        type: "PARAMETRE_MODIFIE",
        authorUserId: requestingUserId,
        resumeJson: { parametre: "anonymatMode", avant: before?.anonymatMode ?? null, apres: mode },
        now,
      });
      return ok(updated);
    },

    async changeMemberRole({ groupId, requestingUserId, targetUserId, role, now }) {
      // Sans verrou pour qui n'est de toute façon pas administrateur (le contrôle est refait sous verrou).
      const early = await repo.findMembership(requestingUserId, groupId, now);
      if (!isActiveAdministrator(early)) return fail("FORBIDDEN", ROLE_REFUSAL_MESSAGES.FORBIDDEN);

      const outcome = await repo.runLockedRoleChange(groupId, async (tx): Promise<Result<ChangeRoleOutcome, ChangeRoleError>> => {
        const actor = await readEffective(tx, requestingUserId, now);
        const target = await readEffective(tx, targetUserId, now);
        const targetView: RoleTarget | null = target
          ? { ...target.view, deletionPending: await tx.isAccountDeletionPending(targetUserId) }
          : null;
        const otherActiveAdminExists = target ? await tx.hasOtherActiveAdmin(target.membership.id, now) : false;
        const decision = decideRoleChange({ actor: actor?.view ?? null, target: targetView, requestedRole: role, otherActiveAdminExists });
        if (decision.kind === "REFUSED") return fail(decision.error, decision.error === "FORBIDDEN" ? ROLE_REFUSAL_MESSAGES.RIGHTS_CHANGED : ROLE_REFUSAL_MESSAGES[decision.error]);
        if (!target) return fail("NOT_FOUND", ROLE_REFUSAL_MESSAGES.NOT_FOUND);
        if (decision.kind === "UNCHANGED") return ok({ userId: targetUserId, role, previousRole: role, changed: false });
        await tx.setRole(target.membership.id, role);
        await tx.addRoleJournalEntry({
          authorUserId: requestingUserId,
          // Jamais d'adresse ni de nom principal : seulement des identifiants et les deux rôles.
          resumeJson: { userId: targetUserId, avant: decision.previousRole, apres: role },
          now,
        });
        return ok({ userId: targetUserId, role, previousRole: decision.previousRole, changed: true });
      });
      if (outcome.ok && outcome.value.changed) {
        await homeInvalidator?.invalidate({ groupId, onlyUserIds: requestingUserId === targetUserId ? [targetUserId] : [targetUserId, requestingUserId] });
      }
      return outcome;
    },

    async transferAdministration({ groupId, requestingUserId, targetUserId, now }) {
      const early = await repo.findMembership(requestingUserId, groupId, now);
      if (!isActiveAdministrator(early)) return fail("FORBIDDEN", ROLE_REFUSAL_MESSAGES.FORBIDDEN);

      const outcome = await repo.runLockedRoleChange(groupId, async (tx): Promise<Result<TransferOutcome, TransferAdministrationError>> => {
        const actor = await readEffective(tx, requestingUserId, now);
        const target = requestingUserId === targetUserId ? null : await readEffective(tx, targetUserId, now);
        const targetView: RoleTarget | null = target
          ? { ...target.view, deletionPending: await tx.isAccountDeletionPending(targetUserId) }
          : null;
        const decision = decideTransfer({ actor: actor?.view ?? null, target: targetView, targetIsActor: requestingUserId === targetUserId });
        if (decision.kind === "REFUSED") return fail(decision.error, decision.error === "FORBIDDEN" ? ROLE_REFUSAL_MESSAGES.RIGHTS_CHANGED : ROLE_REFUSAL_MESSAGES[decision.error]);
        if (!actor || !target) return fail("NOT_FOUND", ROLE_REFUSAL_MESSAGES.NOT_FOUND);
        await tx.setRole(target.membership.id, "ADMINISTRATEUR");
        await tx.setRole(actor.membership.id, decision.actorNewRole);
        await tx.addRoleJournalEntry({
          authorUserId: requestingUserId,
          resumeJson: {
            userId: targetUserId,
            avant: decision.targetPreviousRole,
            apres: "ADMINISTRATEUR",
            transfert: true,
            auteurAvant: "ADMINISTRATEUR",
            auteurApres: decision.actorNewRole,
          },
          now,
        });
        return ok({ userId: targetUserId, previousRole: decision.targetPreviousRole, formerAdministratorRole: decision.actorNewRole });
      });
      if (outcome.ok) await homeInvalidator?.invalidate({ groupId, onlyUserIds: [targetUserId, requestingUserId] });
      return outcome;
    },

    async updateNomPrenomExiges({ groupId, requestingUserId, value, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      const wasRequired = (await repo.findGroupById(groupId))?.nomPrenomExiges ?? false;
      const updated = await repo.setGroupNomPrenomExiges(groupId, value);
      await moderationRepo?.addJournalEntry({
        groupId,
        type: "PARAMETRE_MODIFIE",
        authorUserId: requestingUserId,
        resumeJson: { parametre: "nomPrenomExiges", avant: wasRequired, apres: value },
        now,
      });
      return ok(updated);
    },

    async updateSeuilMasquageAuto({ groupId, requestingUserId, seuil, now }) {
      const adminCheck = await requireActiveAdmin(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      if (!Number.isInteger(seuil) || seuil < 1) {
        return fail("INVALID_INPUT", "Le seuil de masquage automatique doit être un entier d'au moins 1.");
      }
      const before = await repo.findGroupById(groupId);
      const updated = await repo.updateGroupSeuilMasquageAuto(groupId, seuil);
      await moderationRepo?.addJournalEntry({
        groupId,
        type: "PARAMETRE_MODIFIE",
        authorUserId: requestingUserId,
        resumeJson: { parametre: "seuilMasquageAuto", avant: before?.seuilMasquageAuto ?? null, apres: seuil },
        now,
      });
      return ok(updated);
    },
  };
}
