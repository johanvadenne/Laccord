import { impersonationKey, personNameProblem } from "./personName";
import type { AuthRepository, GroupRepository } from "./repositories";
import { fail, ok, type Result } from "./types";

export type ProfileNameError = "INVALID_NAME" | "NOT_FOUND" | "NAME_TAKEN";
export type GroupNameError = "INVALID_NAME" | "FORBIDDEN" | "FULL_NAME_REQUIRED" | "NAME_TAKEN";

export interface GroupNameItem {
  groupId: string;
  groupName: string;
  /** Nom choisi dans ce groupe, `null` = nom principal. */
  displayName: string | null;
  /** Le groupe exige nom et prenom : le nom par groupe n'y est pas autorise. */
  nomPrenomExiges: boolean;
}

export interface ProfileService {
  updateName(input: { userId: string; name: string }): Promise<Result<{ name: string }, ProfileNameError>>;
  /** `name = null` efface le nom choisi dans le groupe (le nom principal s'affiche de nouveau). */
  setGroupName(input: { userId: string; groupId: string; name: string | null; now: Date }): Promise<Result<{ displayName: string | null }, GroupNameError>>;
  listGroupNames(input: { userId: string; now: Date }): Promise<GroupNameItem[]>;
}

export function createProfileService(deps: { authRepo: Pick<AuthRepository, "findUserById" | "setUserName" | "findUsersByIds">; groupRepo: GroupRepository }): ProfileService {
  const { authRepo, groupRepo } = deps;
  const TAKEN = "Un autre membre de ce groupe porte déjà ce nom, ou un nom qui s'y confond : choisissez-en un autre.";

  /** Un autre membre (actif ou suspendu) d'un de ces groupes affiche-t-il un nom de meme cle (casse, accents, homoglyphes) ? */
  async function nameTaken(userId: string, groupIds: string[], candidate: string): Promise<boolean> {
    const key = impersonationKey(candidate);
    for (const groupId of groupIds) {
      const members = (await groupRepo.listMembershipsForGroup(groupId)).filter((m) => m.userId !== userId && (m.status === "ACTIF" || m.status === "SUSPENDU"));
      if (members.length === 0) continue;
      const users = new Map((await authRepo.findUsersByIds(members.map((m) => m.userId))).map((u) => [u.id, u]));
      for (const m of members) {
        for (const shown of [users.get(m.userId)?.name, m.displayName]) if (shown && impersonationKey(shown) === key) return true;
      }
    }
    return false;
  }
  return {
    async updateName({ userId, name }) {
      const trimmed = name.trim();
      const problem = trimmed.length === 0 ? "Le nom affiché est obligatoire." : trimmed.length > 80 ? "Le nom affiché est trop long (80 caractères maximum)." : personNameProblem(trimmed);
      if (problem) return fail("INVALID_NAME", problem);
      const user = await authRepo.findUserById(userId);
      // Un compte anonymise ne reprend jamais de nom (il n'a plus de session ; garde de profondeur).
      if (!user || user.deletedAt !== null) return fail("NOT_FOUND", "Compte introuvable.");
      const groups = (await groupRepo.listMembershipsForUser(userId)).filter((m) => m.status === "ACTIF" || m.status === "SUSPENDU").map((m) => m.groupId);
      // Verification + ecriture SOUS verrou (par groupe, ordre fixe) : deux demandes simultanees de noms qui se confondent ne passent pas toutes les deux.
      return groupRepo.withNamesLock(groups, async () => {
        if (impersonationKey(trimmed) !== impersonationKey(user.name ?? "") && (await nameTaken(userId, groups, trimmed))) return fail("NAME_TAKEN", TAKEN);
        await authRepo.setUserName(userId, trimmed);
        return ok({ name: trimmed });
      });
    },

    async setGroupName({ userId, groupId, name, now }) {
      const membership = await groupRepo.findMembership(userId, groupId, now);
      if (!membership || membership.status !== "ACTIF") return fail("FORBIDDEN", "Seul un membre actif du groupe peut choisir son nom dans ce groupe.");
      const group = await groupRepo.findGroupById(groupId);
      if (!group) return fail("FORBIDDEN", "Seul un membre actif du groupe peut choisir son nom dans ce groupe.");
      if (name === null) {
        await groupRepo.setMembershipDisplayName(membership.id, null);
        return ok({ displayName: null });
      }
      if (group.nomPrenomExiges) return fail("FULL_NAME_REQUIRED", "Ce groupe exige votre nom et votre prénom : votre nom principal s'affiche. Modifiez-le dans votre profil.");
      const trimmed = name.trim();
      const problem = trimmed.length === 0 ? "Le nom ne peut pas être vide." : trimmed.length > 80 ? "Le nom est trop long (80 caractères maximum)." : personNameProblem(trimmed);
      if (problem) return fail("INVALID_NAME", problem);
      return groupRepo.withNamesLock([groupId], async () => {
        if (await nameTaken(userId, [groupId], trimmed)) return fail("NAME_TAKEN", TAKEN);
        await groupRepo.setMembershipDisplayName(membership.id, trimmed);
        return ok({ displayName: trimmed });
      });
    },

    async listGroupNames({ userId, now }) {
      const items: GroupNameItem[] = [];
      for (const listed of await groupRepo.listMembershipsForUser(userId)) {
        // Statut EFFECTIF (une suspension en cours compte) : seuls les groupes ou la personne peut agir sont proposes.
        const m = await groupRepo.findMembership(userId, listed.groupId, now);
        if (!m || m.status !== "ACTIF") continue;
        const group = await groupRepo.findGroupById(m.groupId);
        if (!group) continue;
        items.push({ groupId: group.id, groupName: group.name, displayName: group.nomPrenomExiges ? null : m.displayName, nomPrenomExiges: group.nomPrenomExiges });
      }
      return items;
    },
  };
}
