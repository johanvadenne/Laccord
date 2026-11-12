import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getMemberCard: vi.fn(),
  listParticipants: vi.fn(),
  changeMemberRole: vi.fn(),
  transferAdministration: vi.fn(),
  requestDeletion: vi.fn(),
  leaveGroup: vi.fn(),
  listGroups: vi.fn(),
  getAnnouncementSettings: vi.fn(),
  getPollSettings: vi.fn(),
}));
vi.mock("$lib/server/api", () => ({ api: Object.fromEntries(Object.entries(m).map(([k, fn]) => [k, (...a: unknown[]) => fn(...a)])) }));

import { ApiError, extractBlockingGroups } from "../src/lib/server/apiClient";
import { describeRoleEntry } from "../src/lib/journalRole";
import { load as loadFiche } from "../src/routes/groupes/[id]/membres/[userId]/+page.server";
import { actions as roleActions, load as loadRole } from "../src/routes/groupes/[id]/membres/[userId]/role/+page.server";
import { load as loadTransfert } from "../src/routes/groupes/[id]/parametres/transfert/+page.server";
import { actions as confirmActions, load as loadConfirm } from "../src/routes/groupes/[id]/parametres/transfert/confirmer/+page.server";
import { actions as suppression } from "../src/routes/parametres/donnees/suppression/+page.server";
import { actions as quitter } from "../src/routes/groupes/[id]/quitter/+page.server";
import { load as loadParametres } from "../src/routes/groupes/[id]/parametres/+page.server";

const mem = (role: string, status = "ACTIF") => [{ groupId: "g1", groupName: "Village du Lac", role, status, membershipId: "m1" }];
const user = (role: string, status = "ACTIF") => ({ id: "admin1", email: "a@example.test", name: "Alice", memberships: mem(role, status), suppression: null });

const jar = new Map<string, string>();
const cookies = { get: (n: string) => jar.get(n), set: (n: string, v: string) => void jar.set(n, v), delete: (n: string) => void jar.delete(n) };

function ev(opts: { params?: Record<string, string>; query?: string; form?: Record<string, string>; user?: unknown } = {}) {
  const body = new FormData();
  for (const [k, v] of Object.entries(opts.form ?? {})) body.set(k, v);
  return {
    url: new URL(`http://localhost/x${opts.query ?? ""}`),
    params: opts.params ?? { id: "g1", userId: "marie1" },
    parent: async () => ({ user: opts.user ?? user("ADMINISTRATEUR") }),
    request: { formData: async () => body, headers: new Headers() },
    cookies,
  } as never;
}
async function redirectOf(fn: () => unknown): Promise<{ status: number; location: string } | null> {
  try {
    await fn();
  } catch (e) {
    const r = e as { status?: number; location?: string };
    if (typeof r.status === "number" && typeof r.location === "string") return { status: r.status, location: r.location };
    throw e;
  }
  return null;
}
async function errorOf(fn: () => unknown): Promise<{ status: number; body: { message: string } } | null> {
  try {
    await fn();
  } catch (e) {
    const r = e as { status?: number; body?: { message: string } };
    if (typeof r.status === "number" && r.body) return { status: r.status, body: r.body };
    throw e;
  }
  return null;
}
const failOf = (r: unknown) => r as { status: number; data: Record<string, unknown> };

const CARD = { userId: "marie1", name: "Marie", principalName: null, role: "MEMBRE", membreDepuis: "2026-01-01T00:00:00.000Z", self: false, sanctionsEnCours: null, actions: { canModerate: true, canSuspendOrExclude: true } };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  jar.clear();
});

describe("fiche d'un membre : section Rôle", () => {
  it("un administrateur voit la section et sait s'il existe un autre administrateur", async () => {
    m.getMemberCard.mockResolvedValue({ ...CARD, role: "ADMINISTRATEUR", self: true, userId: "admin1" });
    m.listParticipants.mockResolvedValue([{ userId: "admin1", name: "Alice", role: "ADMINISTRATEUR" }, { userId: "marie1", name: "Marie", role: "MEMBRE" }]);
    const alone = (await loadFiche(ev({ params: { id: "g1", userId: "admin1" } }))) as { canManageRole: boolean; onlyAdmin: boolean };
    expect(alone).toMatchObject({ canManageRole: true, onlyAdmin: true });
    m.listParticipants.mockResolvedValue([{ userId: "admin1", name: "Alice", role: "ADMINISTRATEUR" }, { userId: "paul1", name: "Paul", role: "ADMINISTRATEUR" }]);
    const two = (await loadFiche(ev({ params: { id: "g1", userId: "admin1" } }))) as { onlyAdmin: boolean };
    expect(two.onlyAdmin).toBe(false);
  });

  it("un modérateur ou un membre ne voit pas la section et la liste des participants n'est pas demandée", async () => {
    m.getMemberCard.mockResolvedValue(CARD);
    for (const role of ["MODERATEUR", "MEMBRE"]) {
      const data = (await loadFiche(ev({ user: user(role) }))) as { canManageRole: boolean };
      expect(data.canManageRole).toBe(false);
    }
    expect(m.listParticipants).not.toHaveBeenCalled();
  });

  it("un administrateur suspendu ne voit pas la section", async () => {
    m.getMemberCard.mockResolvedValue(CARD);
    expect(((await loadFiche(ev({ user: user("ADMINISTRATEUR", "SUSPENDU") }))) as { canManageRole: boolean }).canManageRole).toBe(false);
  });

  it("le message de retour vient d'un cookie à usage unique : une adresse forgée n'affiche rien, un rechargement non plus", async () => {
    m.getMemberCard.mockResolvedValue(CARD);
    m.listParticipants.mockResolvedValue([]);
    expect(((await loadFiche(ev({ query: "?role=modifie" }))) as { roleMessage: string | null }).roleMessage).toBeNull();
    jar.set("laccord_flash_role", "modifie");
    expect(((await loadFiche(ev())) as { roleMessage: string | null }).roleMessage).toBe("modifie");
    expect(((await loadFiche(ev())) as { roleMessage: string | null }).roleMessage).toBeNull();
    jar.set("laccord_flash_role", "inchange");
    expect(((await loadFiche(ev())) as { roleMessage: string | null }).roleMessage).toBe("inchange");
    jar.set("laccord_flash_role", "<script>");
    expect(((await loadFiche(ev())) as { roleMessage: string | null }).roleMessage).toBeNull();
  });

  it("le message n'est montré qu'à un membre actif (jamais à un suspendu)", async () => {
    m.getMemberCard.mockResolvedValue(CARD);
    jar.set("laccord_flash_role", "modifie");
    expect(((await loadFiche(ev({ user: user("MEMBRE", "SUSPENDU") }))) as { roleMessage: string | null }).roleMessage).toBeNull();
  });

  it("fiche d'une personne suspendue : pas de formulaire de rôle, une explication", async () => {
    m.getMemberCard.mockResolvedValue({ ...CARD, suspended: true });
    m.listParticipants.mockResolvedValue([]);
    expect(await loadFiche(ev())).toMatchObject({ canManageRole: false, suspendedTarget: true });
  });
});

describe("page de confirmation du rôle", () => {
  it("refuse un non-administrateur (403) sans appeler l'API, et un identifiant mal formé (404)", async () => {
    expect((await errorOf(() => loadRole(ev({ query: "?role=MODERATEUR", user: user("MODERATEUR") }))))?.status).toBe(403);
    expect((await errorOf(() => loadRole(ev({ query: "?role=MODERATEUR", params: { id: "g1", userId: "../x" } }))))?.status).toBe(404);
    expect(m.getMemberCard).not.toHaveBeenCalled();
  });

  it("un rôle absent ou hors énumération renvoie à la fiche (jamais d'erreur 500)", async () => {
    for (const q of ["", "?role=SUPERADMIN", "?role="]) {
      expect(await redirectOf(() => loadRole(ev({ query: q })))).toEqual({ status: 303, location: "/groupes/g1/membres/marie1#role" });
    }
  });

  it("affiche le nom, le rôle actuel et le rôle demandé", async () => {
    m.getMemberCard.mockResolvedValue(CARD);
    const data = (await loadRole(ev({ query: "?role=MODERATEUR" }))) as { name: string; currentRole: string; requestedRole: string };
    expect(data).toMatchObject({ name: "Marie", currentRole: "MEMBRE", requestedRole: "MODERATEUR" });
  });

  it("l'action exécute le changement et revient à la fiche avec le message de succès", async () => {
    m.changeMemberRole.mockResolvedValue({ userId: "marie1", role: "MODERATEUR", previousRole: "MEMBRE" });
    expect(await redirectOf(() => roleActions.default!(ev({ form: { role: "MODERATEUR" } })))).toEqual({ status: 303, location: "/groupes/g1/membres/marie1#role" });
    expect(jar.get("laccord_flash_role")).toBe("modifie");
    expect(m.changeMemberRole).toHaveBeenCalledWith(expect.anything(), "g1", "marie1", "MODERATEUR");
  });

  it("même rôle (idempotent) : message « inchangé »", async () => {
    m.changeMemberRole.mockResolvedValue({ userId: "marie1", role: "MODERATEUR", previousRole: "MODERATEUR" });
    await redirectOf(() => roleActions.default!(ev({ form: { role: "MODERATEUR" } })));
    expect(jar.get("laccord_flash_role")).toBe("inchange");
  });

  it("rôle invalide ou identifiant mal formé : 400 avant tout appel à l'API", async () => {
    expect(failOf(await roleActions.default!(ev({ form: { role: "ROI" } }))).status).toBe(400);
    expect(failOf(await roleActions.default!(ev({ form: {} }))).status).toBe(400);
    expect(failOf(await roleActions.default!(ev({ form: { role: "MEMBRE" }, params: { id: "g1", userId: "a/b" } }))).status).toBe(400);
    expect(m.changeMemberRole).not.toHaveBeenCalled();
  });

  it("refus de l'API relayés avec leur message : dernier administrateur, droits perdus, cible non active", async () => {
    m.changeMemberRole.mockRejectedValue(new ApiError(409, { error: "LAST_ADMIN", message: "Vous êtes le seul administrateur : désignez-en un autre avant de changer votre rôle." }));
    const last = failOf(await roleActions.default!(ev({ form: { role: "MEMBRE" } })));
    expect(last).toMatchObject({ status: 409, data: { error: expect.stringContaining("seul administrateur"), lastAdmin: true } });
    m.changeMemberRole.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "Seul un administrateur actif du groupe peut gérer les rôles." }));
    expect(failOf(await roleActions.default!(ev({ form: { role: "MEMBRE" } }))).status).toBe(403);
    m.changeMemberRole.mockRejectedValue(new ApiError(409, { error: "NOT_ACTIVE", message: "Le rôle ne peut être changé que pour un membre actif du groupe." }));
    expect(failOf(await roleActions.default!(ev({ form: { role: "MEMBRE" } }))).data.lastAdmin).toBe(false);
  });
});

describe("transfert de l'administration", () => {
  it("le choix liste les membres actifs sauf soi-même, réservé aux administrateurs", async () => {
    m.listParticipants.mockResolvedValue([
      { userId: "admin1", name: "Alice", role: "ADMINISTRATEUR", suspended: false },
      { userId: "marie1", name: "Marie", role: "MEMBRE", suspended: false },
      { userId: "paul1", name: "Paul", role: "MODERATEUR", suspended: true },
      { userId: "bob1", name: "Bob", role: "ADMINISTRATEUR", suspended: false },
    ]);
    const data = (await loadTransfert(ev({ params: { id: "g1" } }))) as { candidates: Array<{ userId: string; suspended: boolean }>; error: string | null; otherAdmins: number };
    expect(data.candidates.map((c) => c.userId)).toEqual(["marie1", "paul1"]);
    expect(data.candidates.find((c) => c.userId === "paul1")?.suspended).toBe(true);
    expect(data.otherAdmins).toBe(1);
    expect(data.error).toBeNull();
    expect((await errorOf(() => loadTransfert(ev({ params: { id: "g1" }, user: user("MODERATEUR") }))))?.status).toBe(403);
    expect((await errorOf(() => loadTransfert(ev({ params: { id: "g1" }, user: user("MEMBRE") }))))?.status).toBe(403);
    expect(((await loadTransfert(ev({ params: { id: "g1" }, query: "?choix=manquant" }))) as { error: string | null }).error).toContain("Choisissez");
  });

  it("la confirmation exige une cible valide et différente de soi, sinon retour au choix", async () => {
    for (const q of ["", "?userId=", "?userId=../x", "?userId=admin1"]) {
      expect(await redirectOf(() => loadConfirm(ev({ params: { id: "g1" }, query: q })))).toEqual({ status: 303, location: "/groupes/g1/parametres/transfert?choix=manquant" });
    }
    m.getMemberCard.mockResolvedValue(CARD);
    expect(await loadConfirm(ev({ params: { id: "g1" }, query: "?userId=marie1" }))).toMatchObject({ targetName: "Marie", targetUserId: "marie1" });
    m.getMemberCard.mockRejectedValue(new ApiError(404, { error: "NOT_FOUND", message: "x" }));
    expect((await redirectOf(() => loadConfirm(ev({ params: { id: "g1" }, query: "?userId=zzz" }))))?.location).toContain("choix=manquant");
  });

  it("l'action transfère puis revient aux paramètres avec le message de succès", async () => {
    m.transferAdministration.mockResolvedValue({ userId: "marie1", role: "ADMINISTRATEUR", previousRole: "MEMBRE", formerAdministratorRole: "MODERATEUR" });
    expect(await redirectOf(() => confirmActions.default!(ev({ params: { id: "g1" }, form: { userId: "marie1" } })))).toEqual({ status: 303, location: "/groupes/g1/parametres?transfert=ok" });
    expect(m.transferAdministration).toHaveBeenCalledWith(expect.anything(), "g1", "marie1");
  });

  it("refus relayés : cible non active (409), droits perdus (403), cible inconnue (404), corps invalide (400 sans appel)", async () => {
    m.transferAdministration.mockRejectedValue(new ApiError(409, { error: "NOT_ACTIVE", message: "Le rôle ne peut être changé que pour un membre actif du groupe." }));
    expect(failOf(await confirmActions.default!(ev({ params: { id: "g1" }, form: { userId: "marie1" } }))).status).toBe(409);
    m.transferAdministration.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "Seul un administrateur actif du groupe peut gérer les rôles." }));
    expect(failOf(await confirmActions.default!(ev({ params: { id: "g1" }, form: { userId: "marie1" } }))).status).toBe(403);
    m.transferAdministration.mockRejectedValue(new ApiError(404, { error: "NOT_FOUND", message: "Cette personne n'est pas membre de ce groupe." }));
    expect(failOf(await confirmActions.default!(ev({ params: { id: "g1" }, form: { userId: "marie1" } }))).status).toBe(404);
    m.transferAdministration.mockReset();
    expect(failOf(await confirmActions.default!(ev({ params: { id: "g1" }, form: { userId: "a b" } }))).status).toBe(400);
    expect(failOf(await confirmActions.default!(ev({ params: { id: "g1" }, form: {} }))).status).toBe(400);
    expect(m.transferAdministration).not.toHaveBeenCalled();
  });

  it("la page des paramètres signale le transfert réussi, y compris pour l'ancien administrateur devenu modérateur", async () => {
    const data = (await loadParametres(ev({ params: { id: "g1" }, query: "?transfert=ok", user: user("MODERATEUR") }))) as { transferred: boolean; isAdmin: boolean };
    expect(data).toMatchObject({ transferred: true, isAdmin: false });
    m.listGroups.mockResolvedValue([]);
    m.getAnnouncementSettings.mockResolvedValue({});
    m.getPollSettings.mockResolvedValue({});
    expect(((await loadParametres(ev({ params: { id: "g1" } }))) as { transferred: boolean }).transferred).toBe(false);
  });
});

describe("issues du dernier administrateur", () => {
  it("suppression de compte : LAST_ADMIN transmet les groupes bloquants à la page", async () => {
    m.requestDeletion.mockRejectedValue(
      new ApiError(409, { error: "LAST_ADMIN", message: "Vous êtes le seul administrateur de « Village du Lac »." }, [{ id: "g1", name: "Village du Lac" }]),
    );
    const r = failOf(await suppression.delete!(ev({ form: { confirmation: "SUPPRIMER" } })));
    expect(r.status).toBe(409);
    expect(r.data.groups).toEqual([{ id: "g1", name: "Village du Lac" }]);
  });

  it("une autre erreur n'expose aucun groupe", async () => {
    m.requestDeletion.mockRejectedValue(new ApiError(400, { error: "CONFIRMATION_MISMATCH", message: "Pour confirmer, retapez votre adresse e-mail ou le mot SUPPRIMER." }));
    expect(failOf(await suppression.delete!(ev({ form: { confirmation: "oups" } }))).data.groups).toEqual([]);
  });

  it("quitter : LAST_ADMIN est signalé pour afficher le lien vers le transfert", async () => {
    m.leaveGroup.mockRejectedValue(new ApiError(409, { error: "LAST_ADMIN", message: "Vous êtes le dernier administrateur de ce groupe." }));
    expect(failOf(await quitter.default!(ev({ params: { id: "g1" } }))).data.lastAdmin).toBe(true);
  });

  it("extractBlockingGroups ne garde que des identifiants bien formés et ignore le reste", () => {
    expect(extractBlockingGroups({ groups: [{ id: "g1", name: "A" }, { id: "../x", name: "B" }, { id: 3, name: "C" }, null, { id: "g2" }] })).toEqual([{ id: "g1", name: "A" }]);
    expect(extractBlockingGroups(null)).toEqual([]);
    expect(extractBlockingGroups({ groups: "x" })).toEqual([]);
    expect(extractBlockingGroups({})).toEqual([]);
  });
});

describe("journal de modération : libellé du changement de rôle", () => {
  it("promotion : « Marie a nommé Paul modérateur »", () => {
    expect(describeRoleEntry("Marie", "Paul", { userId: "u2", avant: "MEMBRE", apres: "MODERATEUR" })).toBe("Marie a nommé Paul modérateur.");
    expect(describeRoleEntry("Marie", "Paul", { avant: "MODERATEUR", apres: "ADMINISTRATEUR" })).toBe("Marie a nommé Paul administrateur.");
  });
  it("rétrogradation : avant et après en toutes lettres", () => {
    expect(describeRoleEntry("Marie", "Paul", { avant: "ADMINISTRATEUR", apres: "MEMBRE" })).toBe("Marie a changé le rôle de Paul : Administrateur → Membre.");
  });
  it("transfert", () => {
    expect(describeRoleEntry("Marie", "Paul", { avant: "MEMBRE", apres: "ADMINISTRATEUR", transfert: true, auteurApres: "MODERATEUR" })).toBe(
      "Marie a transféré l'administration à Paul et a pris le rôle Modérateur.",
    );
  });
  it("valeurs absentes ou inattendues : phrase de repli, jamais d'exception ni de JSON brut", () => {
    expect(describeRoleEntry("Marie", "Paul", {})).toBe("Le rôle de Paul a été modifié par Marie.");
    expect(describeRoleEntry("Marie", "Paul", { avant: 3, apres: "ROI" })).toBe("Le rôle de Paul a été modifié par Marie.");
    expect(describeRoleEntry("Marie", "Paul", { apres: "MODERATEUR" })).toBe("Marie a nommé Paul modérateur.");
  });
});
