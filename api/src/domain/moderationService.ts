import { notifyMemberInactive, type MemberInactivityPort } from "./memberInactivityPort";
import {
  computeSanctionExpireAt,
  validateSanctionShape,
  type SanctionValidationError,
} from "./moderationLifecycle";
import type { NotificationService } from "./notificationService";
import { isActiveAdministrator, isActiveAdminOrModerator, isActiveMember } from "./permissions";
import { LastAdminError, type ArgumentRepository, type GroupRepository, type ModerationRepository, type SujetRepository } from "./repositories";
import {
  fail,
  ok,
  type Membership,
  type ModerationJournalEntry,
  type Result,
  type Sanction,
  type SanctionNiveau,
  type Signalement,
  type SignalementAction,
  type SignalementContentType,
  type SignalementMotif,
} from "./types";

export type ModerationError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "ALREADY_REPORTED"
  | "ALREADY_TREATED"
  | "ALREADY_CONTESTED"
  | "NOT_PENDING"
  | "NOT_SUPPORTED"
  /** R-301 : l exclusion du dernier administrateur actif est refusée. */
  | "LAST_ADMIN"
  | SanctionValidationError;

export interface ModerationService {
  /**
   * Signale un des 4 contenus "racine" d'un débat (R-130/R-1250). Seul
   * `contentType = "ARGUMENT"` est câblé de bout en bout dans cette tranche
   * (voir gan-harness/spec.md, écarts honnêtes du rapport) ; les autres
   * valeurs de l'énumération existent dans le modèle de données mais
   * renvoient `NOT_SUPPORTED` ici.
   */
  reportContent(input: {
    contentType: SignalementContentType;
    contentId: string;
    requestingUserId: string;
    motif: SignalementMotif;
    commentaire?: string | null;
    now: Date;
  }): Promise<Result<{ signalement: Signalement; autoMasked: boolean }, ModerationError>>;

  listSignalementsForGroup(input: {
    groupId: string;
    requestingUserId: string;
    statut?: "EN_ATTENTE" | "TRAITE";
    now: Date;
  }): Promise<Result<Signalement[], ModerationError>>;

  treatSignalement(input: {
    signalementId: string;
    requestingUserId: string;
    action: SignalementAction;
    motif?: string | null;
    now: Date;
  }): Promise<Result<Signalement, ModerationError>>;

  /** Résolution Q-01 (gan-harness/spec.md) : révélation ponctuelle, réservée à un administrateur, journalisée. */
  revealIdentite(input: {
    signalementId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ signalement: Signalement; authorUserId: string }, ModerationError>>;

  applySanction(input: {
    groupId: string;
    targetUserId: string;
    niveau: SanctionNiveau;
    motif: string;
    dureeJours?: number | null;
    sujetId?: string | null;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sanction, ModerationError>>;

  contestSanction(input: {
    sanctionId: string;
    requestingUserId: string;
    commentaire: string;
    now: Date;
  }): Promise<Result<Sanction, ModerationError>>;

  examineContestation(input: {
    sanctionId: string;
    requestingUserId: string;
    decision: "MAINTENUE" | "REDUITE" | "ANNULEE";
    reponse: string;
    nouvelleDureeJours?: number | null;
    now: Date;
  }): Promise<Result<Sanction, ModerationError>>;

  getJournal(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<ModerationJournalEntry[], ModerationError>>;

  /** Les sanctions du membre lui-même dans ce groupe (pour qu'il puisse les consulter et, le cas échéant, les contester). */
  listOwnSanctions(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sanction[], ModerationError>>;

  /** Toutes les sanctions du groupe (centre de modération, réservé à un administrateur ou modérateur). */
  listSanctionsForGroup(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sanction[], ModerationError>>;
}

export function createModerationService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  argumentRepo: ArgumentRepository;
  moderationRepo: ModerationRepository;
  /** Tranche 6 : optionnel (même raison que les autres services) — sans lui, aucune notification n'est émise. */
  notificationService?: NotificationService;
  /** Tranche 10 : libère les places aux événements à venir d'un membre suspendu ou exclu. */
  memberInactivity?: MemberInactivityPort;
}): ModerationService {
  const { groupRepo, sujetRepo, argumentRepo, moderationRepo, notificationService, memberInactivity } = deps;

  async function requireActiveMemberOfGroup(groupId: string, userId: string, now: Date): Promise<Result<Membership, ModerationError>> {
    const membership = await groupRepo.findMembership(userId, groupId, now);
    if (!isActiveMember(membership)) {
      return fail("FORBIDDEN", "Seul un membre actif du groupe peut effectuer cette action.");
    }
    return ok(membership);
  }

  async function requireActiveAdminOrModerator(groupId: string, userId: string, now: Date): Promise<Result<Membership, ModerationError>> {
    const membership = await groupRepo.findMembership(userId, groupId, now);
    if (!isActiveAdminOrModerator(membership)) {
      return fail("FORBIDDEN", "Réservé à un administrateur ou un modérateur actif du groupe.");
    }
    return ok(membership);
  }

  async function requireActiveAdministrator(groupId: string, userId: string, now: Date): Promise<Result<Membership, ModerationError>> {
    const membership = await groupRepo.findMembership(userId, groupId, now);
    if (!isActiveAdministrator(membership)) {
      return fail("FORBIDDEN", "Réservé à un administrateur actif du groupe.");
    }
    return ok(membership);
  }

  /** Résout (groupId, sujetId) à partir d'un contenu signalable — seul ARGUMENT est câblé dans cette tranche. */
  async function resolveContentLocation(
    contentType: SignalementContentType,
    contentId: string,
  ): Promise<Result<{ groupId: string; sujetId: string }, ModerationError>> {
    if (contentType !== "ARGUMENT") {
      return fail("NOT_SUPPORTED", "Le signalement de ce type de contenu n'est pas encore pris en charge.");
    }
    const argument = await argumentRepo.findArgumentById(contentId);
    if (!argument) return fail("NOT_FOUND", "Contenu introuvable.");
    const sujet = await sujetRepo.findSujetById(argument.sujetId);
    if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
    return ok({ groupId: sujet.groupId, sujetId: sujet.id });
  }

  async function applyActionPriseToContent(
    contentType: SignalementContentType,
    contentId: string,
    action: SignalementAction,
    motif: string | null,
    byUserId: string | null,
    now: Date,
  ): Promise<void> {
    if (contentType !== "ARGUMENT") return; // garde defensive, inatteignable (resolveContentLocation filtre déjà)
    if (action === "MASQUE") {
      await argumentRepo.setMasqueIfNotAlready(contentId, { motif, automatique: false, byUserId, now });
    } else if (action === "RETABLI") {
      await argumentRepo.retablirMasque(contentId);
    }
    // IGNORE : aucune modification du contenu.
  }

  return {
    async reportContent({ contentType, contentId, requestingUserId, motif, commentaire, now }) {
      const location = await resolveContentLocation(contentType, contentId);
      if (!location.ok) return location;
      const { groupId } = location.value;

      const memberCheck = await requireActiveMemberOfGroup(groupId, requestingUserId, now);
      if (!memberCheck.ok) return memberCheck;

      let signalement: Signalement;
      try {
        signalement = await moderationRepo.createSignalement({
          contentType,
          contentId,
          groupId,
          reporterUserId: requestingUserId,
          motif,
          commentaire: commentaire?.trim() || null,
          now,
        });
      } catch (err) {
        if (err instanceof Error && err.message.includes("UNIQUE_CONSTRAINT")) {
          return fail("ALREADY_REPORTED", "Vous avez déjà signalé ce contenu.");
        }
        throw err;
      }

      // R-130 : masquage automatique au seuil, protégé contre la double
      // exécution concurrente par `setMasqueIfNotAlready` (updateMany
      // conditionnel sur masqueAt IS NULL) — jamais un simple compte-puis-update.
      const [count, group] = await Promise.all([
        moderationRepo.countReportersForContent(contentType, contentId),
        groupRepo.findGroupById(groupId),
      ]);
      const seuil = group?.seuilMasquageAuto ?? 3;
      let autoMasked = false;
      if (count >= seuil) {
        const result = await argumentRepo.setMasqueIfNotAlready(contentId, {
          motif: `Masquage automatique après ${count} signalements.`,
          automatique: true,
          byUserId: null,
          now,
        });
        autoMasked = result.applied;
        if (autoMasked) {
          await moderationRepo.addJournalEntry({
            groupId,
            type: "SIGNALEMENT_TRAITE",
            authorUserId: requestingUserId,
            resumeJson: { automatic: true, contentType, contentId, seuil, count },
            now,
          });
        }
      }

      return ok({ signalement, autoMasked });
    },

    async listSignalementsForGroup({ groupId, requestingUserId, statut, now }) {
      const adminCheck = await requireActiveAdminOrModerator(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      return ok(await moderationRepo.listSignalementsForGroup(groupId, statut));
    },

    async treatSignalement({ signalementId, requestingUserId, action, motif, now }) {
      const signalement = await moderationRepo.findSignalementById(signalementId);
      if (!signalement) return fail("NOT_FOUND", "Signalement introuvable.");

      const adminCheck = await requireActiveAdminOrModerator(signalement.groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;

      const trimmedMotif = motif?.trim() || null;
      await applyActionPriseToContent(signalement.contentType, signalement.contentId, action, trimmedMotif, requestingUserId, now);

      const updated = await moderationRepo.markSignalementTraiteIfPending(signalementId, {
        actionPrise: action,
        traiteByUserId: requestingUserId,
        now,
      });
      if (!updated) return fail("ALREADY_TREATED", "Ce signalement a déjà été traité.");

      await moderationRepo.addJournalEntry({
        groupId: signalement.groupId,
        type: "SIGNALEMENT_TRAITE",
        authorUserId: requestingUserId,
        resumeJson: {
          signalementId,
          contentType: signalement.contentType,
          contentId: signalement.contentId,
          action,
          motif: trimmedMotif,
        },
        now,
      });

      // §4.5 : "Contenu masqué" (auteur du contenu, important, e-mail, avec motif).
      if (notificationService && action === "MASQUE" && signalement.contentType === "ARGUMENT") {
        const argument = await argumentRepo.findArgumentById(signalement.contentId);
        if (argument) {
          const sujet = await sujetRepo.findSujetById(argument.sujetId);
          if (sujet) {
            await notificationService.emit({
              type: "CONTENU_MASQUE",
              actorUserId: requestingUserId,
              recipientUserIds: [argument.authorUserId],
              groupId: signalement.groupId,
              sujetId: argument.sujetId,
              lienUrl: `/sujets/${argument.sujetId}#argument-${argument.id}`,
              important: true,
              context: { motif: trimmedMotif, sujetTitle: sujet.title },
              now,
            });
          }
        }
      }

      return ok(updated);
    },

    async revealIdentite({ signalementId, requestingUserId, now }) {
      const signalement = await moderationRepo.findSignalementById(signalementId);
      if (!signalement) return fail("NOT_FOUND", "Signalement introuvable.");

      const adminCheck = await requireActiveAdministrator(signalement.groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;

      const revealed = await moderationRepo.revealIdentiteIfNotAlready(signalementId, requestingUserId, now);
      if (!revealed) return fail("NOT_FOUND", "Signalement introuvable.");

      let authorUserId: string | null = null;
      if (signalement.contentType === "ARGUMENT") {
        const argument = await argumentRepo.findArgumentById(signalement.contentId);
        authorUserId = argument?.authorUserId ?? null;
      }
      if (!authorUserId) return fail("NOT_FOUND", "Contenu introuvable, identité non résolue.");

      // Journalisé même si la révélation existait déjà (chaque consultation
      // pendant le traitement de CE signalement reste une action de
      // modération, mais on n'enregistre l'horodatage "premier" révélateur
      // qu'une fois — voir `revealIdentiteIfNotAlready`).
      await moderationRepo.addJournalEntry({
        groupId: signalement.groupId,
        type: "IDENTITE_REVELEE",
        authorUserId: requestingUserId,
        resumeJson: { signalementId, contentType: signalement.contentType, contentId: signalement.contentId },
        now,
      });

      return ok({ signalement: revealed, authorUserId });
    },

    async applySanction({ groupId, targetUserId, niveau, motif, dureeJours, sujetId, requestingUserId, now }) {
      const requiresAdminOnly = niveau === "SUSPENSION" || niveau === "EXCLUSION";
      const permCheck = requiresAdminOnly
        ? await requireActiveAdministrator(groupId, requestingUserId, now)
        : await requireActiveAdminOrModerator(groupId, requestingUserId, now);
      if (!permCheck.ok) return permCheck;

      const trimmedMotif = motif.trim();
      if (trimmedMotif.length === 0) return fail("INVALID_INPUT", "Le motif de la sanction est obligatoire.");

      const resolvedDureeJours = dureeJours ?? null;
      const resolvedSujetId = sujetId ?? null;
      const shapeError = validateSanctionShape({ niveau, dureeJours: resolvedDureeJours, sujetId: resolvedSujetId });
      if (shapeError) return fail(shapeError, "La forme de la sanction ne correspond pas à ce niveau.");

      const target = await groupRepo.findMembership(targetUserId, groupId, now);
      if (!target) return fail("NOT_FOUND", "Membre introuvable dans ce groupe.");

      // Exclusion D ABORD : si elle est refusée (dernier administrateur), aucune sanction ni entrée de journal ne reste.
      if (niveau === "EXCLUSION") {
        try {
          await groupRepo.excludeMembership(target.id, now);
        } catch (err: unknown) {
          if (err instanceof LastAdminError) {
            return fail("LAST_ADMIN", "Ce membre est le dernier administrateur du groupe : désignez d'abord un autre administrateur avant de l'exclure.");
          }
          throw err;
        }
      }

      const expireAt = computeSanctionExpireAt(now, niveau, resolvedDureeJours);
      const writeSanction = async () => {
        const created = await moderationRepo.createSanction({
          groupId,
          userId: targetUserId,
          niveau,
          motif: trimmedMotif,
          dureeJours: resolvedDureeJours,
          sujetId: resolvedSujetId,
          expireAt,
          appliedByUserId: requestingUserId,
          now,
        });
        await moderationRepo.addJournalEntry({
          groupId,
          type: "SANCTION_APPLIQUEE",
          authorUserId: requestingUserId,
          resumeJson: { sanctionId: created.id, targetUserId, niveau, motif: trimmedMotif, dureeJours: resolvedDureeJours, sujetId: resolvedSujetId },
          now,
        });
        return created;
      };

      // Tranche 17 (R-03) : une SUSPENSION d'administrateur ne compte plus comme administrateur actif. Contrôlée et écrite sous le verrou du
      // groupe (le même que le changement de rôle, le départ et l'exclusion) : jamais de suspension du dernier administrateur effectif, et
      // aucune course avec une rétrogradation simultanée.
      let sanction: Sanction;
      if (niveau === "SUSPENSION" && target.role === "ADMINISTRATEUR") {
        const outcome = await groupRepo.withMembershipLock(groupId, async () => {
          if (!(await groupRepo.hasOtherEffectiveAdmin(groupId, target.id, now))) return null;
          return writeSanction();
        });
        if (!outcome) {
          return fail("LAST_ADMIN", "Ce membre est le dernier administrateur actif du groupe : désignez d'abord un autre administrateur avant de le suspendre.");
        }
        sanction = outcome;
      } else {
        sanction = await writeSanction();
      }

      // §4.5 : "Avertissement/Restriction/Suspension/Exclusion" (membre concerné, important, e-mail, avec motif).
      if (notificationService) {
        const group = await groupRepo.findGroupById(groupId);
        await notificationService.emit({
          type: "SANCTION_APPLIQUEE",
          actorUserId: requestingUserId,
          recipientUserIds: [targetUserId],
          groupId,
          sujetId: resolvedSujetId,
          lienUrl: `/groupes/${groupId}/sanctions`,
          important: true,
          context: { groupName: group?.name ?? "ce groupe", niveau, motif: trimmedMotif },
          now,
        });
      }

      if (niveau === "SUSPENSION" || niveau === "EXCLUSION") await notifyMemberInactive(memberInactivity, { groupId, userId: targetUserId, now });
      return ok(sanction);
    },

    async contestSanction({ sanctionId, requestingUserId, commentaire, now }) {
      const sanction = await moderationRepo.findSanctionById(sanctionId);
      if (!sanction) return fail("NOT_FOUND", "Sanction introuvable.");
      if (sanction.userId !== requestingUserId) {
        return fail("FORBIDDEN", "Seul le membre sanctionné peut contester cette sanction.");
      }
      const trimmed = commentaire.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le commentaire de contestation est obligatoire.");

      const updated = await moderationRepo.fileContestationIfNone(sanctionId, { commentaire: trimmed, now });
      if (!updated) return fail("ALREADY_CONTESTED", "Cette sanction a déjà été contestée.");
      return ok(updated);
    },

    async examineContestation({ sanctionId, requestingUserId, decision, reponse, nouvelleDureeJours, now }) {
      const sanction = await moderationRepo.findSanctionById(sanctionId);
      if (!sanction) return fail("NOT_FOUND", "Sanction introuvable.");
      if (sanction.contestationStatut !== "EN_ATTENTE") {
        return fail("NOT_PENDING", "Cette contestation n'est plus en attente d'examen.");
      }

      const adminCheck = await requireActiveAdministrator(sanction.groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;

      // R-1260 : un administrateur différent de celui qui a sanctionné, sauf
      // s'il n'y en a qu'un seul dans le groupe actif — dans ce cas, le même
      // administrateur réexamine, avec une mention explicite dans le journal.
      if (requestingUserId === sanction.appliedByUserId) {
        const members = await groupRepo.listMembershipsForGroup(sanction.groupId);
        const otherActiveAdmins = members.filter(
          (m) => m.role === "ADMINISTRATEUR" && m.status === "ACTIF" && m.userId !== sanction.appliedByUserId,
        );
        if (otherActiveAdmins.length > 0) {
          return fail(
            "FORBIDDEN",
            "Un autre administrateur du groupe doit examiner cette contestation (vous avez vous-même appliqué la sanction).",
          );
        }
      }

      const trimmedReponse = reponse.trim();
      if (trimmedReponse.length === 0) return fail("INVALID_INPUT", "La réponse à la contestation est obligatoire.");

      let nouvelleDuree: number | null | undefined;
      let nouvelExpireAt: Date | null | undefined;
      if (decision === "REDUITE") {
        if (!nouvelleDureeJours || !sanction.dureeJours || nouvelleDureeJours >= sanction.dureeJours || nouvelleDureeJours <= 0) {
          return fail("INVALID_INPUT", "La nouvelle durée doit être positive et inférieure à la durée initiale.");
        }
        nouvelleDuree = nouvelleDureeJours;
        nouvelExpireAt = computeSanctionExpireAt(now, sanction.niveau, nouvelleDureeJours);
      }

      const updated = await moderationRepo.resolveContestationIfPending(sanctionId, {
        statut: decision,
        reponse: trimmedReponse,
        examineByUserId: requestingUserId,
        now,
        nouvelleDureeJours: nouvelleDuree,
        nouvelExpireAt,
      });
      if (!updated) return fail("NOT_PENDING", "Cette contestation n'est plus en attente d'examen.");

      await moderationRepo.addJournalEntry({
        groupId: sanction.groupId,
        type: "CONTESTATION_EXAMINEE",
        authorUserId: requestingUserId,
        resumeJson: {
          sanctionId,
          decision,
          reponse: trimmedReponse,
          sameAdminAsApplied: requestingUserId === sanction.appliedByUserId,
        },
        now,
      });

      return ok(updated);
    },

    async getJournal({ groupId, requestingUserId, now }) {
      const adminCheck = await requireActiveAdminOrModerator(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      return ok(await moderationRepo.listJournalForGroup(groupId));
    },

    async listOwnSanctions({ groupId, requestingUserId, now }) {
      // Volontairement sans la garde "membre Actif" (donc sans vérification de
      // suspension) : un membre doit pouvoir consulter et contester ses
      // propres sanctions précisément pendant qu'il est suspendu/restreint —
      // sinon une Suspension deviendrait indéfiniment incontestable. `now`
      // est néanmoins transmis à `findMembership` (obligatoire depuis
      // l'itération 002) ; il n'affecte pas ce contrôle, qui ne vérifie que
      // l'existence du membership, jamais son statut.
      const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
      if (!membership) return fail("FORBIDDEN", "Vous n'êtes pas membre de ce groupe.");
      return ok(await moderationRepo.listSanctionsForUser(requestingUserId, groupId));
    },

    async listSanctionsForGroup({ groupId, requestingUserId, now }) {
      const adminCheck = await requireActiveAdminOrModerator(groupId, requestingUserId, now);
      if (!adminCheck.ok) return adminCheck;
      return ok(await moderationRepo.listSanctionsForGroup(groupId));
    },
  };
}
