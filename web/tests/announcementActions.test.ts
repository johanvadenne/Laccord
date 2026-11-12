import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 9 : actions web des annonces. La confirmation d'une annonce urgente (R-1021) est imposee COTE WEB (aucun appel
 * a l'API tant qu'elle n'est pas donnee) et COTE API (`confirmeUrgent` obligatoire) ; les identifiants sont valides avant
 * tout appel.
 */
const calls: Array<{ name: string; args: unknown[] }> = [];
let createResult: unknown = { id: "ann-1" };
let createError: Error | null = null;
vi.mock("$lib/server/api", () => ({
  api: {
    createAnnouncement: async (_event: unknown, groupId: string, body: unknown) => {
      calls.push({ name: "createAnnouncement", args: [groupId, body] });
      if (createError) throw createError;
      return createResult;
    },
    getAnnouncement: async () => ({ statut: "EN_COURS", niveau: "INFORMATION" }),
    updateAnnouncement: async (_event: unknown, id: string, body: unknown) => {
      calls.push({ name: "updateAnnouncement", args: [id, body] });
      return {};
    },
    recordAnnouncementView: async (_event: unknown, id: string) => {
      calls.push({ name: "recordAnnouncementView", args: [id] });
      return { recorded: true };
    },
    confirmAnnouncementRead: async (_event: unknown, id: string) => {
      calls.push({ name: "confirmAnnouncementRead", args: [id] });
      return { confirmed: true, alreadyConfirmed: false };
    },
    pinAnnouncement: async (_event: unknown, id: string, pinned: boolean) => {
      calls.push({ name: "pinAnnouncement", args: [id, pinned] });
      return {};
    },
    retireAnnouncement: async (_event: unknown, id: string) => {
      calls.push({ name: "retireAnnouncement", args: [id] });
      return {};
    },
    updateAnnouncementSettings: async (_event: unknown, groupId: string, body: unknown) => {
      calls.push({ name: "updateAnnouncementSettings", args: [groupId, body] });
      return {};
    },
  },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { actions as createActions } from "../src/routes/groupes/[id]/annonces/nouvelle/+page.server";
import { actions as editActions } from "../src/routes/groupes/[id]/annonces/[announcementId]/modifier/+page.server";
import { actions as detailActions } from "../src/routes/groupes/[id]/annonces/[announcementId]/+page.server";
import { actions as settingsActions } from "../src/routes/groupes/[id]/parametres/+page.server";
import { POST as viewPost } from "../src/routes/groupes/[id]/annonces/[announcementId]/vue/+server";

function eventWith(fields: Record<string, string>, params: Record<string, string> = { id: "g1" }) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return { request: new Request("http://localhost/x", { method: "POST", body }), params, cookies: {}, locals: {} } as never;
}

const valid = { titre: "Coupure d'eau", texte: "Jeudi.", niveau: "INFORMATION", projectId: "", publish: "now", endMode: "date", endsAtLocal: "2026-11-01T10:00" };

type ActionResult = { status?: number; data?: Record<string, unknown> } & Record<string, unknown>;

beforeEach(() => {
  calls.length = 0;
  createResult = { id: "ann-1" };
  createError = null;
});

describe("publier une annonce", () => {
  it("information : appelle l'API puis redirige vers l'annonce", async () => {
    await expect(createActions.publier!(eventWith(valid))).rejects.toMatchObject({ status: 303, location: "/groupes/g1?onglet=annonces&publie=annonce&nouvelle=ann-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args[1]).toMatchObject({ titre: "Coupure d'eau", niveau: "INFORMATION", projectId: null });
  });

  it("URGENT sans confirmation : etape de confirmation, AUCUN appel a l'API", async () => {
    const result = (await createActions.publier!(eventWith({ ...valid, niveau: "URGENT" }))) as ActionResult;
    expect(result).toMatchObject({ confirmUrgent: true, values: { niveau: "URGENT", titre: "Coupure d'eau" } });
    expect(calls).toEqual([]);
  });

  it("URGENT avec confirmation : envoye avec confirmeUrgent=true", async () => {
    await expect(createActions.publier!(eventWith({ ...valid, niveau: "URGENT", confirmeUrgent: "1" }))).rejects.toMatchObject({ status: 303 });
    expect(calls[0]!.args[1]).toMatchObject({ niveau: "URGENT", confirmeUrgent: true });
  });

  it("« revenir » rend les valeurs saisies sans rien envoyer", async () => {
    const result = (await createActions.revenir!(eventWith({ ...valid, niveau: "URGENT", confirmeUrgent: "1" }))) as ActionResult;
    expect(result).toMatchObject({ values: { niveau: "URGENT", titre: "Coupure d'eau" } });
    expect(result).not.toHaveProperty("confirmUrgent");
    expect(calls).toEqual([]);
  });

  it("erreurs de saisie : 400 avec les valeurs conservees, sans appel", async () => {
    const empty = (await createActions.publier!(eventWith({ ...valid, titre: "  " }))) as ActionResult;
    expect(empty.status).toBe(400);
    expect(empty.data).toMatchObject({ error: "Le titre est obligatoire.", values: { texte: "Jeudi." } });
    const badDate = (await createActions.publier!(eventWith({ ...valid, endsAtLocal: "jamais" }))) as ActionResult;
    expect(badDate.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("rattachement hostile refuse avant tout appel", async () => {
    for (const bad of ["../x", "a/b", "a?b", "x".repeat(65)]) {
      const result = (await createActions.publier!(eventWith({ ...valid, projectId: bad }))) as ActionResult;
      expect(result.status, bad).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it("erreurs de l'API : 403 conserve, autres en 400, avec le message de l'API", async () => {
    createError = new ApiError(403, { error: "PROJECT_CLOSED", message: "Ce projet est clos." });
    const closed = (await createActions.publier!(eventWith({ ...valid, projectId: "p1" }))) as ActionResult;
    expect(closed.status).toBe(403);
    expect(closed.data).toMatchObject({ error: "Ce projet est clos." });
    createError = new ApiError(400, { error: "INVALID_INPUT", message: "La date de fin doit être postérieure à la publication." });
    const invalid = (await createActions.publier!(eventWith(valid))) as ActionResult;
    expect(invalid.status).toBe(400);
  });

  it("une erreur inattendue (non API) n'est pas avalee", async () => {
    createError = new Error("boom");
    await expect(createActions.publier!(eventWith(valid))).rejects.toThrow("boom");
  });
});

describe("modifier une annonce", () => {
  it("identifiant hostile refuse ; niveau eleve a URGENT sans confirmation = etape de confirmation", async () => {
    const bad = (await editActions.enregistrer!(eventWith(valid, { id: "g1", announcementId: "../x" }))) as ActionResult;
    expect(bad.status).toBe(400);
    const step = (await editActions.enregistrer!(eventWith({ ...valid, niveau: "URGENT" }, { id: "g1", announcementId: "a1" }))) as ActionResult;
    expect(step).toMatchObject({ confirmUrgent: true });
    expect(calls).toEqual([]);
    await expect(
      editActions.enregistrer!(eventWith({ ...valid, niveau: "URGENT", confirmeUrgent: "1" }, { id: "g1", announcementId: "a1" })),
    ).rejects.toMatchObject({ status: 303, location: "/groupes/g1/annonces/a1" });
    expect(calls[0]).toMatchObject({ name: "updateAnnouncement", args: ["a1", expect.objectContaining({ confirmeUrgent: true })] });
  });
});

describe("actions de la page d'une annonce", () => {
  const params = { id: "g1", announcementId: "a1" };

  it("« J'ai lu » : message pour la region de statut, portee « lecture »", async () => {
    const result = (await detailActions.confirmerLecture!(eventWith({}, params))) as ActionResult;
    expect(result).toMatchObject({ scope: "lecture", message: "Merci, votre lecture est confirmée." });
  });

  it("epingler / desepingler / retirer appellent l'API ; retirer redirige", async () => {
    await detailActions.epingler!(eventWith({}, params));
    await detailActions.desepingler!(eventWith({}, params));
    await expect(detailActions.retirer!(eventWith({}, params))).rejects.toMatchObject({ status: 303, location: "/groupes/g1/annonces?retiree=1" });
    expect(calls.map((c) => c.name)).toEqual(["pinAnnouncement", "pinAnnouncement", "retireAnnouncement"]);
    expect(calls[0]!.args).toEqual(["a1", true]);
    expect(calls[1]!.args).toEqual(["a1", false]);
  });
});

describe("identifiants de chemin hostiles : refuses au debut de CHAQUE action, sans appel a l'API (SEC-m4/m5)", () => {
  const hostile = ["../x", "a/b", "a?b#c", "a%2F..", "x".repeat(65), "a b"];

  it("page d'une annonce : confirmerLecture, epingler, desepingler, retirer", async () => {
    for (const bad of hostile) {
      for (const [name, action] of Object.entries(detailActions)) {
        for (const params of [
          { id: "g1", announcementId: bad },
          { id: bad, announcementId: "a1" },
        ]) {
          const result = (await action(eventWith({}, params))) as ActionResult;
          expect(result.status, `${name} ${JSON.stringify(params)}`).toBe(400);
        }
      }
    }
    expect(calls).toEqual([]);
  });

  it("creation : l'identifiant de groupe est valide avant tout appel", async () => {
    for (const bad of hostile) {
      const result = (await createActions.publier!(eventWith(valid, { id: bad }))) as ActionResult;
      expect(result.status, bad).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it("modification : groupe et annonce valides avant tout appel", async () => {
    for (const bad of hostile) {
      for (const params of [
        { id: bad, announcementId: "a1" },
        { id: "g1", announcementId: bad },
      ]) {
        const result = (await editActions.enregistrer!(eventWith(valid, params))) as ActionResult;
        expect(result.status, JSON.stringify(params)).toBe(400);
      }
    }
    expect(calls).toEqual([]);
  });

  it("parametres des annonces : identifiant de groupe valide", async () => {
    for (const bad of hostile) {
      const result = (await settingsActions.updateAnnonces!(eventWith({ dureeParDefautJours: "7" }, { id: bad }))) as ActionResult;
      expect(result.status, bad).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it("les redirections encodent les identifiants", async () => {
    await expect(detailActions.retirer!(eventWith({}, { id: "g-1_x", announcementId: "a1" }))).rejects.toMatchObject({
      location: "/groupes/g-1_x/annonces?retiree=1",
    });
    await expect(createActions.publier!(eventWith(valid, { id: "g1" }))).rejects.toMatchObject({
      location: `/groupes/g1?onglet=annonces&publie=annonce&nouvelle=${encodeURIComponent("ann-1")}`,
    });
  });
});

describe("vue d'une annonce (POST cote navigateur)", () => {
  it("identifiant hostile : 400 sans appel ; identifiant valide : transmis", async () => {
    const bad = await viewPost({ params: { id: "g1", announcementId: "../x#" }, request: new Request("http://localhost/x", { method: "POST" }), cookies: {} } as never);
    expect(bad.status).toBe(400);
    expect(calls).toEqual([]);
    const ok = await viewPost({ params: { id: "g1", announcementId: "a1" }, request: new Request("http://localhost/x", { method: "POST" }), cookies: {} } as never);
    expect(ok.status).toBe(200);
    expect(calls[0]).toMatchObject({ name: "recordAnnouncementView", args: ["a1"] });
  });
});

describe("parametres des annonces", () => {
  it("duree invalide refusee sans appel ; valeurs cochees transmises", async () => {
    const bad = (await settingsActions.updateAnnonces!(eventWith({ dureeParDefautJours: "0" }))) as ActionResult;
    expect(bad.status).toBe(400);
    expect(calls).toEqual([]);
    const ok = (await settingsActions.updateAnnonces!(
      eventWith({ dureeParDefautJours: "7", moderateursPeuventPublierUrgent: "on", lectureImportant: "on" }),
    )) as ActionResult;
    expect(ok).toMatchObject({ annoncesUpdated: true });
    expect(calls[0]!.args[1]).toEqual({
      moderateursPeuventPublierUrgent: true,
      confirmationLectureParDefaut: { INFORMATION: false, IMPORTANT: true, URGENT: false },
      dureeParDefautJours: 7,
    });
  });
});
