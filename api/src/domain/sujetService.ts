import type { HomeInvalidator } from "./homeInvalidation";
import { ANONYMAT_MODE_EDITABLE_STATUSES } from "./moderationLifecycle";
import {
  isActiveAdminOrModerator,
  isActiveAdministrator,
  isActiveMember,
  isProjectClosed,
  isSujetReadOnly,
  PROJECT_CLOSED_MESSAGE,
} from "./permissions";
import { ProjectClosedError, type GroupRepository, type ProjectRepository, type SujetRepository } from "./repositories";
import {
  computeDebatDeadline,
  computeVoteInteretDeadline,
  decideVoteInteretOutcome,
  isVoteInteretDeadlinePassed,
} from "./sujetLifecycle";
import {
  fail,
  ok,
  type AnonymatMode,
  type AvisValeur,
  type Result,
  type Sujet,
  type SujetAvis,
  type VoteInteret,
  type VoteInteretValeur,
} from "./types";

export type SujetError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "MOTIF_REQUIRED"
  | "WRONG_STATUS"
  | "NOT_OPEN"
  | "NOT_IN_DEBAT"
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED";

export interface VoteInteretSummary {
  participantCount: number;
  ownVote: VoteInteretValeur | null;
  breakdown: { oui: number; non: number } | null;
}

export interface AvisSummary {
  hasGiven: boolean;
  ownValeur: AvisValeur | null;
  breakdown: { pour: number; contre: number; sansAvis: number } | null;
}

export interface SujetService {
  proposeSujet(input: {
    groupId: string;
    projectId: string;
    requestingUserId: string;
    title: string;
    description: string;
    /** Passerelle sondage -> sujet : clé d'idempotence (le sujet déjà créé pour ce sondage est renvoyé). */
    sourcePollId?: string;
    now: Date;
  }): Promise<Result<Sujet, SujetError>>;

  getSujet(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sujet, SujetError>>;

  listSujetsForProject(input: {
    projectId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sujet[], SujetError>>;

  validateSujet(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<Sujet, SujetError>>;

  refuseSujet(input: {
    sujetId: string;
    requestingUserId: string;
    motif: string;
    now: Date;
  }): Promise<Result<Sujet, SujetError>>;

  openVoteInteret(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sujet, SujetError>>;

  openDebatDirectly(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Sujet, SujetError>>;

  voteInteret(input: {
    sujetId: string;
    requestingUserId: string;
    valeur: VoteInteretValeur;
    now: Date;
  }): Promise<Result<VoteInteret, SujetError>>;

  getVoteInteretSummary(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<VoteInteretSummary, SujetError>>;

  giveAvis(input: {
    sujetId: string;
    requestingUserId: string;
    valeur: AvisValeur;
    now: Date;
  }): Promise<Result<SujetAvis, SujetError>>;

  getAvisSummary(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<AvisSummary, SujetError>>;

  /** Tranche 5 (§14, R-696) : réservé à un administrateur, modifiable uniquement avant l'ouverture du débat. */
  updateSujetAnonymatMode(input: {
    sujetId: string;
    requestingUserId: string;
    mode: AnonymatMode;
    now: Date;
  }): Promise<Result<Sujet, SujetError>>;
}

/**
 * Résout l'éventuelle transition paresseuse du vote d'intérêt (R-18) : si le
 * sujet est encore marqué VOTE_INTERET mais que son échéance est dépassée, la
 * décision est calculée et persistée ici — au moment de la lecture ou d'une
 * action, jamais via une tâche planifiée. Exportée pour que les services
 * Argument/Question s'appuient sur le même mécanisme avant de vérifier le
 * statut courant du sujet.
 */
export async function resolveLazyTransition(sujetRepo: SujetRepository, sujet: Sujet, now: Date): Promise<Sujet> {
  if (sujet.status !== "VOTE_INTERET" || !sujet.voteInteretDeadlineAt) return sujet;
  if (!isVoteInteretDeadlinePassed(sujet.voteInteretDeadlineAt, now)) return sujet;

  const [activeMemberCount, votes] = await Promise.all([
    sujetRepo.countActiveMembers(sujet.groupId),
    sujetRepo.listVoteInteretForSujet(sujet.id),
  ]);
  const ouiCount = votes.filter((v) => v.valeur === "OUI").length;
  const nonCount = votes.filter((v) => v.valeur === "NON").length;
  const outcome = decideVoteInteretOutcome({ activeMemberCount, ouiCount, nonCount });

  // Si le sujet passe en Débat à l'issue du vote d'intérêt, l'échéance d'affichage
  // (21 jours, R-23) est posée ici aussi : elle ne l'a jamais été puisque ce sujet
  // n'est pas passé par openDebatDirectly.
  const extra = outcome === "DEBAT" ? { debatOuvertAt: now, debatDeadlineAt: computeDebatDeadline(now) } : undefined;
  const updated = await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["VOTE_INTERET"], outcome, extra);
  if (updated) return updated;
  // Une requête concurrente a déjà résolu la transition : on relit l'état actuel.
  const fresh = await sujetRepo.findSujetById(sujet.id);
  return fresh ?? sujet;
}

export function createSujetService(deps: {
  groupRepo: GroupRepository;
  projectRepo: ProjectRepository;
  sujetRepo: SujetRepository;
  /** Tranche 8 : optionnel — ouvrir un vote crée une action attendue sans notification. */
  homeInvalidator?: HomeInvalidator;
}): SujetService {
  const { groupRepo, projectRepo, sujetRepo, homeInvalidator } = deps;

  async function canSeeSujet(sujet: Sujet, requestingUserId: string, now: Date): Promise<boolean> {
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) return false;
    if (sujet.status === "EN_ATTENTE_VALIDATION") {
      // Visible par l'auteur, les administrateurs et modérateurs uniquement.
      if (sujet.authorUserId === requestingUserId) return true;
      return isActiveAdminOrModerator(membership);
    }
    return true;
  }

  async function loadVisibleSujet(
    sujetId: string,
    requestingUserId: string,
    now: Date,
  ): Promise<Result<Sujet, SujetError>> {
    const found = await sujetRepo.findSujetById(sujetId);
    if (!found) return fail("NOT_FOUND", "Sujet introuvable.");
    const resolved = await resolveLazyTransition(sujetRepo, found, now);
    const visible = await canSeeSujet(resolved, requestingUserId, now);
    if (!visible) return fail("FORBIDDEN", "Vous n'avez pas accès à ce sujet.");
    return ok(resolved);
  }

  return {
    async proposeSujet({ groupId, projectId, requestingUserId, title, description, sourcePollId, now }) {
      const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut proposer un sujet.");
      }
      const project = await projectRepo.findProjectById(projectId);
      if (!project || project.groupId !== groupId) {
        return fail("NOT_FOUND", "Projet introuvable.");
      }
      if (isProjectClosed(project)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const trimmedTitle = title.trim();
      const trimmedDescription = description.trim();
      if (trimmedTitle.length === 0 || trimmedDescription.length === 0) {
        return fail("INVALID_INPUT", "Le titre et la description du sujet sont obligatoires.");
      }

      // Un admin/modo publie directement ; un membre passe par la validation (spec §8).
      const status = isActiveAdminOrModerator(membership) ? "PROPOSE" : "EN_ATTENTE_VALIDATION";
      const sujet = await sujetRepo.createSujet({
        projectId,
        groupId,
        title: trimmedTitle,
        description: trimmedDescription,
        authorUserId: requestingUserId,
        status,
        ...(sourcePollId ? { sourcePollId } : {}),
      });
      return ok(sujet);
    },

    async getSujet({ sujetId, requestingUserId, now }) {
      return loadVisibleSujet(sujetId, requestingUserId, now);
    },

    async listSujetsForProject({ projectId, requestingUserId, now }) {
      const project = await projectRepo.findProjectById(projectId);
      if (!project) return fail("NOT_FOUND", "Projet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, project.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ce projet.");
      }
      const all = await sujetRepo.listSujetsForProject(projectId);
      const resolved: Sujet[] = [];
      for (const sujet of all) {
        resolved.push(await resolveLazyTransition(sujetRepo, sujet, now));
      }
      const visible = resolved.filter(
        (s) => s.status !== "EN_ATTENTE_VALIDATION" || s.authorUserId === requestingUserId || isActiveAdminOrModerator(membership),
      );
      return ok(visible);
    },

    async validateSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdminOrModerator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut valider une proposition.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const updated = await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["EN_ATTENTE_VALIDATION"], "PROPOSE");
      if (!updated) return fail("WRONG_STATUS", "Ce sujet n'est plus en attente de validation.");
      return ok(updated);
    },

    async refuseSujet({ sujetId, requestingUserId, motif, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdminOrModerator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut refuser une proposition.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const trimmedMotif = motif.trim();
      if (trimmedMotif.length === 0) {
        return fail("MOTIF_REQUIRED", "Le motif de refus est obligatoire.");
      }
      const updated = await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["EN_ATTENTE_VALIDATION"], "REFUSE", {
        refusMotif: trimmedMotif,
      });
      if (!updated) return fail("WRONG_STATUS", "Ce sujet n'est plus en attente de validation.");
      return ok(updated);
    },

    async openVoteInteret({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur peut ouvrir le vote d'intérêt.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const deadline = computeVoteInteretDeadline(now);
      const updated = await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["PROPOSE"], "VOTE_INTERET", {
        voteInteretOuvertAt: now,
        voteInteretDeadlineAt: deadline,
      });
      if (!updated) return fail("WRONG_STATUS", "Ce sujet n'est pas (ou plus) au statut Proposé.");
      await homeInvalidator?.invalidate({ groupId: updated.groupId });
      return ok(updated);
    },

    async openDebatDirectly({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur peut ouvrir le débat directement.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const deadline = computeDebatDeadline(now);
      const updated = await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["PROPOSE"], "DEBAT", {
        debatOuvertAt: now,
        debatDeadlineAt: deadline,
      });
      if (!updated) return fail("WRONG_STATUS", "Ce sujet n'est pas (ou plus) au statut Proposé.");
      await homeInvalidator?.invalidate({ groupId: updated.groupId });
      return ok(updated);
    },

    async voteInteret({ sujetId, requestingUserId, valeur, now }) {
      const found = await sujetRepo.findSujetById(sujetId);
      if (!found) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, found.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut voter.");
      }
      if (isSujetReadOnly(found)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const resolved = await resolveLazyTransition(sujetRepo, found, now);
      if (resolved.status !== "VOTE_INTERET") {
        return fail("NOT_OPEN", "Le vote d'intérêt n'est plus ouvert pour ce sujet.");
      }
      try {
        const vote = await sujetRepo.upsertVoteInteret({ sujetId, userId: requestingUserId, valeur, now });
        await homeInvalidator?.invalidate({ groupId: found.groupId, onlyUserIds: [requestingUserId] });
        return ok(vote);
      } catch (err: unknown) {
        // Clôture engagée entre la garde et l écriture : refusée par la garde atomique du dépôt.
        if (err instanceof ProjectClosedError) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
        throw err;
      }
    },

    async getVoteInteretSummary({ sujetId, requestingUserId, now }) {
      const found = await sujetRepo.findSujetById(sujetId);
      if (!found) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, found.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ce vote.");
      }
      const resolved = await resolveLazyTransition(sujetRepo, found, now);
      const votes = await sujetRepo.listVoteInteretForSujet(sujetId);
      const own = votes.find((v) => v.userId === requestingUserId) ?? null;
      // R-611 : la répartition reste cachée tant que le vote est ouvert, quel
      // que soit l'utilisateur (contrairement à l'avis général du débat).
      const breakdown =
        resolved.status === "VOTE_INTERET"
          ? null
          : {
              oui: votes.filter((v) => v.valeur === "OUI").length,
              non: votes.filter((v) => v.valeur === "NON").length,
            };
      return ok({ participantCount: votes.length, ownVote: own?.valeur ?? null, breakdown });
    },

    async giveAvis({ sujetId, requestingUserId, valeur, now }) {
      const found = await sujetRepo.findSujetById(sujetId);
      if (!found) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, found.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut donner son avis.");
      }
      if (isSujetReadOnly(found)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const resolved = await resolveLazyTransition(sujetRepo, found, now);
      if (resolved.status !== "DEBAT") {
        return fail("NOT_IN_DEBAT", "L'avis général ne peut être donné que pendant le débat.");
      }
      const avis = await sujetRepo.upsertAvis({ sujetId, userId: requestingUserId, valeur, now });
      return ok(avis);
    },

    async getAvisSummary({ sujetId, requestingUserId, now }) {
      const found = await sujetRepo.findSujetById(sujetId);
      if (!found) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, found.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter l'avis général.");
      }
      await resolveLazyTransition(sujetRepo, found, now);
      const own = await sujetRepo.findAvis(sujetId, requestingUserId);
      const hasGiven = own !== null;
      if (!hasGiven) {
        return ok({ hasGiven: false, ownValeur: null, breakdown: null });
      }
      const all = await sujetRepo.listAvisForSujet(sujetId);
      return ok({
        hasGiven: true,
        ownValeur: own.valeur,
        breakdown: {
          pour: all.filter((a) => a.valeur === "POUR").length,
          contre: all.filter((a) => a.valeur === "CONTRE").length,
          sansAvis: all.filter((a) => a.valeur === "SANS_AVIS").length,
        },
      });
    },

    async updateSujetAnonymatMode({ sujetId, requestingUserId, mode, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur peut changer le mode d'anonymat d'un sujet.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const updated = await sujetRepo.updateSujetAnonymatModeIfStatusIn(sujetId, ANONYMAT_MODE_EDITABLE_STATUSES, mode);
      if (!updated) {
        return fail("WRONG_STATUS", "Le mode d'anonymat n'est plus modifiable : le débat a déjà été ouvert pour ce sujet.");
      }
      return ok(updated);
    },
  };
}
