import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ results: null as unknown, cast: [] as unknown[] }));
vi.mock("$lib/server/api", () => ({
  api: {
    getVoteFinalResults: async () => state.results,
    listTopPointsAccord: async () => ({ top: [], othersCount: 0 }),
    castVoteFinal: async (_e: unknown, _id: string, body: unknown) => void state.cast.push(body),
    maskVoteComment: async () => ({}),
  },
}));
vi.mock("$lib/server/requestCache", () => ({
  getSujetOnce: async () => ({ id: "s1", groupId: "g1", title: "T", status: "VOTE_FINAL", voteFinalDeadline: null, authorUserId: "x" }),
}));

import { minimizeResults, urlCarriesVote } from "../src/lib/voteFinalView";
import { actions, load } from "../src/routes/sujets/[sujetId]/vote-final/+page.server";

const open = { revealed: false, participantCount: 4, ownVote: "POUR", activeMemberCount: 5, warnLowParticipation: false, verdict: null, motif: null, motifLabel: null, tally: null, quorumRatio: null, participationRatio: null, prolonge: false, evolutionAvis: null, commentsByReponse: null };
const closed = { ...open, revealed: true, ownVote: "CONTRE", verdict: "VALIDE", tally: { pour: 3, contre: 1, abstention: 1 }, commentsByReponse: { POUR: { count: 1, comments: [{ id: "c1", text: "ok", masked: false }] }, CONTRE: { count: 1, comments: null }, ABSTENTION: null } };

const formOf = (body: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(body)) f.append(k, v);
  return f;
};
function ev(body: Record<string, string> = {}) {
  const headers: Record<string, string> = {};
  const event = {
    params: { sujetId: "s1" },
    url: new URL("http://x/sujets/s1/vote-final"),
    parent: async () => ({ user: { id: "u1", name: "U", memberships: [{ groupId: "g1", status: "ACTIF", role: "MEMBRE" }] } }),
    setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
    request: { formData: async () => formOf(body) },
  };
  return { headers, event: event as never };
}
type Fn = (e: never) => Promise<unknown>;

beforeEach(() => {
  state.cast = [];
});

describe("secret du vote final (web)", () => {
  it("avant la clôture : seul SON choix, aucun autre champ", () => {
    expect(minimizeResults(open as never, false)).toEqual({ revealed: false, participantCount: 4, ownVote: "POUR", warnLowParticipation: false });
  });
  it("après la clôture : ownVote disparaît, identifiants de commentaires pour l'administrateur seulement", () => {
    const admin = JSON.stringify(minimizeResults(closed as never, true));
    const member = JSON.stringify(minimizeResults(closed as never, false));
    expect(admin).not.toContain("ownVote");
    expect(member).not.toContain("ownVote");
    expect(admin).toContain('"id":"c1"');
    expect(member).not.toContain("c1");
  });
  it("le load sérialise la lecture minimisée et ne pose AUCUN en-tête lui-même (le hook le pose une seule fois)", async () => {
    state.results = open;
    const { event, headers } = ev();
    const data = (await (load as unknown as Fn)(event)) as { results: object };
    expect(headers["cache-control"]).toBeUndefined();
    expect(Object.keys(data.results).sort()).toEqual(["ownVote", "participantCount", "revealed", "warnLowParticipation"]);
  });
  it("le retour d'action ne répète pas la valeur et l'adresse n'en porte jamais", async () => {
    const { event } = ev({ valeur: "CONTRE", commentaire: "MARQUE-SECRET-xyz" });
    const out = await (actions.voter as unknown as Fn)(event);
    expect(out).toEqual({ voted: true });
    expect(JSON.stringify(out)).not.toMatch(/CONTRE|POUR|ABSTENTION|MARQUE/);
    expect(urlCarriesVote(new URL("http://x/a?valeur=POUR"))).toBe(true);
    expect(urlCarriesVote(new URL("http://x/sujets/s1/vote-final?nouvel-essai"))).toBe(false);
  });
  it("sans choix : erreur claire sur le groupe, aucun vote envoyé", async () => {
    const { event } = ev({ commentaire: "garde" });
    const out = (await (actions.voter as unknown as Fn)(event)) as { status: number; data: Record<string, unknown> };
    expect(out.status).toBe(400);
    expect(out.data.error).toBe("Choisissez Pour, Contre ou Abstention.");
    expect(out.data.field).toBe("valeur");
    expect(out.data.commentaire).toBe("garde");
    expect(state.cast).toHaveLength(0);
  });
});

describe("Cache-Control du vote final : posé une seule fois, par le hook handle", () => {
  it("reconnaît la page, son __data.json et rien d'autre", async () => {
    const { isNoStorePath } = await import("../src/lib/server/noStorePaths");
    expect(isNoStorePath("/sujets/s1/vote-final")).toBe(true);
    expect(isNoStorePath("/sujets/s1/vote-final/")).toBe(true);
    expect(isNoStorePath("/sujets/s1/vote-final/__data.json")).toBe(true);
    expect(isNoStorePath("/sujets/s1")).toBe(false);
    expect(isNoStorePath("/sujets/s1/compte-rendu")).toBe(false);
  });
  it("handle pose private, no-store sur la réponse finale du vote et pas ailleurs", async () => {
    const { handle } = await import("../src/hooks.server");
    const run = async (p: string) => {
      const url = new URL("https://app.example.org" + p);
      const event = { request: new Request(url, { method: "GET" }), url, locals: {} };
      return handle({ event: event as never, resolve: (async () => new Response("ok")) as never });
    };
    const vote = await run("/sujets/s1/vote-final/__data.json");
    expect(vote.headers.get("cache-control")).toBe("private, no-store");
    expect(vote.headers.get("vary")).toContain("Cookie");
    expect((await run("/sujets/s1")).headers.get("cache-control")).toBeNull();
  });
  it("aucun +page.server.ts n'appelle setHeaders à la fois dans le load et dans une action pour le même en-tête", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = path.resolve(__dirname, "../src/routes");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (e.name === "+page.server.ts") files.push(f);
      }
    };
    walk(root);
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      const calls = (src.match(/\.setHeaders\(/g) ?? []).length;
      const inActions = src.includes("export const actions") && src.slice(src.indexOf("export const actions")).includes(".setHeaders(");
      const inLoad = src.slice(0, src.includes("export const actions") ? src.indexOf("export const actions") : src.length).includes(".setHeaders(");
      expect(calls > 0 && inActions && inLoad, f).toBe(false);
    }
  });
});
