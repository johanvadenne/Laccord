import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/** Tranche 17 : routes HTTP du changement de rôle et du transfert (statuts, validation, permissions, fuites, LAST_ADMIN enrichi). */
async function setup() {
  const harness = buildAppHarness();
  const { authRepo, groupRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const other = await groupRepo.createGroup({ name: "Autre village" });
  const people: Record<string, { id: string; cookie: string }> = {};
  const add = async (key: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE", status: "ACTIF" | "SUSPENDU" | "EN_ATTENTE" | "PARTI" = "ACTIF", groupId = group.id) => {
    const user = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    await groupRepo.createMembership({ userId: user.id, groupId, role, status });
    people[key] = { id: user.id, cookie: await harness.cookieFor(user.id) };
  };
  await add("admin", "ADMINISTRATEUR");
  await add("marie", "MEMBRE");
  await add("modo", "MODERATEUR");
  await add("simple", "MEMBRE");
  await add("susp", "MEMBRE", "SUSPENDU");
  await add("attente", "MEMBRE", "EN_ATTENTE");
  await add("parti", "MEMBRE", "PARTI");
  await add("etranger", "MEMBRE", "ACTIF", other.id);
  const stranger = await authRepo.createUser({ email: "dehors@example.test", name: "dehors" });
  people.dehors = { id: stranger.id, cookie: await harness.cookieFor(stranger.id) };
  const patchRole = (as: string, userId: string, body: unknown, groupId = group.id) =>
    harness.app.request(`/groups/${groupId}/members/${userId}/role`, {
      method: "PATCH",
      headers: { cookie: people[as]!.cookie, "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const transfer = (as: string, body: unknown, groupId = group.id) =>
    harness.app.request(`/groups/${groupId}/transfer-administration`, {
      method: "POST",
      headers: { cookie: people[as]!.cookie, "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { harness, group, people, patchRole, transfer };
}

describe("PATCH /groups/{groupId}/members/{userId}/role", () => {
  it("un administrateur nomme un modérateur : 200 { userId, role, previousRole }, rôle visible dans Participants", async () => {
    const { harness, group, people, patchRole } = await setup();
    const res = await patchRole("admin", people.marie!.id, { role: "MODERATEUR" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: people.marie!.id, role: "MODERATEUR", previousRole: "MEMBRE" });
    const list = await harness.app.request(`/groups/${group.id}/participants`, { headers: { cookie: people.simple!.cookie } });
    const participants = (await list.json()) as Array<{ userId: string; role: string }>;
    expect(participants.find((p) => p.userId === people.marie!.id)?.role).toBe("MODERATEUR");
    expect(participants.map((p) => p.userId)).not.toContain(people.attente!.id);
  });

  it("idempotent : 200 et aucun doublon dans le journal", async () => {
    const { harness, people, patchRole } = await setup();
    await patchRole("admin", people.marie!.id, { role: "MODERATEUR" });
    const again = await patchRole("admin", people.marie!.id, { role: "MODERATEUR" });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ role: "MODERATEUR", previousRole: "MODERATEUR" });
    expect(harness.repos.moderationRepo.journal.filter((j) => j.type === "ROLE_MODIFIE")).toHaveLength(1);
  });

  it("refus 403 sans fuite pour modérateur, membre, suspendu, en attente, ancien membre, non-membre et groupe inconnu (corps identiques)", async () => {
    const { harness, group, people, patchRole } = await setup();
    const bodies = new Set<string>();
    for (const who of ["modo", "simple", "susp", "attente", "parti", "dehors"]) {
      const res = await patchRole(who, people.marie!.id, { role: "ADMINISTRATEUR" });
      expect(res.status, who).toBe(403);
      bodies.add(await res.text());
    }
    const unknown = await harness.app.request(`/groups/inconnu/members/${people.marie!.id}/role`, {
      method: "PATCH",
      headers: { cookie: people.dehors!.cookie, "content-type": "application/json" },
      body: JSON.stringify({ role: "MEMBRE" }),
    });
    expect(unknown.status).toBe(403);
    bodies.add(await unknown.text());
    expect(bodies.size).toBe(1);
    expect([...bodies][0]).not.toContain("@example.test");
    expect(harness.repos.groupRepo.memberships.find((m) => m.userId === people.marie!.id && m.groupId === group.id)?.role).toBe("MEMBRE");
  });

  it("sans session : 401", async () => {
    const { harness, group, people } = await setup();
    const res = await harness.app.request(`/groups/${group.id}/members/${people.marie!.id}/role`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "MEMBRE" }),
    });
    expect(res.status).toBe(401);
  });

  it("cible inconnue ou d'un autre groupe (IDOR) : 404 identiques ; cible non active : 409 NOT_ACTIVE", async () => {
    const { people, patchRole } = await setup();
    const unknown = await patchRole("admin", "personne-inconnue", { role: "MODERATEUR" });
    const idor = await patchRole("admin", people.etranger!.id, { role: "MODERATEUR" });
    expect(unknown.status).toBe(404);
    expect(idor.status).toBe(404);
    expect((await unknown.json()) as unknown).toEqual(await idor.json());
    for (const who of ["susp", "attente", "parti"]) {
      const res = await patchRole("admin", people[who]!.id, { role: "MODERATEUR" });
      expect(res.status, who).toBe(409);
      expect(((await res.json()) as { error: string }).error).toBe("NOT_ACTIVE");
    }
  });

  it("validation : rôle hors énumération, corps vide, JSON mal formé, rôle manquant, identifiant avec octet nul = 400 typés, jamais 500", async () => {
    const { people, patchRole, harness, group } = await setup();
    for (const body of [{ role: "SUPERADMIN" }, {}, { role: 3 }, { role: null }, [], "null"]) {
      const res = await patchRole("admin", people.marie!.id, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe("INVALID_INPUT");
    }
    const malformed = await patchRole("admin", people.marie!.id, "{pas du json");
    expect(malformed.status).toBe(400);
    expect(((await malformed.json()) as { error: string }).error).toBe("INVALID_JSON");
    const empty = await patchRole("admin", people.marie!.id, "");
    expect(empty.status).toBe(400);
    const nul = await harness.app.request(`/groups/${group.id}/members/abc%00/role`, {
      method: "PATCH",
      headers: { cookie: people.admin!.cookie, "content-type": "application/json" },
      body: JSON.stringify({ role: "MEMBRE" }),
    });
    expect(nul.status).toBe(400);
  });

  it("R-03 : le seul administrateur ne peut pas se rétrograder : 409 LAST_ADMIN, message clair", async () => {
    const { people, patchRole } = await setup();
    const res = await patchRole("admin", people.admin!.id, { role: "MODERATEUR" });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe("LAST_ADMIN");
    expect(body.message).toBe("Vous êtes le seul administrateur : désignez-en un autre avant de changer votre rôle.");
  });

  it("promotion refusée (409) pour une cible dont la suppression est demandée", async () => {
    const { harness, people, patchRole } = await setup();
    const marie = harness.repos.authRepo.users.find((u) => u.id === people.marie!.id)!;
    marie.deletionRequestedAt = new Date();
    const res = await patchRole("admin", people.marie!.id, { role: "ADMINISTRATEUR" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("TARGET_DELETION_PENDING");
    expect((await patchRole("admin", people.marie!.id, { role: "MODERATEUR" })).status).toBe(200);
  });

  it("un compte dont la suppression est demandée ne peut pas gérer les rôles (ACCOUNT_DELETION_PENDING)", async () => {
    const { harness, people, patchRole } = await setup();
    const admin = harness.repos.authRepo.users.find((u) => u.id === people.admin!.id)!;
    admin.deletionRequestedAt = new Date();
    const res = await patchRole("admin", people.marie!.id, { role: "MODERATEUR" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("ACCOUNT_DELETION_PENDING");
  });
});

describe("POST /groups/{groupId}/transfer-administration", () => {
  it("transfère : cible administrateur, appelant modérateur, une entrée de journal", async () => {
    const { harness, group, people, transfer } = await setup();
    const res = await transfer("admin", { userId: people.marie!.id });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: people.marie!.id, role: "ADMINISTRATEUR", previousRole: "MEMBRE", formerAdministratorRole: "MODERATEUR" });
    const roles = Object.fromEntries(harness.repos.groupRepo.memberships.filter((m) => m.groupId === group.id).map((m) => [m.userId, m.role]));
    expect(roles[people.marie!.id]).toBe("ADMINISTRATEUR");
    expect(roles[people.admin!.id]).toBe("MODERATEUR");
    expect(harness.repos.moderationRepo.journal.filter((j) => j.type === "ROLE_MODIFIE")).toHaveLength(1);
  });

  it("refus typés : soi-même 400 SELF_TARGET, inconnu 404, non actif 409, non administrateur 403, corps invalide 400", async () => {
    const { people, transfer } = await setup();
    expect(((await (await transfer("admin", { userId: people.admin!.id })).json()) as { error: string }).error).toBe("SELF_TARGET");
    expect((await transfer("admin", { userId: people.admin!.id })).status).toBe(400);
    expect((await transfer("admin", { userId: "inconnu" })).status).toBe(404);
    expect((await transfer("admin", { userId: people.etranger!.id })).status).toBe(404);
    expect((await transfer("admin", { userId: people.attente!.id })).status).toBe(409);
    expect((await transfer("modo", { userId: people.marie!.id })).status).toBe(403);
    expect((await transfer("dehors", { userId: people.marie!.id })).status).toBe(403);
    for (const body of [{}, { userId: "" }, { userId: 4 }, "{oops"]) {
      expect((await transfer("admin", body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("un second transfert identique est refusé : l'ancien administrateur n'est plus administrateur (403)", async () => {
    const { people, transfer } = await setup();
    expect((await transfer("admin", { userId: people.marie!.id })).status).toBe(200);
    expect((await transfer("admin", { userId: people.marie!.id })).status).toBe(403);
  });
});

describe("DELETE-ish : suppression de compte et issue du dernier administrateur", () => {
  it("LAST_ADMIN liste les groupes bloquants (identifiant et nom), puis la demande passe après le transfert", async () => {
    const { harness, group, people, transfer } = await setup();
    const request = () =>
      harness.app.request("/me/suppression", {
        method: "POST",
        headers: { cookie: people.admin!.cookie, "content-type": "application/json" },
        body: JSON.stringify({ confirmation: "SUPPRIMER" }),
      });
    const refused = await request();
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as { error: string; message: string; groups: Array<{ id: string; name: string }> };
    expect(body.error).toBe("LAST_ADMIN");
    expect(body.groups).toEqual([{ id: group.id, name: "Village du Lac" }]);
    expect(body.message).not.toMatch(/quittez-le/);
    expect((await transfer("admin", { userId: people.marie!.id })).status).toBe(200);
    expect((await request()).status).toBe(200);
  });
});
