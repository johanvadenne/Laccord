// Régression B1 (évaluation de la tranche 20) : la soumission HTML du vote final (sans JavaScript) répondait 500 parce que `setHeaders` posait
// deux fois `cache-control` (load rejoué après l'action). Ce test rejoue de VRAIES soumissions de formulaire sur un vrai serveur SvelteKit
// (Vite) devant une fausse API, en lisant l'attribut `action` du formulaire réellement rendu, comme un navigateur sans JavaScript.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";

const WEB_ROOT = path.resolve(fileURLToPath(import.meta.url), "../../..");
const SECRET = "MARQUE-SECRET-HTML-xyz";

interface RawResponse {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function request(port: number, method: "GET" | "POST", pathWithQuery: string, fields?: Record<string, string>, extra: Record<string, string> = {}): Promise<RawResponse> {
  const body = fields ? new URLSearchParams(fields).toString() : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: pathWithQuery,
        method,
        headers: body
          ? { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body), accept: "text/html", ...extra }
          : { accept: "text/html", ...extra },
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve({ statusCode: res.statusCode ?? 0, headers: res.headers, body: data }));
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

const decode = (v: string) => v.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
function formActionContaining(html: string, marker: string): string {
  const forms = html.match(/<form[^>]*>[\s\S]*?<\/form>/g) ?? [];
  const block = forms.find((f) => f.includes(marker));
  if (!block) throw new Error(`Formulaire contenant « ${marker} » introuvable`);
  const m = block.match(/action="([^"]*)"/);
  if (!m) throw new Error("Aucun attribut action");
  return decode(m[1]);
}

const state = { revealed: false, castBodies: [] as string[], maskBodies: [] as string[] };

function startMockApi(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const json = (status: number, payload: unknown) => {
          res.writeHead(status, { "content-type": "application/json" });
          res.end(JSON.stringify(payload));
        };
        const url = req.url ?? "";
        if (req.method === "GET" && url === "/me") {
          return json(200, {
            id: "u1", name: "Camille", email: "c@example.test", preferences: null, suppression: null,
            memberships: [{ groupId: "g1", groupName: "Groupe", status: "ACTIF", role: "ADMINISTRATEUR" }],
          });
        }
        if (req.method === "GET" && url === "/notifications/unread-count") return json(200, { unreadCount: 0 });
        if (req.method === "GET" && url === "/accueil") return json(500, { error: "X", message: "x" });
        if (req.method === "GET" && url === "/sujets/s1") {
          return json(200, { id: "s1", title: "Sujet de test", status: "VOTE_FINAL", groupId: "g1", projectId: "p1", projectClosedAt: null, voteFinalDeadline: null });
        }
        if (req.method === "GET" && url === "/projects/p1") return json(200, { id: "p1", name: "Projet", groupId: "g1" });
        if (req.method === "GET" && url === "/sujets/s1/points-accord") return json(200, { top: [], total: 0 });
        if (req.method === "GET" && url === "/sujets/s1/vote-final/results") {
          if (!state.revealed) return json(200, { revealed: false, participantCount: 2, ownVote: null, warnLowParticipation: false });
          return json(200, {
            revealed: true, participantCount: 3, activeMemberCount: 4, verdict: "VALIDE", motif: null, motifLabel: null, prolonge: false,
            tally: { pour: 2, contre: 1, abstention: 0 }, participationRatio: 0.75, quorumRatio: 0.5, evolutionAvis: null,
            commentsByReponse: { POUR: { count: 1, comments: [{ id: "v1", text: "Un commentaire", masked: false }] }, CONTRE: null, ABSTENTION: null },
          });
        }
        if (req.method === "POST" && url === "/sujets/s1/vote-final") {
          state.castBodies.push(raw);
          return json(200, { participantCount: 3 });
        }
        if (req.method === "POST" && url === "/votes-finaux/v1/masquer") {
          state.maskBodies.push(raw);
          return json(200, { id: "v1" });
        }
        return json(404, { error: "NOT_FOUND", message: "Route de test non gérée." });
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: (server.address() as AddressInfo).port }));
  });
}

describe("vote final : soumission HTML complète, sans JavaScript", () => {
  let mockApi: { server: http.Server; port: number };
  let vite: ViteDevServer;
  let port: number;
  // Cache d'optimisation de Vite PROPRE à ce fichier : deux serveurs Vite lancés en parallèle (autre test d'intégration) ne se marchent plus dessus.
  const cacheDir = mkdtempSync(path.join(os.tmpdir(), "laccord-vite-vf-"));

  beforeAll(async () => {
    mockApi = await startMockApi();
    process.env.API_BASE_URL = `http://127.0.0.1:${mockApi.port}`;
    vite = await createServer({ root: WEB_ROOT, cacheDir, logLevel: "error", server: { port: 0, strictPort: false, host: "127.0.0.1" } });
    await vite.listen();
    port = (vite.httpServer!.address() as AddressInfo).port;
  }, 60000);

  afterAll(async () => {
    await vite?.close();
    rmSync(cacheDir, { recursive: true, force: true });
    await new Promise<void>((resolve) => mockApi.server.close(() => resolve()));
  });

  const noStore = (r: RawResponse) => {
    expect(r.headers["cache-control"]).toBe("private, no-store");
    expect(String(r.headers.vary ?? "")).toContain("Cookie");
  };

  it("vote valide : jamais 500, secret intact (ni adresse, ni en-têtes, ni page)", async () => {
    state.revealed = false;
    state.castBodies.length = 0;
    const page = await request(port, "GET", "/sujets/s1/vote-final");
    expect(page.statusCode).toBe(200);
    noStore(page);
    const action = formActionContaining(page.body, "Voter");
    expect(action).toContain("?/voter");
    const res = await request(port, "POST", `/sujets/s1/vote-final${action.replace(/^[^?]*/, "")}`, { valeur: "ABSTENTION", commentaire: SECRET });
    expect(res.statusCode).toBeLessThan(400);
    noStore(res);
    expect(state.castBodies).toHaveLength(1);
    expect(String(res.headers.location ?? "")).not.toMatch(/ABSTENTION|MARQUE/);
    expect(JSON.stringify(res.headers)).not.toMatch(/ABSTENTION|MARQUE/);
    expect(res.body).not.toContain(SECRET);
  }, 60000);

  it("vote invalide (aucun choix) : alerte « Choisissez Pour, Contre ou Abstention. » en 400, jamais 500", async () => {
    state.castBodies.length = 0;
    const res = await request(port, "POST", "/sujets/s1/vote-final?/voter", { commentaire: "x" });
    expect(res.statusCode).toBe(400);
    noStore(res);
    expect(res.body).toContain("Choisissez Pour, Contre ou Abstention.");
    expect(res.body).toContain('role="alert"');
    expect(state.castBodies).toHaveLength(0);
  }, 60000);

  it("le retour d'action (x-sveltekit-action) et __data.json portent aussi no-store", async () => {
    const act = await request(port, "POST", "/sujets/s1/vote-final?/voter", { valeur: "POUR" }, { "x-sveltekit-action": "true", accept: "application/json" });
    expect(act.statusCode).toBe(200);
    noStore(act);
    const data = await request(port, "GET", "/sujets/s1/vote-final/__data.json", undefined, { accept: "application/json" });
    expect(data.statusCode).toBe(200);
    noStore(data);
  }, 60000);

  it("résultat révélé : masquage valide puis motif vide (erreur affichée), jamais 500", async () => {
    state.revealed = true;
    state.maskBodies.length = 0;
    const page = await request(port, "GET", "/sujets/s1/vote-final");
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Masquer ce commentaire");
    const ok = await request(port, "POST", "/sujets/s1/vote-final?/masquerCommentaire", { voteId: "v1", motif: "Insulte" });
    expect(ok.statusCode).toBeLessThan(400);
    noStore(ok);
    expect(state.maskBodies).toHaveLength(1);
    const bad = await request(port, "POST", "/sujets/s1/vote-final?/masquerCommentaire", { voteId: "v1", motif: "  " });
    expect(bad.statusCode).toBe(400);
    noStore(bad);
    expect(bad.body).toContain("Indiquez le motif du masquage.");
    expect(state.maskBodies).toHaveLength(1);
    state.revealed = false;
  }, 60000);
});
