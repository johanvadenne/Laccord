import type { AuthRepository, GroupRepository } from "./repositories";
import type { Group, Membership, User } from "./types";

/**
 * Nom affiche d'une personne DANS un groupe (tranche 15, R-1301 a R-1304) : le nom choisi dans le groupe, sinon le nom principal du compte.
 * Un compte supprime a deja le nom « Ancien membre » (anonymisation en place). L'anonymat des contributions (« Membre anonyme », « Un membre »)
 * n'est jamais gere ici : ce module ne sert que pour les surfaces nominatives.
 */
export interface MemberNameEntry {
  /** Nom a afficher dans le groupe. */
  name: string | null;
  /** Nom principal du compte (a n'exposer qu'aux administrateurs du groupe, R-1303). */
  principalName: string | null;
  /** Compte supprime (anonymise) : affiche « Ancien membre », sans fiche. */
  deleted?: boolean;
}

export function nameInGroup(user: (Pick<User, "name"> & { deletedAt?: Date | null }) | undefined, membership: Pick<Membership, "displayName"> | undefined, group: Pick<Group, "nomPrenomExiges"> | null): MemberNameEntry {
  const principal = user?.name ?? null;
  const chosen = group && !group.nomPrenomExiges ? (membership?.displayName ?? null) : null;
  const entry: MemberNameEntry = { name: chosen ?? principal, principalName: principal };
  if (user && "deletedAt" in user && user.deletedAt) entry.deleted = true;
  return entry;
}

/** Noms de ces personnes dans ce groupe (3 requetes au plus, quel que soit leur nombre). */
export async function resolveMemberNames(
  deps: { authRepo: Pick<AuthRepository, "findUsersByIds">; groupRepo: Pick<GroupRepository, "findMembershipsByUserIds" | "findGroupById"> },
  groupId: string,
  userIds: string[],
  /** Personnes déjà lues par l'appelant (évite une seconde lecture). */
  preloadedUsers?: User[],
): Promise<Map<string, MemberNameEntry>> {
  const unique = [...new Set(userIds)];
  const [users, memberships, group] = await Promise.all([preloadedUsers ?? deps.authRepo.findUsersByIds(unique), deps.groupRepo.findMembershipsByUserIds(groupId, unique), deps.groupRepo.findGroupById(groupId)]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const membershipByUser = new Map(memberships.map((m) => [m.userId, m]));
  const out = new Map<string, MemberNameEntry>();
  for (const id of unique) {
    if (!userById.has(id)) continue;
    out.set(id, nameInGroup(userById.get(id), membershipByUser.get(id), group));
  }
  return out;
}
