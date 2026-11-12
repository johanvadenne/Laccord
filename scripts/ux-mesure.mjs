#!/usr/bin/env node
// Mesure UX dans un VRAI navigateur (Chrome sans interface, profil temporaire, processus propre fermé à la fin par son seul PID).
//
//   node scripts/ux-mesure.mjs --web http://localhost:3240 --api http://localhost:3241 --api-log chemin/api.log \
//        --as marie.durand.s18@example.test --routes /a-faire,/groupes --widths 375,1280 [--out mesure.json] [--shots dossier] \
//        [--theme dark|light] [--nojs] [--fontsize 200] [--sessions sessions.json] [--tag prefixe-des-captures] [--chrome "C:/Program Files/Google/Chrome/Application/chrome.exe"]
//        [--click "a[data-dialog]"] [--click-text "Inviter"] [--then "Un groupe"] [--scope "dialog[open]"] [--trap 12] [--esc]
// Tranche 19 (boîtes de dialogue) : --click ouvre une boîte avant la mesure (clic sur le sélecteur, puis attente de dialog[open]) ;
// --click-text restreint le clic aux éléments dont le texte est exactement celui-ci ; --scope mesure la zone indiquée au lieu de <main>
// (mots, actions, champs visibles, cibles) ; --trap N appuie N fois sur Tab (puis N fois sur Maj+Tab) avec de VRAIES touches et vérifie que le
// --then clique ensuite, DANS la boîte ouverte, le lien ou bouton dont le texte est exactement celui-ci (ex. la ligne « Un groupe ») ; focus reste dans dialog[open] ; --esc appuie sur Échap puis vérifie que la boîte est fermée et que le focus est revenu sur le déclencheur.
//
// Mesures par route et par largeur, dans la zone <main> (mêmes définitions que gan-harness/ux/audit.md §9) :
//   - mots d'interface : mots rendus visibles hors contenu produit par les membres. CONVENTION : le contenu des membres (titres, noms,
//     textes de raisons) est marqué par l'attribut `data-ugc` (ou la classe `ugc`) ; tout le reste est de l'interface. Une page dont le
//     contenu de membre n'est pas encore marqué voit ses mots d'interface surestimés (mots d'interface = mots totaux) ;
//   - mots totaux : tous les mots visibles (le texte réservé aux lecteurs d'écran est compté à part : « srMots ») ;
//   - actions visibles : boutons, liens, champs, onglets et résumés visibles sans interaction (un <details> replié ne compte que son résumé) ;
//   - hauteur de page, cibles < 44 px (les liens en ligne dans un texte sont exemptés, WCAG 2.5.8), défilement horizontal, nombre de h1,
//     hauteur de la barre haute et de l'en-tête de page (barre + fil d'Ariane).
// Connexion : le script demande un code à l'API et le lit dans le JOURNAL de votre API (MAIL_DRIVER=console), puis pose le cookie de session
// dans CE navigateur. Il ne touche qu'à des adresses locales et ne lit jamais api/.env. Non exécuté par scripts/ci.sh.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const LOCAL = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function assertLocal(label, value) {
  const host = new URL(value).hostname.toLowerCase();
  if (!LOCAL.has(host)) throw new Error(`Refusé : ${label} n'est pas local (${host}).`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Script exécuté DANS la page : renvoie les mesures de <main> et de la barre haute. */
export const MEASURE_SCRIPT = `(() => {
  const main = window.__measureRoot ? document.querySelector(window.__measureRoot) : document.querySelector('main');
  const visible = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || n.hidden) return false;
      if (n.tagName === 'DETAILS' && !n.open && n !== el) {
        const sum = n.querySelector(':scope > summary');
        if (!(sum && (sum === el || sum.contains(el)))) return false;
      }
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const srOnly = (el) => { const r = el.getBoundingClientRect(); return r.width <= 1.5 || r.height <= 1.5; };
  const result = { mots: 0, motsInterface: 0, motsContenuMembre: 0, srMots: 0 };
  if (main) {
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
      const words = (node.textContent || '').split(/\\s+/).filter((w) => /[\\p{L}\\p{N}]/u.test(w)).length;
      if (!words) continue;
      if (!visible(el)) continue;
      if (srOnly(el)) { result.srMots += words; continue; }
      result.mots += words;
      if (el.closest('[data-ugc], .ugc')) result.motsContenuMembre += words; else result.motsInterface += words;
    }
  }
  const interactive = (root) => Array.from(root.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=tab]")).filter((el) => visible(el) && !srOnly(el));
  const describe = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
  const small = (list) => list.filter((el) => {
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') return false;
    let box = el.getBoundingClientRect();
    if ((el.type === 'checkbox' || el.type === 'radio') && el.closest('label')) box = el.closest('label').getBoundingClientRect();
    return box.width < 43.5 || box.height < 43.5;
  }).map((el) => { const r = el.getBoundingClientRect(); return describe(el) + ' (' + Math.round(r.width) + 'x' + Math.round(r.height) + ')'; });
  const acts = main ? interactive(main) : [];
  result.hauteurZone = main ? Math.round(main.getBoundingClientRect().height) : 0;
  result.actions = acts.length;
  result.boutons = acts.filter((e) => e.tagName === 'BUTTON' || e.tagName === 'SUMMARY' || e.getAttribute('role') === 'tab' || e.type === 'submit').length;
  result.liens = acts.filter((e) => e.tagName === 'A').length;
  result.champs = acts.filter((e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) && e.type !== 'submit').length;
  result.champsListe = acts.filter((e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) && e.type !== 'submit').map((e) => e.tagName.toLowerCase() + (e.type ? '[' + e.type + ']' : '') + ':' + (e.getAttribute('name') || e.id || ''));
  result.ciblesPetites = small(acts);
  // Noms accessibles DUPLIQUÉS parmi les boutons et liens de la zone (tranche 20 : aucune paire sans contexte différent).
  const counts = {};
  for (const el of acts.filter((e) => ['A', 'BUTTON', 'SUMMARY'].includes(e.tagName))) { const n = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/s+/g, ' '); if (n) counts[n] = (counts[n] || 0) + 1; }
  result.nomsDupliques = Object.entries(counts).filter(([, c]) => c > 1).map(([n, c]) => n + ' x' + c);
  const header = document.querySelector('header');
  const crumb = main ? main.querySelector('nav[aria-label="Fil d\\'Ariane"]') : null;
  const headerBottom = header ? Math.round(header.getBoundingClientRect().bottom + window.scrollY) : 0;
  const crumbBottom = crumb ? Math.round(crumb.getBoundingClientRect().bottom + window.scrollY) : 0;
  result.hauteurBarre = headerBottom;
  result.hauteurBarreEtFil = Math.max(headerBottom, crumbBottom);
  const footer = document.querySelector('footer');
  result.ciblesPetitesBarre = [...(header ? small(interactive(header)) : []), ...(footer ? small(interactive(footer)) : [])];
  // Mots courts coupés au milieu (ex. « Événemen / t ») : un mot de 15 lettres ou moins dont le rectangle occupe deux lignes.
  const cut = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = tw.nextNode(); node && cut.length < 10; node = tw.nextNode()) {
    const el = node.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) || !visible(el) || srOnly(el)) continue;
    const text = node.textContent || '';
    for (const m of text.matchAll(/\\S+/g)) {
      if (m[0].length > 15 || m[0].includes('-')) continue; // un mot à trait d'union se coupe légitimement au trait
      const range = document.createRange();
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      // coupé = deux rectangles décalés d'au moins 60 % de la hauteur d'une ligne (les écarts de quelques pixels viennent de polices de repli)
      if (rects.length > 1 && Math.max(...rects.map((r) => r.top)) - Math.min(...rects.map((r) => r.top)) > 0.6 * Math.min(...rects.map((r) => r.height))) cut.push(m[0]);
    }
  }
  result.motsCoupes = cut;
  result.hauteurPage = document.documentElement.scrollHeight;
  result.defilementHorizontal = document.documentElement.scrollWidth > window.innerWidth + 1;
  result.h1 = Array.from(document.querySelectorAll('h1')).filter(visible).length;
  result.titre = document.title;
  result.lang = document.documentElement.lang;
  return result;
})()`;

export class Browser {
  constructor({ chrome } = {}) {
    this.chromePath = chrome ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => existsSync(p));
    if (!this.chromePath) throw new Error("Chrome introuvable : indiquez --chrome <chemin>.");
    this.profile = mkdtempSync(path.join(os.tmpdir(), "laccord-ux-"));
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
  }

  async start() {
    this.proc = spawn(this.chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${this.profile}`, "--no-first-run", "--disable-gpu", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
    // Port de débogage ALÉATOIRE choisi par Chrome et lu dans le fichier DevToolsActivePort de CE profil temporaire : aucun risque de parler
    // au Chrome d'un autre processus qui écouterait sur un port fixe.
    let targets = null;
    const portFile = path.join(this.profile, "DevToolsActivePort");
    for (let i = 0; i < 80 && !targets; i += 1) {
      try {
        this.debugPort = Number(readFileSync(portFile, "utf8").split(/\r?\n/)[0]);
        targets = await (await fetch(`http://127.0.0.1:${this.debugPort}/json`)).json();
      } catch {
        await sleep(250);
      }
    }
    if (!targets) throw new Error("Chrome injoignable.");
    const page = targets.find((t) => t.type === "page");
    const WebSocket = require("ws");
    this.ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.on("open", resolve);
      this.ws.on("error", reject);
    });
    this.ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id && this.pending.has(msg.id)) {
        this.pending.get(msg.id)(msg);
        this.pending.delete(msg.id);
      } else if (msg.method === "Runtime.exceptionThrown") this.consoleErrors.push(msg.params.exceptionDetails?.text ?? "exception");
      else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") this.consoleErrors.push(msg.params.args?.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
    });
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Network.enable");
  }

  send(method, params = {}) {
    return new Promise((resolve) => {
      const i = ++this.id;
      this.pending.set(i, resolve);
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result?.result?.value;
  }

  async setViewport(width, height = 800) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  }

  async setScript(enabled) {
    await this.send("Emulation.setScriptExecutionDisabled", { value: !enabled });
  }

  async setCookie(name, value, url) {
    await this.send("Network.setCookie", { name, value, url, path: "/", httpOnly: true, sameSite: "Lax" });
  }

  async setTheme(theme) {
    // Thème forcé par la préférence du navigateur : même mécanisme que « Automatique » (prefers-color-scheme).
    await this.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme === "dark" ? "dark" : "light" }] });
  }

  async goto(url, settle = 700) {
    await this.send("Page.navigate", { url });
    for (let i = 0; i < 100; i += 1) {
      await sleep(150);
      try {
        if ((await this.eval("document.readyState")) === "complete") break;
      } catch {
        /* navigation en cours */
      }
    }
    await sleep(settle);
  }

  /** Vraie touche clavier (CDP Input.dispatchKeyEvent). */
  async key(key, { shift = false } = {}) {
    const codes = { Tab: 9, Escape: 27, Enter: 13 };
    const base = { key, code: key, windowsVirtualKeyCode: codes[key] ?? 0, nativeVirtualKeyCode: codes[key] ?? 0, modifiers: shift ? 8 : 0 };
    await this.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    await sleep(60);
  }

  async screenshot(file) {
    const dims = await this.eval("({w: document.documentElement.clientWidth, h: document.documentElement.scrollHeight})");
    const r = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: dims.w, height: Math.min(dims.h, 6000), scale: 1 } });
    writeFileSync(file, Buffer.from(r.result.data, "base64"));
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      /* déjà fermé */
    }
    // Seul le processus lancé par ce script est arrêté (son PID), jamais un autre Chrome.
    if (this.proc && !this.proc.killed) this.proc.kill();
    setTimeout(() => {
      try {
        rmSync(this.profile, { recursive: true, force: true });
      } catch {
        /* profil temporaire encore verrouillé : sans conséquence */
      }
    }, 1500);
  }
}

/** Ouvre une session via l'API (code lu dans le journal de l'API locale) et renvoie { name, value }. */
export async function loginViaApi({ api, apiLog, address, cacheFile }) {
  // Une session déjà ouverte est réutilisée (--sessions <fichier>) : l'API limite le nombre de demandes de code par adresse et par heure.
  if (cacheFile && existsSync(cacheFile)) {
    const cached = JSON.parse(readFileSync(cacheFile, "utf8"))[address];
    if (cached) {
      const probe = await fetch(`${api}/auth/me`, { headers: { cookie: `${cached.name}=${cached.value}` } });
      if (probe.ok) return cached;
    }
  }
  const session = await openSession({ api, apiLog, address });
  if (cacheFile) {
    const all = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
    all[address] = session;
    writeFileSync(cacheFile, JSON.stringify(all));
  }
  return session;
}

async function openSession({ api, apiLog, address }) {
  const read = () => readFileSync(apiLog, "utf8");
  const mark = read().length;
  const post = (p, body) => fetch(`${api}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const first = await post("/auth/request-code", { email: address });
  if (!first.ok) throw new Error(`demande de code refusée : HTTP ${first.status}`);
  let code = null;
  for (let i = 0; i < 120 && !code; i += 1) {
    const text = read();
    const blocks = text.slice(mark).split("[mail:console]").slice(1);
    for (const block of blocks.reverse()) {
      const m = block.includes(`À : ${address}`) ? /code : (\d{6})/.exec(block) : null;
      if (m) {
        code = m[1];
        break;
      }
    }
    if (!code) await sleep(500);
  }
  if (!code) throw new Error(`aucun code dans ${apiLog} pour ${address}`);
  const res = await post("/auth/verify-code", { email: address, code });
  if (!res.ok) throw new Error(`vérification du code refusée : HTTP ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() ?? [])[0]?.split(";")[0];
  if (!cookie) throw new Error("aucun cookie de session");
  const eq = cookie.indexOf("=");
  return { name: cookie.slice(0, eq), value: cookie.slice(eq + 1) };
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

function table(rows) {
  const cols = ["route", "largeur", "motsInterface", "mots", "actions", "hauteurPage", "ciblesPetites", "defH", "h1", "barre"];
  const line = (cells) => cells.map((c, i) => String(c).padEnd(i === 0 ? 34 : 13)).join("");
  const out = [line(["route", "largeur", "mots UI", "mots", "actions", "hauteur", "cibles<44", "défil.H", "h1", "barre+fil"])];
  for (const r of rows) {
    out.push(line([r.route, r.largeur, r.motsInterface, r.mots, r.actions, r.hauteurPage, r.ciblesPetites.length, r.defilementHorizontal ? "OUI" : "non", r.h1, r.hauteurBarreEtFil]));
    if (r.motsCoupes?.length) out.push("  mots coupés : " + r.motsCoupes.join(", "));
    if (r.nomsDupliques?.length) out.push("  noms dupliqués : " + r.nomsDupliques.join(", "));
  }
  void cols;
  return out.join("\n");
}

async function main() {
  const web = (arg("web", "http://localhost:3240") ?? "").replace(/\/$/, "");
  const api = (arg("api", "http://localhost:3241") ?? "").replace(/\/$/, "");
  assertLocal("l'URL du site", web);
  assertLocal("l'URL de l'API", api);
  const routes = (arg("routes", "/a-faire") ?? "").split(",").filter(Boolean);
  const widths = (arg("widths", "375,1280") ?? "").split(",").map(Number);
  const as = arg("as");
  const apiLog = arg("api-log");
  const shots = arg("shots");
  const out = arg("out");
  const theme = arg("theme");
  const noJs = process.argv.includes("--nojs");
  const click = arg("click");
  const clickText = arg("click-text");
  const then = arg("then");
  const scope = arg("scope");
  const trap = Number(arg("trap", "0"));
  const esc = process.argv.includes("--esc");
  const fontSize = arg("fontsize"); // pourcentage de la taille de police de la page (150, 200) : texte agrandi
  if (as && (!apiLog || !existsSync(apiLog))) throw new Error("--api-log est obligatoire avec --as.");
  if (as && !as.endsWith("@example.test")) throw new Error("Refusé : seules les adresses @example.test sont admises.");
  if (shots) mkdirSync(shots, { recursive: true });

  const browser = new Browser({ chrome: arg("chrome") });
  try {
    await browser.start();
    if (as) {
      const session = await loginViaApi({ api, apiLog, address: as, cacheFile: arg("sessions") });
      await browser.setCookie(session.name, session.value, web);
    }
    if (theme) await browser.setTheme(theme);
    if (noJs) await browser.setScript(false);
    const rows = [];
    for (const route of routes) {
      for (const width of widths) {
        await browser.setViewport(width);
        await browser.goto(`${web}${route}`);
        if (fontSize) {
          await browser.eval(`document.documentElement.style.fontSize = '${fontSize}%'`);
          await sleep(400);
        }
        let dialogue = null;
        if (click) {
          await browser.eval(`(() => { const want = ${JSON.stringify(clickText ?? null)}; const els = Array.from(document.querySelectorAll(${JSON.stringify(click)})).filter((e) => !e.closest('dialog') && e.getBoundingClientRect().width > 0 && (want === null || e.textContent.trim() === want)); window.__trigger = els[0] || null; if (els[0]) { els[0].focus(); els[0].click(); } })()`);
          await sleep(1200);
        }
        if (click && then) {
          await browser.eval(`(() => { const el = Array.from(document.querySelectorAll("dialog[open] a, dialog[open] button")).find((e) => e.textContent.trim() === ${JSON.stringify(then)}); if (el) el.click(); })()`);
          await sleep(1200);
        }
        if (scope) await browser.eval(`window.__measureRoot = ${JSON.stringify(scope)}`);
        const m = await browser.eval(MEASURE_SCRIPT);
        if (click && trap > 0) {
          let sorti = 0;
          for (const shift of [false, true]) {
            for (let i = 0; i < trap; i += 1) {
              await browser.key("Tab", { shift });
              if (!(await browser.eval("!!document.activeElement && !!document.activeElement.closest('dialog[open]')"))) sorti += 1;
            }
          }
          dialogue = { ...(dialogue ?? {}), tabulations: trap * 2, sorties: sorti };
        }
        rows.push({ route, largeur: width, ...m, dialogue, erreursConsole: [...browser.consoleErrors] });
        browser.consoleErrors.length = 0;
        if (shots) await browser.screenshot(path.join(shots, `${arg("tag") ? arg("tag") + "-" : ""}${route.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "racine"}-${width}${theme ? `-${theme}` : ""}${noJs ? "-nojs" : ""}${fontSize ? `-texte${fontSize}` : ""}.png`));
        if (esc && click) {
          await browser.key("Escape");
          const after = await browser.eval("({ ouverte: !!document.querySelector('dialog[open]'), focusSurDeclencheur: document.activeElement === window.__trigger })");
          rows[rows.length - 1].echap = after;
          console.log(`Échap  ${route} @${width} : boîte ${after.ouverte ? "TOUJOURS OUVERTE" : "fermée"}, focus ${after.focusSurDeclencheur ? "revenu sur le déclencheur" : "PAS revenu sur le déclencheur"}`);
        }
      }
    }
    console.log(table(rows));
    for (const r of rows) if (r.dialogue) console.log(`piège de focus  ${r.route} @${r.largeur} : ${r.dialogue.tabulations} appuis, ${r.dialogue.sorties} sortie(s) de la boîte`);
    for (const r of rows) {
      if (r.ciblesPetites.length || r.ciblesPetitesBarre.length) console.log(`cibles < 44 px  ${r.route} @${r.largeur} : ${[...r.ciblesPetites, ...r.ciblesPetitesBarre.map((c) => `[barre] ${c}`)].join(" ; ")}`);
    }
    if (out) writeFileSync(out, JSON.stringify(rows, null, 2));
  } finally {
    browser.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
