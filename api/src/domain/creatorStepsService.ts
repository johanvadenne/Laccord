import type { GroupRepository } from "./repositories";
import { fail, ok, type Result } from "./types";

/**
 * Carte « Prochaines étapes » du créateur d'un groupe (doc/fiche-membre-et-decouverte.md B.5, R-1725) : visible des administrateurs,
 * cases cochées AUTOMATIQUEMENT quand l'action est faite, carte qui disparaît quand tout est fait ou quand un administrateur la ferme.
 * Étape « charte » : la charte du groupe n'existe pas encore ; elle est remplacée par « Régler les paramètres du groupe », cochée dès
 * qu'un paramètre a été modifié (le journal de modération R-1240 l'enregistre).
 */
export type StepKey = "INVITER" | "PROJET" | "ANNONCE" | "REGLAGES";

export interface CreatorStepFacts {
  invitations: number;
  activeMembers: number;
  projects: number;
  announcements: number;
  parameterChanges: number;
}

export interface CreatorStepsRepository {
  facts(groupId: string): Promise<CreatorStepFacts>;
}

export interface CreatorStep {
  key: StepKey;
  label: string;
  done: boolean;
  /** Chemin web de l'action (relatif au groupe). */
  href: string;
}

export interface CreatorSteps {
  visible: boolean;
  steps: CreatorStep[];
}

export type CreatorStepsError = "FORBIDDEN";

export function computeSteps(facts: CreatorStepFacts, groupId: string): CreatorStep[] {
  return [
    { key: "INVITER", label: "Inviter des membres", done: facts.invitations > 0 || facts.activeMembers > 1, href: `/groupes/${groupId}/inviter` },
    { key: "PROJET", label: "Créer un premier projet", done: facts.projects > 0, href: `/groupes/${groupId}/projets/nouveau` },
    { key: "ANNONCE", label: "Publier une première annonce", done: facts.announcements > 0, href: `/groupes/${groupId}/annonces/nouvelle` },
    { key: "REGLAGES", label: "Régler les paramètres du groupe", done: facts.parameterChanges > 0, href: `/groupes/${groupId}/parametres` },
  ];
}

export interface CreatorStepsService {
  get(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<CreatorSteps, CreatorStepsError>>;
  close(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<Record<string, never>, CreatorStepsError>>;
}

export function createCreatorStepsService(deps: {
  groupRepo: Pick<GroupRepository, "findMembership" | "findGroupById" | "closeCreatorSteps">;
  repo: CreatorStepsRepository;
}): CreatorStepsService {
  const { groupRepo, repo } = deps;
  async function requireAdmin(groupId: string, userId: string, now: Date) {
    const m = await groupRepo.findMembership(userId, groupId, now);
    return m && m.status === "ACTIF" && m.role === "ADMINISTRATEUR";
  }
  return {
    async get({ groupId, requestingUserId, now }) {
      if (!(await requireAdmin(groupId, requestingUserId, now))) return fail("FORBIDDEN", "Réservé aux administrateurs du groupe.");
      const group = await groupRepo.findGroupById(groupId);
      if (!group) return fail("FORBIDDEN", "Réservé aux administrateurs du groupe.");
      if (group.etapesFermeesAt !== null) return ok({ visible: false, steps: [] });
      const steps = computeSteps(await repo.facts(groupId), groupId);
      // Tout est fait : la carte disparaît d'elle-même (R-1725).
      return ok({ visible: steps.some((s) => !s.done), steps });
    },
    async close({ groupId, requestingUserId, now }) {
      if (!(await requireAdmin(groupId, requestingUserId, now))) return fail("FORBIDDEN", "Réservé aux administrateurs du groupe.");
      await groupRepo.closeCreatorSteps(groupId, now);
      return ok({});
    },
  };
}
