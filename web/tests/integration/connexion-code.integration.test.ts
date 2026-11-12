// Régression pour le bug critique de l'itération 1 (feedback-001.md, section 2) :
// sur /connexion/code, tout échec d'action (?/verify, ?/resend) faisait perdre le
// contexte "email" parce que load() redirige vers /connexion dès que ce paramètre
// d'URL est absent, et les <form action="?/verify"> ne le reportaient pas. SvelteKit
// ré-exécute load() pour construire la réponse d'une action en échec (fail()) ; sa
// redirection écrasait alors silencieusement le message d'erreur.
//
// Les 63 tests Vitest "métier" existants ne pouvaient pas détecter ce bug : ils
// testent la logique pure (hachage, rate limiting...), jamais le cycle SvelteKit
// réel "POST d'une action nommée -> fail() -> re-exécution de load() -> rendu".
//
// Important : ce test NE DOIT PAS construire lui-même l'URL d'action "correcte".
// Il doit, comme un vrai navigateur sans JavaScript (aucun `use:enhance` n'est
// utilisé dans ce projet) ou comme le `curl` utilisé par l'évaluateur, récupérer
// le HTML réellement rendu par le serveur, extraire l'attribut `action` du
// formulaire tel qu'il est effectivement généré, et soumettre à CETTE url. Ainsi,
// si une régression réintroduit un jour `action="?/verify"` sans le paramètre
// `email`, ce test échoue à nouveau (vérifié manuellement pendant le développement
// de ce correctif : en revenant temporairement à l'ancien balisage, ces deux tests
// échouent avec le message d'erreur absent du corps de la réponse).
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";

const WEB_ROOT = path.resolve(fileURLToPath(import.meta.url), "../../..");

interface RawResponse {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function request(
  port: number,
  method: "GET" | "POST",
  pathWithQuery: string,
  fields?: Record<string, string>,
  cookie?: string,
): Promise<RawResponse> {
  const body = fields ? new URLSearchParams(fields).toString() : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: pathWithQuery,
        method,
        headers: fields
          ? {
              "content-type": "application/x-www-form-urlencoded",
              "content-length": Buffer.byteLength(body),
              // Mime un navigateur qui soumet le formulaire sans JavaScript :
              // c'est exactement ce chemin qui était cassé.
              accept: "text/html",
              ...(cookie ? { cookie } : {}),
            }
          : { accept: "text/html", ...(cookie ? { cookie } : {}) },
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () =>
          resolve({ statusCode: res.statusCode ?? 0, headers: res.headers, body: data }),
        );
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/**
 * Extrait l'attribut `action` du <form>...</form> réellement rendu qui contient
 * le texte donné (ex. le libellé du bouton), exactement ce qu'un navigateur
 * utiliserait pour soumettre ce formulaire.
 */
function extractFormAction(html: string, markerText: string): string {
  const forms = html.match(/<form[^>]*>[\s\S]*?<\/form>/g) ?? [];
  const match = forms.find((block) => block.includes(markerText));
  if (!match) {
    throw new Error(`Formulaire contenant "${markerText}" introuvable dans la page rendue.`);
  }
  const actionMatch = match.match(/action="([^"]*)"/);
  if (!actionMatch) {
    throw new Error(`Aucun attribut action sur le formulaire "${markerText}".`);
  }
  return decodeHtmlEntities(actionMatch[1]);
}

/** Un faux serveur API minimal, juste assez pour exercer le routage SvelteKit réel. */
let firstCodeSent = false;

function startMockApi(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const json = (status: number, payload: unknown) => {
          const out = JSON.stringify(payload);
          res.writeHead(status, { "content-type": "application/json" });
          res.end(out);
        };

        if (req.method === "GET" && req.url === "/me") {
          // Jamais de session dans ce test : toujours déconnecté.
          json(401, { error: "UNAUTHENTICATED", message: "Connexion requise." });
          return;
        }

        if (req.method === "POST" && req.url === "/auth/verify-code") {
          const { code } = JSON.parse(raw || "{}") as { code?: string };
          if (code === "000000") {
            json(400, {
              error: "INVALID_CODE",
              message: "Code incorrect, il vous reste 4 essais.",
            });
            return;
          }
          json(200, { isNewUser: false, invitationToken: null });
          return;
        }

        if (req.method === "POST" && req.url === "/auth/request-code" && !firstCodeSent) {
          // Première demande (page de connexion) : acceptée. Les suivantes (renvoi) sont limitées.
          firstCodeSent = true;
          json(200, { ok: true });
          return;
        }

        if (req.method === "POST" && req.url === "/auth/request-code") {
          // Simule un renvoi trop rapide (< 60s) : rejeté avec le message R-dédié.
          json(429, {
            error: "RATE_LIMITED_RESEND",
            message: "Veuillez attendre avant de demander un nouvel e-mail.",
          });
          return;
        }

        json(404, { error: "NOT_FOUND", message: "Route de test non gérée." });
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as AddressInfo).port;
      resolve({ server, port });
    });
  });
}

describe("POST /connexion/code (actions ?/verify et ?/resend) après échec", () => {
  let mockApi: { server: http.Server; port: number };
  let vite: ViteDevServer;
  let webPort: number;
  const testEmail = "regression-test@example.com";
  let loginCookie = "";

  /** Parcours réel sans JavaScript : POST de la page de connexion, puis la page du code avec le cookie reçu (l'adresse n'est plus dans l'URL). */
  async function openCodePage() {
    firstCodeSent = false;
    const login = await request(webPort, "POST", "/connexion", { email: testEmail, invite: "" });
    expect(login.statusCode).toBe(303);
    expect(login.headers.location).toBe("/connexion/code");
    expect(login.headers.location).not.toContain(testEmail);
    const set = (login.headers["set-cookie"] ?? []).find((c) => c.startsWith("laccord_login_email="));
    expect(set).toBeTruthy();
    loginCookie = set!.split(";")[0];
    return request(webPort, "GET", "/connexion/code", undefined, loginCookie);
  }

  beforeAll(async () => {
    mockApi = await startMockApi();
    // $env/dynamic/private lit process.env au moment de la requête ; Vite ne
    // réécrase jamais une variable déjà présente dans process.env avec le
    // contenu d'un fichier .env, donc ceci prime bien sur web/.env.
    process.env.API_BASE_URL = `http://127.0.0.1:${mockApi.port}`;

    vite = await createServer({
      root: WEB_ROOT,
      logLevel: "error",
      server: { port: 0, strictPort: false, host: "127.0.0.1" },
    });
    await vite.listen();
    webPort = (vite.httpServer!.address() as AddressInfo).port;
  }, 30000);

  afterAll(async () => {
    await vite?.close();
    await new Promise<void>((resolve) => mockApi.server.close(() => resolve()));
  });

  it(
    "affiche le message d'erreur et conserve l'e-mail quand le code est erroné (pas de redirection vierge vers /connexion)",
    async () => {
      const getRes = await openCodePage();
      expect(getRes.statusCode).toBe(200);
      const verifyAction = extractFormAction(getRes.body, "Me connecter");

      const res = await request(webPort, "POST", `/connexion/code${verifyAction}`, { code: "000000" }, loginCookie);

      // Le bug de l'itération 1 se manifestait par une redirection 303 vers
      // /connexion (page vierge) au lieu d'un rendu de la page avec l'erreur.
      expect(res.statusCode).not.toBe(303);
      expect(res.headers.location).not.toBe("/connexion");

      expect(res.body).toContain("Code incorrect, il vous reste 4 essais.");
      // Le contexte e-mail doit rester visible sur la page, pas seulement dans le
      // message d'erreur.
      expect(res.body).toContain(testEmail);
    },
    20000,
  );

  it(
    "affiche le message de renvoi trop rapide sans perdre le contexte e-mail (?/resend)",
    async () => {
      const getRes = await openCodePage();
      expect(getRes.statusCode).toBe(200);
      const resendAction = extractFormAction(getRes.body, "Renvoyer le code");

      const res = await request(webPort, "POST", `/connexion/code${resendAction}`, {}, loginCookie);

      expect(res.statusCode).not.toBe(303);
      expect(res.headers.location).not.toBe("/connexion");

      expect(res.body).toContain("Veuillez attendre avant de demander un nouvel e-mail.");
      expect(res.body).toContain(testEmail);
    },
    20000,
  );
});
