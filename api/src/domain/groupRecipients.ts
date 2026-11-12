import type { GroupRepository, ModerationRepository } from "./repositories";
import type { Membership } from "./types";

/**
 * Membres ACTIFS d'un groupe, hors suspendus par sanction (SUSPENSION non expirée à `now`) : les destinataires
 * légitimes d'une diffusion (annonce, événement). Les droits sont donc relus AU MOMENT de l'envoi, y compris pour
 * une tâche différée.
 */
export async function listActiveMemberships(
  groupRepo: Pick<GroupRepository, "listMembershipsForGroup">,
  moderationRepo: Pick<ModerationRepository, "listSanctionsForGroup"> | undefined,
  groupId: string,
  now: Date,
): Promise<Membership[]> {
  const memberships = await groupRepo.listMembershipsForGroup(groupId);
  const sanctions = moderationRepo ? await moderationRepo.listSanctionsForGroup(groupId) : [];
  const suspended = new Set(
    sanctions.filter((s) => s.niveau === "SUSPENSION" && s.expireAt !== null && s.expireAt.getTime() > now.getTime()).map((s) => s.userId),
  );
  return memberships.filter((m) => m.status === "ACTIF" && !suspended.has(m.userId));
}
