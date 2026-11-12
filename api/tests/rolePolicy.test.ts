import { describe, expect, it } from "vitest";
import {
  MEMBERSHIP_ROLES,
  ROLE_AFTER_TRANSFER,
  decideRoleChange,
  decideTransfer,
  type RoleActor,
  type RoleTarget,
} from "../src/domain/rolePolicy";
import type { MembershipRole, MembershipStatus } from "../src/domain/types";

const STATUSES: MembershipStatus[] = ["INVITE", "EN_ATTENTE", "ACTIF", "SUSPENDU", "PARTI"];

function actor(role: MembershipRole, status: MembershipStatus): RoleActor {
  return { role, status };
}
function target(role: MembershipRole, status: MembershipStatus, deletionPending = false): RoleTarget {
  return { role, status, deletionPending };
}

describe("decideRoleChange : matrice complète rôle appelant x statut appelant x cible x rôle demandé", () => {
  it("seul un administrateur ACTIF peut changer un rôle (toutes les autres combinaisons : FORBIDDEN, même pour une cible inconnue)", () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const status of STATUSES) {
        const allowed = role === "ADMINISTRATEUR" && status === "ACTIF";
        for (const requestedRole of MEMBERSHIP_ROLES) {
          const d = decideRoleChange({ actor: actor(role, status), target: target("MEMBRE", "ACTIF"), requestedRole, otherActiveAdminExists: true });
          if (!allowed) expect(d).toEqual({ kind: "REFUSED", error: "FORBIDDEN" });
          else expect(d.kind === "REFUSED" && d.error === "FORBIDDEN").toBe(false);
        }
        if (!allowed) {
          expect(decideRoleChange({ actor: actor(role, status), target: null, requestedRole: "MEMBRE", otherActiveAdminExists: true })).toEqual({ kind: "REFUSED", error: "FORBIDDEN" });
        }
      }
    }
  });

  it("un non-membre (aucune adhésion) est refusé en FORBIDDEN", () => {
    expect(decideRoleChange({ actor: null, target: target("MEMBRE", "ACTIF"), requestedRole: "MODERATEUR", otherActiveAdminExists: true })).toEqual({ kind: "REFUSED", error: "FORBIDDEN" });
  });

  it("cible inconnue du groupe : NOT_FOUND", () => {
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: null, requestedRole: "MODERATEUR", otherActiveAdminExists: true })).toEqual({ kind: "REFUSED", error: "NOT_FOUND" });
  });

  it("cible non active (invitée, en attente, suspendue, partie) : NOT_ACTIVE, quel que soit le rôle demandé", () => {
    for (const status of STATUSES.filter((s) => s !== "ACTIF")) {
      for (const role of MEMBERSHIP_ROLES) {
        for (const requestedRole of MEMBERSHIP_ROLES) {
          expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target(role, status), requestedRole, otherActiveAdminExists: true })).toEqual({ kind: "REFUSED", error: "NOT_ACTIVE" });
        }
      }
    }
  });

  it("même rôle : UNCHANGED (idempotent), y compris pour le seul administrateur qui se redemande administrateur", () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const other of [true, false]) {
        expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target(role, "ACTIF"), requestedRole: role, otherActiveAdminExists: other })).toEqual({ kind: "UNCHANGED" });
      }
    }
  });

  it("même rôle pour une cible dont la suppression est demandée : UNCHANGED (rien à promouvoir)", () => {
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF", true), requestedRole: "ADMINISTRATEUR", otherActiveAdminExists: false })).toEqual({ kind: "UNCHANGED" });
  });

  it("promotion, rétrogradation et changement latéral d'un non-administrateur : APPLY avec le rôle précédent", () => {
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MEMBRE", "ACTIF"), requestedRole: "MODERATEUR", otherActiveAdminExists: false })).toEqual({ kind: "APPLY", previousRole: "MEMBRE" });
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MEMBRE", "ACTIF"), requestedRole: "ADMINISTRATEUR", otherActiveAdminExists: false })).toEqual({ kind: "APPLY", previousRole: "MEMBRE" });
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MODERATEUR", "ACTIF"), requestedRole: "MEMBRE", otherActiveAdminExists: false })).toEqual({ kind: "APPLY", previousRole: "MODERATEUR" });
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MODERATEUR", "ACTIF"), requestedRole: "ADMINISTRATEUR", otherActiveAdminExists: true })).toEqual({ kind: "APPLY", previousRole: "MODERATEUR" });
  });

  it("R-03 : rétrograder un administrateur sans AUTRE administrateur actif est refusé (LAST_ADMIN), avec un autre il passe", () => {
    for (const requestedRole of ["MODERATEUR", "MEMBRE"] as const) {
      expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF"), requestedRole, otherActiveAdminExists: false })).toEqual({ kind: "REFUSED", error: "LAST_ADMIN" });
      expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF"), requestedRole, otherActiveAdminExists: true })).toEqual({ kind: "APPLY", previousRole: "ADMINISTRATEUR" });
    }
  });

  it("cible en suppression de compte : promotion en administrateur refusée, autres changements permis", () => {
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MEMBRE", "ACTIF", true), requestedRole: "ADMINISTRATEUR", otherActiveAdminExists: true })).toEqual({ kind: "REFUSED", error: "TARGET_DELETION_PENDING" });
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MODERATEUR", "ACTIF", true), requestedRole: "ADMINISTRATEUR", otherActiveAdminExists: true })).toEqual({ kind: "REFUSED", error: "TARGET_DELETION_PENDING" });
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MEMBRE", "ACTIF", true), requestedRole: "MODERATEUR", otherActiveAdminExists: true })).toEqual({ kind: "APPLY", previousRole: "MEMBRE" });
    expect(decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF", true), requestedRole: "MEMBRE", otherActiveAdminExists: true })).toEqual({ kind: "APPLY", previousRole: "ADMINISTRATEUR" });
  });

  it("jamais d'état final sans administrateur : sur toute la matrice, un APPLY ne rétrograde un administrateur que s'il en reste un autre", () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const requestedRole of MEMBERSHIP_ROLES) {
        for (const other of [true, false]) {
          const d = decideRoleChange({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target(role, "ACTIF"), requestedRole, otherActiveAdminExists: other });
          if (d.kind === "APPLY" && role === "ADMINISTRATEUR") expect(other).toBe(true);
        }
      }
    }
  });
});

describe("decideTransfer", () => {
  it("réservé à un administrateur actif", () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const status of STATUSES) {
        const allowed = role === "ADMINISTRATEUR" && status === "ACTIF";
        const d = decideTransfer({ actor: actor(role, status), target: target("MEMBRE", "ACTIF"), targetIsActor: false });
        if (allowed) expect(d.kind).toBe("APPLY");
        else expect(d).toEqual({ kind: "REFUSED", error: "FORBIDDEN" });
      }
    }
    expect(decideTransfer({ actor: null, target: target("MEMBRE", "ACTIF"), targetIsActor: false })).toEqual({ kind: "REFUSED", error: "FORBIDDEN" });
  });

  it("l'appelant devient modérateur, la cible administrateur", () => {
    expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MODERATEUR", "ACTIF"), targetIsActor: false })).toEqual({
      kind: "APPLY",
      targetPreviousRole: "MODERATEUR",
      actorNewRole: ROLE_AFTER_TRANSFER,
    });
    expect(ROLE_AFTER_TRANSFER).toBe("MODERATEUR");
  });

  it("cible = soi : SELF_TARGET ; cible inconnue : NOT_FOUND ; cible non active : NOT_ACTIVE", () => {
    expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF"), targetIsActor: true })).toEqual({ kind: "REFUSED", error: "SELF_TARGET" });
    expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: null, targetIsActor: false })).toEqual({ kind: "REFUSED", error: "NOT_FOUND" });
    for (const status of STATUSES.filter((s) => s !== "ACTIF")) {
      expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MEMBRE", status), targetIsActor: false })).toEqual({ kind: "REFUSED", error: "NOT_ACTIVE" });
    }
  });

  it("cible déjà administrateur : le transfert reste valide (même en suppression de compte demandée)", () => {
    expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF"), targetIsActor: false }).kind).toBe("APPLY");
    expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("ADMINISTRATEUR", "ACTIF", true), targetIsActor: false }).kind).toBe("APPLY");
  });

  it("cible en suppression de compte et non administrateur : refusée", () => {
    expect(decideTransfer({ actor: actor("ADMINISTRATEUR", "ACTIF"), target: target("MEMBRE", "ACTIF", true), targetIsActor: false })).toEqual({ kind: "REFUSED", error: "TARGET_DELETION_PENDING" });
  });
});
