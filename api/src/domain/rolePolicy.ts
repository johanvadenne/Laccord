import type { MembershipRole, MembershipStatus } from "./types";

/**
 * Règles de la tranche 17 (doc §4.2, R-03, R-301) : qui peut changer le rôle de qui, et le garde-fou « jamais zéro administrateur actif ».
 * Fonctions PURES : aucune lecture ni écriture. Le service les appelle sous le verrou du groupe, avec des faits relus dans la transaction.
 */
export const MEMBERSHIP_ROLES: readonly MembershipRole[] = ["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"];

/** Rôle que prend l'ancien administrateur après un transfert (valeur par défaut de la tranche, à confirmer). */
export const ROLE_AFTER_TRANSFER: MembershipRole = "MODERATEUR";

/** `status` est le statut EFFECTIF (une suspension en cours compte comme SUSPENDU). */
export interface RoleActor {
  role: MembershipRole;
  status: MembershipStatus;
}

export interface RoleTarget extends RoleActor {
  /** La suppression du compte de la personne est demandée. */
  deletionPending: boolean;
}

export type RoleChangeRefusal = "FORBIDDEN" | "NOT_FOUND" | "NOT_ACTIVE" | "LAST_ADMIN" | "TARGET_DELETION_PENDING";
export type TransferRefusal = Exclude<RoleChangeRefusal, "LAST_ADMIN"> | "SELF_TARGET";

export type RoleChangeDecision =
  | { kind: "REFUSED"; error: RoleChangeRefusal }
  | { kind: "UNCHANGED" }
  | { kind: "APPLY"; previousRole: MembershipRole };

export type TransferDecision =
  | { kind: "REFUSED"; error: TransferRefusal }
  | { kind: "APPLY"; targetPreviousRole: MembershipRole; actorNewRole: MembershipRole };

export const ROLE_REFUSAL_MESSAGES: Record<RoleChangeRefusal | "SELF_TARGET" | "RIGHTS_CHANGED", string> = {
  FORBIDDEN: "Seul un administrateur actif du groupe peut gérer les rôles.",
  /** Perdant d'une course : l'appelant était administrateur au début de la requête, plus sous le verrou. */
  RIGHTS_CHANGED: "Vos droits d'administrateur ont changé pendant l'opération : rechargez la page.",
  NOT_FOUND: "Cette personne n'est pas membre de ce groupe.",
  NOT_ACTIVE: "Le rôle ne peut être changé que pour un membre actif du groupe.",
  LAST_ADMIN: "Vous êtes le seul administrateur : désignez-en un autre avant de changer votre rôle.",
  // Texte public volontairement générique : l'état de suppression de compte d'une personne est privé.
  TARGET_DELETION_PENDING: "Cette personne ne peut pas devenir administrateur pour le moment.",
  SELF_TARGET: "Choisissez un autre membre : vous ne pouvez pas vous transférer l'administration à vous-même.",
};

export function isActiveAdminActor(actor: RoleActor | null): actor is RoleActor {
  return actor !== null && actor.status === "ACTIF" && actor.role === "ADMINISTRATEUR";
}

/**
 * @param otherActiveAdminExists vrai s'il existe un administrateur ACTIF autre que la cible.
 */
export function decideRoleChange(input: {
  actor: RoleActor | null;
  target: RoleTarget | null;
  requestedRole: MembershipRole;
  otherActiveAdminExists: boolean;
}): RoleChangeDecision {
  const { actor, target, requestedRole, otherActiveAdminExists } = input;
  if (!isActiveAdminActor(actor)) return { kind: "REFUSED", error: "FORBIDDEN" };
  if (!target) return { kind: "REFUSED", error: "NOT_FOUND" };
  if (target.status !== "ACTIF") return { kind: "REFUSED", error: "NOT_ACTIVE" };
  if (target.role === requestedRole) return { kind: "UNCHANGED" };
  if (requestedRole === "ADMINISTRATEUR" && target.deletionPending) return { kind: "REFUSED", error: "TARGET_DELETION_PENDING" };
  if (target.role === "ADMINISTRATEUR" && !otherActiveAdminExists) return { kind: "REFUSED", error: "LAST_ADMIN" };
  return { kind: "APPLY", previousRole: target.role };
}

export function decideTransfer(input: { actor: RoleActor | null; target: RoleTarget | null; targetIsActor: boolean }): TransferDecision {
  const { actor, target, targetIsActor } = input;
  if (!isActiveAdminActor(actor)) return { kind: "REFUSED", error: "FORBIDDEN" };
  if (targetIsActor) return { kind: "REFUSED", error: "SELF_TARGET" };
  if (!target) return { kind: "REFUSED", error: "NOT_FOUND" };
  if (target.status !== "ACTIF") return { kind: "REFUSED", error: "NOT_ACTIVE" };
  if (target.role !== "ADMINISTRATEUR" && target.deletionPending) return { kind: "REFUSED", error: "TARGET_DELETION_PENDING" };
  return { kind: "APPLY", targetPreviousRole: target.role, actorNewRole: ROLE_AFTER_TRANSFER };
}
