import { nameInGroup } from "./memberNames";
import type { AuthRepository, GroupRepository, ModerationRepository } from "./repositories";
import { fail, ok, type MembershipRole, type Result, type SanctionNiveau } from "./types";

/**
 * Fiche d'un membre (tranche 15, doc/fiche-membre-et-decouverte.md partie A). Volontairement MINIMALE :
 *  - jamais de groupes en commun (R-1705), jamais de statistiques d'activite (R-1706), jamais d'adresse e-mail ;
 *  - le nom principal du compte n'est montre qu'aux administrateurs (R-1303), seulement s'il differe du nom du groupe ;
 *  - les sanctions en cours (niveau et echeance, jamais le motif) ne sont montrees qu'aux administrateurs et moderateurs.
 * Qui peut voir : un membre ACTIF (non suspendu) du groupe. Qui a une fiche : un membre actif ou suspendu d'un compte non supprime.
 */
export type MemberCardError = "FORBIDDEN" | "NOT_FOUND";

export interface MemberCard {
  userId: string;
  name: string | null;
  /** Nom principal, administrateurs seulement et seulement s'il differe du nom du groupe. */
  principalName: string | null;
  role: MembershipRole;
  membreDepuis: Date;
  self: boolean;
  /** Suspension en cours (statut effectif). */
  suspended: boolean;
  /** Administrateurs et moderateurs : sanctions en cours (sans motif) ; `null` pour les autres. */
  sanctionsEnCours: Array<{ niveau: SanctionNiveau; expireAt: Date | null }> | null;
  /** Actions deja presentes ailleurs (page de moderation) ; la fiche n'en invente aucune. */
  actions: { canModerate: boolean; canSuspendOrExclude: boolean };
}

export interface MemberCardService {
  get(input: { groupId: string; targetUserId: string; requestingUserId: string; now: Date }): Promise<Result<MemberCard, MemberCardError>>;
}

export function createMemberCardService(deps: {
  groupRepo: Pick<GroupRepository, "findMembership" | "findGroupById">;
  authRepo: Pick<AuthRepository, "findUserById">;
  moderationRepo?: Pick<ModerationRepository, "listSanctionsForUser">;
}): MemberCardService {
  const { groupRepo, authRepo, moderationRepo } = deps;
  return {
    async get({ groupId, targetUserId, requestingUserId, now }) {
      const viewer = await groupRepo.findMembership(requestingUserId, groupId, now);
      if (!viewer || viewer.status !== "ACTIF") return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter la fiche d'un membre.");
      const notFound = () => fail("NOT_FOUND", "Cette personne n'a pas de fiche dans ce groupe.");
      const target = await groupRepo.findMembership(targetUserId, groupId, now);
      if (!target || (target.status !== "ACTIF" && target.status !== "SUSPENDU")) return notFound();
      const user = await authRepo.findUserById(targetUserId);
      if (!user || user.deletedAt !== null) return notFound();
      const group = await groupRepo.findGroupById(groupId);

      const viewerIsAdmin = viewer.role === "ADMINISTRATEUR";
      const viewerIsManager = viewerIsAdmin || viewer.role === "MODERATEUR";
      const self = requestingUserId === targetUserId;
      const entry = nameInGroup(user, target, group);
      let sanctionsEnCours: MemberCard["sanctionsEnCours"] = null;
      if (viewerIsManager && moderationRepo) {
        const all = await moderationRepo.listSanctionsForUser(targetUserId, groupId);
        sanctionsEnCours = all.filter((s) => s.expireAt === null || s.expireAt.getTime() > now.getTime()).map((s) => ({ niveau: s.niveau, expireAt: s.expireAt }));
      }
      return ok({
        userId: targetUserId,
        name: entry.name,
        principalName: viewerIsAdmin && entry.principalName !== entry.name ? entry.principalName : null,
        role: target.role,
        membreDepuis: target.createdAt,
        self,
        suspended: target.status === "SUSPENDU",
        sanctionsEnCours,
        actions: { canModerate: viewerIsManager && !self, canSuspendOrExclude: viewerIsAdmin && !self },
      });
    },
  };
}
