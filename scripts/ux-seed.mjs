#!/usr/bin/env node
// Jeu de donnees « Amis de Montclair » (audit UX, section 9) cree PAR L'API d'une instance lancee sur une base JETABLE.
//
//   DATABASE_URL=postgresql://laccord@127.0.0.1:5433/laccord_copy_x \
//   node scripts/ux-seed.mjs --api http://localhost:3241 --api-log chemin/vers/api.log --confirm-disposable laccord_copy_x [--out seed.json] [--suffix s18]
//
// Garde-fous (refus avant toute requete) :
//   - --confirm-disposable <nom> doit être égal au nom de la base de DATABASE_URL (confirmation explicite) ;
//   - DATABASE_URL obligatoire, hote local, et nom de base `laccord_copy_*` ou `laccord_ux_*` (jamais laccord_dev, laccord_test, production) ;
//   - l'URL de l'API doit etre locale (localhost, 127.0.0.1, ::1) ;
//   - les adresses sont en @example.test (aucun e-mail reel : l'API doit tourner avec MAIL_DRIVER=console).
// Les codes de connexion sont lus dans le JOURNAL de votre API (--api-log) : le script n'ouvre jamais api/.env et ne se connecte pas a
// la base (il ne sert qu'a verifier que celle que vous annoncez est jetable).
//
// Jeu cree : groupe « Amis de Montclair » (1 administrateur, 3 membres, 1 demande d'adhesion en attente), 3 projets, 6 sujets
// (vote final ouvert, vote d'interet, debat avec 3 raisons + question + probleme + choix, en attente de validation, propose),
// 2 annonces (dont une a confirmer), 2 evenements (dont un a repondre), 2 sondages ; un second groupe « Comite des fetes » (autre
// administrateur, dont Marie est membre, avec un sondage a repondre) pour verifier l'absence de fuite ; un compte sans groupe.
// Tranche 20 : debat riche, relecture, vote final avec votes, clos au vote, valide, realisation, termine, refuse au vote (seul le NOMBRE
// de votes crees est ecrit en sortie, jamais une valeur).
// Tranche 22 : `--pire22` ajoute au groupe Montclair le pire cas des annonces (6 en cours dont une urgente et une a confirmer, 1 programmee, 2 archivees,
// 1 retiree), de l'agenda (8 evenements dont un complet, une proposition, un annule), des sondages (4 dont un anonyme, un de dates, un termine) et de la
// moderation (5 signalements, 3 sanctions dont une contestee). Limite declaree : pas d'evenement a 60 inscrits (il faudrait 60 comptes).
// Correctifs tranche 20 : `--lilas` (2e passage) ajoute le groupe « Hameau des Lilas » : 2 sujets a 6 et 8 raisons avec 4 et 7 points d'accord (pire cas).
// Tranche 19 : 2 demandes d'adhesion en attente dans Montclair (Jean Attente, Luc Petit), un projet CLOS, un groupe « Jardin ouvert »
// sans aucun projet, et un groupe « Équipe test » (Camille administratrice, Hugo moderateur, Marie membre, Sophie suspendue).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LOCAL = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function checkDisposable({ databaseUrl, apiUrl, confirm }) {
  if (!databaseUrl) return "DATABASE_URL absente : indiquez la base jetable utilisee par l'API (laccord_copy_* ou laccord_ux_*).";
  let db;
  try {
    db = new URL(databaseUrl);
  } catch {
    return "DATABASE_URL illisible.";
  }
  const name = decodeURIComponent(db.pathname.slice(1));
  if (!LOCAL.has(db.hostname.toLowerCase())) return `Refusé : hôte de base de données non local (${db.hostname}).`;
  if (!/^laccord_(copy|ux)_[a-z0-9_]+$/.test(name)) return `Refusé : la base « ${name} » n'est pas jetable (nom attendu : laccord_copy_* ou laccord_ux_*).`;
  if (confirm !== name) return `Refusé : --confirm-disposable doit être égal au nom de la base annoncée par DATABASE_URL (« ${name} »).`;
  let api;
  try {
    api = new URL(apiUrl);
  } catch {
    return "URL de l'API illisible (--api http://localhost:3241).";
  }
  if (!LOCAL.has(api.hostname.toLowerCase())) return `Refusé : l'API n'est pas locale (${api.hostname}).`;
  if (!api.port) return "Refusé : l'URL de l'API doit porter un port explicite (ex. http://localhost:3241).";
  return null;
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

async function main() {
  const apiUrl = (arg("api", "http://localhost:3201") ?? "").replace(/\/$/, "");
  const logPath = arg("api-log");
  const out = arg("out");
  const suffix = (arg("suffix", "") ?? "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const refusal = checkDisposable({ databaseUrl: process.env.DATABASE_URL, apiUrl, confirm: arg("confirm-disposable") });
  if (refusal) {
    console.error(refusal);
    process.exit(2);
  }
  if (!logPath || !existsSync(logPath)) {
    console.error("--api-log <journal de l'API> est obligatoire (les codes de connexion y sont écrits, MAIL_DRIVER=console).");
    process.exit(2);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const email = (local) => `${local}${suffix ? `.${suffix}` : ""}@example.test`;

  async function call(method, path, { cookie, body } = {}) {
    const res = await fetch(`${apiUrl}${path}`, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { res, status: res.status, json };
  }

  async function must(label, promise, expected = [200, 201]) {
    const r = await promise;
    if (!expected.includes(r.status)) throw new Error(`${label} : HTTP ${r.status} ${JSON.stringify(r.json)}`);
    return r.json;
  }

  /** Dernier code de connexion écrit pour cette adresse dans le journal de l'API. */
  async function codeFor(address, after) {
    for (let i = 0; i < 240; i += 1) {
      const text = readFileSync(logPath, "utf8");
      const blocks = text.split("[mail:console]").slice(1);
      for (let b = blocks.length - 1; b >= 0; b -= 1) {
        const block = blocks[b];
        if (!block.includes(`À : ${address}`)) continue;
        const m = /code : (\d{6})/.exec(block);
        if (m && text.indexOf(block) >= after) return m[1];
      }
      await sleep(500);
    }
    throw new Error(`Aucun code trouvé dans ${logPath} pour ${address} (l'API tourne-t-elle avec MAIL_DRIVER=console ?).`);
  }

  async function login(address, name, invitationToken) {
    const mark = readFileSync(logPath, "utf8").length;
    // L'API limite les demandes de code par connexion et par adresse : en cas de limite (429), on patiente puis on réessaie.
    for (let attempt = 0; ; attempt += 1) {
      const asked = await call("POST", "/auth/request-code", { body: { email: address, ...(invitationToken ? { invitationToken } : {}) } });
      if ([200, 201, 202].includes(asked.status)) break;
      if (asked.status !== 429 || attempt >= 8) throw new Error(`demande de code ${address} : HTTP ${asked.status} ${JSON.stringify(asked.json)}`);
      console.error(`limite de débit (429) pour ${address} : nouvelle tentative dans 20 s`);
      await sleep(20_000);
    }
    const code = await codeFor(address, mark);
    const { res, json, status } = await call("POST", "/auth/verify-code", { body: { email: address, code } });
    if (status !== 200) throw new Error(`vérification du code ${address} : HTTP ${status} ${JSON.stringify(json)}`);
    const setCookie = res.headers.getSetCookie?.() ?? [];
    const cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
    if (!cookie) throw new Error(`aucun cookie de session pour ${address}`);
    if (json?.isNewUser) await must(`profil ${address}`, call("POST", "/auth/complete-profile", { cookie, body: { name } }));
    return cookie;
  }

  const day = 86_400_000;
  const inDays = (n, hour = 18) => {
    const d = new Date(Date.now() + n * day);
    d.setUTCHours(hour - 1, 0, 0, 0);
    return d.toISOString();
  };

  // --- comptes -----------------------------------------------------------------------------------------------
  const people = {
    camille: { address: email("camille.roux"), name: "Camille Roux" },
    marie: { address: email("marie.durand"), name: "Marie Durand" },
    paul: { address: email("paul.martin"), name: "Paul Martin" },
    nadia: { address: email("nadia.benali"), name: "Nadia Benali" },
    attente: { address: email("jean.attente"), name: "Jean Attente" },
    lea: { address: email("lea.seule"), name: "Léa Seule" },
    autre: { address: email("olivier.autre"), name: "Olivier Autre" },
    luc: { address: email("luc.petit"), name: "Luc Petit" },
    hugo: { address: email("hugo.lambert"), name: "Hugo Lambert" },
    sophie: { address: email("sophie.bernard"), name: "Sophie Bernard" },
  };
  const cookies = {};
  for (const [key, p] of Object.entries(people)) {
    cookies[key] = await login(p.address, p.name);
    console.error(`connecté : ${p.address}`);
  }

  // --- Pire cas des plafonds (correctifs de la tranche 20) : `--lilas` -------------------------------------------------------------
  // Groupe « Hameau des Lilas » (Camille administratrice + les neuf autres comptes + « Membre Lilas 1 ») avec deux sujets : l'un en débat
  // (8 raisons, 7 points d'accord : Résumé à 3 points et page « Autres points d'accord » à 4 points), l'autre clos et en relecture (6 raisons,
  // 4 points d'accord). Un point d'accord exige au moins 5 « D'accord » dans CHAQUE camp (R-640), un auteur ne réagit pas à sa propre raison :
  // Camille écrit toutes les raisons, 5 comptes avis Pour et 5 comptes avis Contre réagissent. À lancer APRÈS le jeu de base, sur la même
  // base. L'API limite les demandes de code à 10 par heure et par connexion (mémoire du processus) : ce passage en fait 11, donc l'API (jetable)
  // doit être relancée pendant la tentative d'attente du 429 (le script réessaie 8 fois, toutes les 20 s).
  if (process.argv.includes("--lilas")) {
    const lilas1 = { address: email("lilas.membre1"), name: "Membre Lilas 1" };
    cookies.lilas1 = await login(lilas1.address, lilas1.name);
    const lilas = await must("groupe Lilas", call("POST", "/groups", { cookie: cookies.camille, body: { name: `Hameau des Lilas${suffix ? ` ${suffix}` : ""}` } }));
    const invLilas = await must("invitation Lilas", call("POST", `/groups/${lilas.id}/invitations`, { cookie: cookies.camille }));
    const pourKeys = ["marie", "paul", "nadia", "hugo", "sophie"];
    const contreKeys = ["attente", "luc", "lea", "autre", "lilas1"];
    for (const k of [...pourKeys, ...contreKeys]) await must(`rejoindre Lilas (${k})`, call("POST", `/invitations/${invLilas.token}/join`, { cookie: cookies[k] }));
    for (const r of await must("demandes Lilas", call("GET", `/groups/${lilas.id}/membership-requests`, { cookie: cookies.camille }))) {
      await must(`valider ${r.userName}`, call("POST", `/groups/${lilas.id}/members/${r.membershipId}/validate`, { cookie: cookies.camille }));
    }
    const pLilas = (await must("projet Lilas", call("POST", `/groups/${lilas.id}/projects`, { cookie: cookies.camille, body: { name: "Le tour du hameau" } }))).id;
    const worstCase = async (title, texts, pointCount, closeToRelecture) => {
      const s = await must(`sujet ${title}`, call("POST", `/projects/${pLilas}/sujets`, { cookie: cookies.camille, body: { title, description: "Un sujet très discuté, pour mesurer le pire cas des pages." } }));
      if (s.status === "EN_ATTENTE_VALIDATION") await must(`valider ${title}`, call("POST", `/sujets/${s.id}/validate`, { cookie: cookies.camille }));
      await must(`ouvrir le débat ${title}`, call("POST", `/sujets/${s.id}/open-debat`, { cookie: cookies.camille }));
      for (const k of pourKeys) await must(`avis ${k}`, call("POST", `/sujets/${s.id}/avis`, { cookie: cookies[k], body: { valeur: "POUR" } }));
      for (const k of contreKeys) await must(`avis ${k}`, call("POST", `/sujets/${s.id}/avis`, { cookie: cookies[k], body: { valeur: "CONTRE" } }));
      const made = [];
      for (const [orientation, text] of texts) made.push(await must(`raison ${orientation}`, call("POST", `/sujets/${s.id}/arguments`, { cookie: cookies.camille, body: { orientation, text } })));
      for (const target of made.slice(0, pointCount)) {
        for (const k of [...pourKeys, ...contreKeys]) await must(`d'accord ${k}`, call("POST", `/arguments/${target.id}/react`, { cookie: cookies[k], body: { type: "D_ACCORD" } }));
      }
      if (closeToRelecture) await must(`clôture ${title}`, call("POST", `/sujets/${s.id}/cloturer-debat`, { cookie: cookies.camille }));
      return s;
    };
    const sPointsDebat = await worstCase(
      "Aménager le chemin de l'école",
      [["POUR", "Les enfants iront à l'école à pied."], ["CONTRE", "Le sentier devient boueux en hiver."], ["POUR", "Le chemin reste ombragé tout l'été."], ["CONTRE", "Il faudra tondre les bas-côtés chaque mois."], ["POUR", "Les voisins se croiseront plus souvent."], ["CONTRE", "Certains riverains n'en veulent pas."], ["POUR", "Moins de voitures devant la grille."], ["CONTRE", "Le coût d'entretien n'est pas chiffré."]],
      7,
      false,
    );
    const sRelecture6 = await worstCase(
      "Éclairer le chemin du lavoir",
      [["POUR", "On y verra clair en hiver."], ["CONTRE", "Les lampes dérangent les riverains."], ["POUR", "Les promeneurs seront rassurés."], ["CONTRE", "La facture d'électricité augmentera."], ["POUR", "Les chauves-souris ne seront pas gênées par des lampes orientées."], ["CONTRE", "Il faudra creuser le long du mur."]],
      4,
      true,
    );
    const out2 = { groups: { lilas: lilas.id }, sujets: { pointsDebat: sPointsDebat.id, relecture6: sRelecture6.id }, projects: { lilas: pLilas } };
    if (out) writeFileSync(out, JSON.stringify(out2, null, 2));
    console.log(JSON.stringify(out2, null, 2));
    return;
  }

  // --- groupe Amis de Montclair ----------------------------------------------------------------------------------
  const group = await must("groupe", call("POST", "/groups", { cookie: cookies.camille, body: { name: `Amis de Montclair${suffix ? ` ${suffix}` : ""}` } }));
  const invitation = await must("invitation", call("POST", `/groups/${group.id}/invitations`, { cookie: cookies.camille }));
  for (const key of ["marie", "paul", "nadia", "attente", "luc"]) {
    await must(`rejoindre (${key})`, call("POST", `/invitations/${invitation.token}/join`, { cookie: cookies[key] }));
  }
  const requests = await must("demandes", call("GET", `/groups/${group.id}/membership-requests`, { cookie: cookies.camille }));
  for (const r of requests) {
    if (r.userName.startsWith("Jean") || r.userName.startsWith("Luc")) continue; // restent en attente : 2 demandes d'adhésion à traiter
    await must(`valider ${r.userName}`, call("POST", `/groups/${group.id}/members/${r.membershipId}/validate`, { cookie: cookies.camille }));
  }

  // --- projets et sujets ---------------------------------------------------------------------------------------------
  const project = async (name) => (await must(`projet ${name}`, call("POST", `/groups/${group.id}/projects`, { cookie: cookies.camille, body: { name } }))).id;
  const pFete = await project("Fête du village 2027");
  const pSalle = await project("Rénovation de la salle des fêtes");
  const pParcours = await project("Parcours du dimanche");
  const pAncien = await project("Chantier de la mare");
  await must("clore le projet", call("POST", `/projects/${pAncien}/close`, { cookie: cookies.camille }), [200, 201]);

  async function sujet(projectId, title, description, who = "camille") {
    const s = await must(`sujet ${title}`, call("POST", `/projects/${projectId}/sujets`, { cookie: cookies[who], body: { title, description } }));
    return s;
  }
  async function validate(s) {
    if (s.status === "EN_ATTENTE_VALIDATION") await must(`valider ${s.title}`, call("POST", `/sujets/${s.id}/validate`, { cookie: cookies.camille }));
  }
  async function toInteret(s) {
    await validate(s);
    await must(`vote d'intérêt ${s.title}`, call("POST", `/sujets/${s.id}/open-vote-interet`, { cookie: cookies.camille }));
  }
  async function toDebat(s) {
    // PROPOSE -> DEBAT directement (le vote d'intérêt est une autre voie, voir toInteret).
    await validate(s);
    await must(`ouvrir le débat ${s.title}`, call("POST", `/sujets/${s.id}/open-debat`, { cookie: cookies.camille }));
  }

  // 1. Vote final ouvert
  const sVote = await sujet(pFete, "Fermer la rue de l'Église pendant la fête", "La rue serait fermée de 14 h à minuit le jour de la fête.", "marie");
  await toDebat(sVote);
  await must("raison pour", call("POST", `/sujets/${sVote.id}/arguments`, { cookie: cookies.paul, body: { orientation: "POUR", text: "Les enfants pourront jouer sans danger." } }));
  await must("raison contre", call("POST", `/sujets/${sVote.id}/arguments`, { cookie: cookies.nadia, body: { orientation: "CONTRE", text: "Les riverains doivent pouvoir rentrer chez eux." } }));
  const compteRendu = await must("clôture du débat", call("POST", `/sujets/${sVote.id}/cloturer-debat`, { cookie: cookies.camille }));
  await must("approbation du compte rendu", call("POST", `/comptes-rendus/${compteRendu.id}/approuver`, { cookie: cookies.camille }));

  // 2. Vote d'intérêt (Marie, Paul et Nadia n'ont pas encore répondu)
  const sInteret = await sujet(pSalle, "Un espace détente dans la salle des fêtes", "Aménager un coin lecture et jeux pour les enfants.", "paul");
  await toInteret(sInteret);

  // 3. Débat avec raisons, question, problème, choix
  const sDebat = await sujet(pFete, "Déplacer le bal sur la place de l'église", "Le bal aurait lieu sur la place plutôt que dans la salle.", "camille");
  await toDebat(sDebat);
  await must("raison 1", call("POST", `/sujets/${sDebat.id}/arguments`, { cookie: cookies.marie, body: { orientation: "POUR", text: "Plus d'espace pour danser." } }));
  await must("raison 2", call("POST", `/sujets/${sDebat.id}/arguments`, { cookie: cookies.paul, body: { orientation: "POUR", text: "On peut inviter tout le village." } }));
  await must("raison 3", call("POST", `/sujets/${sDebat.id}/arguments`, { cookie: cookies.nadia, body: { orientation: "CONTRE", text: "S'il pleut, il n'y a pas de repli." } }));
  await must("question", call("POST", `/sujets/${sDebat.id}/questions`, { cookie: cookies.nadia, body: { title: "Qui prête le podium ?" } }));
  await must("problème", call("POST", `/sujets/${sDebat.id}/problemes`, { cookie: cookies.paul, body: { title: "Le bruit après 23 h" } }));
  await must("choix", call("POST", `/sujets/${sDebat.id}/choix`, { cookie: cookies.marie, body: { title: "Quel orchestre ?", options: ["Les Fanfarons", "DJ Cécile"] } }));

  // 4. En attente de validation (proposé par un membre)
  await sujet(pParcours, "Un nouveau balisage du sentier", "Remplacer les panneaux abîmés.", "nadia");

  // 5. Proposé (validé, pas encore ouvert au vote d'intérêt)
  const sPropose = await sujet(pParcours, "Ouvrir le parcours aux vélos", "Autoriser les vélos le dimanche matin.", "camille");
  await validate(sPropose);

  // 6. Second débat
  const sDebat2 = await sujet(pSalle, "Changer les chaises de la salle", "Les chaises actuelles datent de 1998.", "marie");
  await toDebat(sDebat2);

  // --- annonces, événements, sondages ---------------------------------------------------------------------------
  await must("annonce à confirmer", call("POST", `/groups/${group.id}/annonces`, { cookie: cookies.camille, body: { titre: "Réunion publique le 15 novembre", texte: "La réunion aura lieu à 20 h à la mairie.", niveau: "IMPORTANT", readConfirmationRequired: true, endsAt: inDays(14) } }));
  await must("annonce simple", call("POST", `/groups/${group.id}/annonces`, { cookie: cookies.camille, body: { titre: "Le local est ouvert le samedi", texte: "Passez quand vous voulez.", niveau: "INFORMATION" } }));
  const apero = await must("événement à répondre", call("POST", `/groups/${group.id}/evenements`, { cookie: cookies.camille, body: { titre: "Apéro des nouveaux habitants", categorie: "FETE", startsAt: inDays(10, 18), lieu: "Place de l'église", inscriptionActive: true, repondreAvant: inDays(5, 18) } }));
  await must("événement sans inscription", call("POST", `/groups/${group.id}/evenements`, { cookie: cookies.camille, body: { titre: "Montage des tables", categorie: "CHANTIER", startsAt: inDays(11, 9), lieu: "Salle des fêtes", inscriptionActive: false } }));
  await must("sondage 1", call("POST", `/groups/${group.id}/sondages`, { cookie: cookies.camille, body: { question: "Quel jour pour le repas de quartier ?", format: "CHOIX", options: ["Samedi midi", "Dimanche midi", "Samedi soir"], dureeJours: 6 } }));
  await must("sondage 2", call("POST", `/groups/${group.id}/sondages`, { cookie: cookies.camille, body: { question: "Quel plat préférez-vous ?", format: "CHOIX", options: ["Paella", "Couscous"], dureeJours: 9 } }));

  // --- second groupe (autre administrateur) : Marie en est membre ----------------------------------------------------------
  const group2 = await must("groupe 2", call("POST", "/groups", { cookie: cookies.autre, body: { name: `Comité des fêtes${suffix ? ` ${suffix}` : ""}` } }));
  const inv2 = await must("invitation 2", call("POST", `/groups/${group2.id}/invitations`, { cookie: cookies.autre }));
  await must("Marie rejoint", call("POST", `/invitations/${inv2.token}/join`, { cookie: cookies.marie }));
  const req2 = await must("demandes 2", call("GET", `/groups/${group2.id}/membership-requests`, { cookie: cookies.autre }));
  for (const r of req2) await must("valider 2", call("POST", `/groups/${group2.id}/members/${r.membershipId}/validate`, { cookie: cookies.autre }));
  await must("sondage groupe 2", call("POST", `/groups/${group2.id}/sondages`, { cookie: cookies.autre, body: { question: "Qui vient aider au montage des tables ?", format: "CHOIX", options: ["Moi", "Pas cette fois"], dureeJours: 4 } }));
  await project2(group2.id);

  async function project2(id) {
    await must("projet 2", call("POST", `/groups/${id}/projects`, { cookie: cookies.autre, body: { name: "Marché de Noël" } }));
  }

  // Quatrième groupe « Équipe test » (rôles) : Camille administratrice, Hugo MODÉRATEUR, Marie MEMBRE, Sophie SUSPENDUE (la suspension
  // passe par la modération, jamais par la base), un projet ouvert. Sert aux contrôles de permissions par rôle.
  const group4 = await must("groupe 4", call("POST", "/groups", { cookie: cookies.camille, body: { name: `Équipe test${suffix ? ` ${suffix}` : ""}` } }));
  const inv4 = await must("invitation 4", call("POST", `/groups/${group4.id}/invitations`, { cookie: cookies.camille }));
  for (const key of ["marie", "hugo", "sophie"]) await must(`rejoindre 4 (${key})`, call("POST", `/invitations/${inv4.token}/join`, { cookie: cookies[key] }));
  for (const r of await must("demandes 4", call("GET", `/groups/${group4.id}/membership-requests`, { cookie: cookies.camille }))) {
    await must(`valider 4 ${r.userName}`, call("POST", `/groups/${group4.id}/members/${r.membershipId}/validate`, { cookie: cookies.camille }));
  }
  const members4 = await must("membres 4", call("GET", `/groups/${group4.id}/participants`, { cookie: cookies.camille }));
  const idOf = (name) => members4.find((m) => m.name === name)?.userId;
  await must("rôle modérateur", call("PATCH", `/groups/${group4.id}/members/${idOf("Hugo Lambert")}/role`, { cookie: cookies.camille, body: { role: "MODERATEUR" } }));
  await must("suspension", call("POST", `/groups/${group4.id}/moderation/sanctions`, { cookie: cookies.camille, body: { targetUserId: idOf("Sophie Bernard"), niveau: "SUSPENSION", motif: "Jeu de données de test", dureeJours: 30 } }));
  await must("projet 4", call("POST", `/groups/${group4.id}/projects`, { cookie: cookies.camille, body: { name: "Projet de l'équipe" } }));

  // --- Tranche 20 : sujet à onglets, vote final, relecture, réalisation ---------------------------------------------------------
  // Hugo rejoint Montclair (6 membres actifs : le vote clos compte au moins 5 votants). Les valeurs de vote ne sont JAMAIS écrites dans
  // les sorties : seul le nombre de votes créés l'est.
  await must("Hugo rejoint Montclair", call("POST", `/invitations/${invitation.token}/join`, { cookie: cookies.hugo }));
  for (const r of await must("demandes (hugo)", call("GET", `/groups/${group.id}/membership-requests`, { cookie: cookies.camille }))) {
    if (r.userName.startsWith("Hugo")) await must("valider Hugo", call("POST", `/groups/${group.id}/members/${r.membershipId}/validate`, { cookie: cookies.camille }));
  }
  let votesCreated = 0;
  const vote = async (s, who, valeur, commentaire) => {
    await must(`vote final (${who})`, call("POST", `/sujets/${s.id}/vote-final`, { cookie: cookies[who], body: { valeur, ...(commentaire ? { commentaire } : {}) } }));
    votesCreated += 1;
  };
  const argument = (s, who, orientation, text, extra = {}) => must(`raison ${orientation}`, call("POST", `/sujets/${s.id}/arguments`, { cookie: cookies[who], body: { orientation, text, ...extra } }));
  const toVoteFinal = async (s) => {
    const cr = await must(`clôture du débat ${s.title}`, call("POST", `/sujets/${s.id}/cloturer-debat`, { cookie: cookies.camille }));
    await must(`approbation ${s.title}`, call("POST", `/comptes-rendus/${cr.id}/approuver`, { cookie: cookies.camille }));
  };
  const expire = async (s) => {
    execFileSync(process.execPath, [fileURLToPath(new URL("./dev-expire-vote-final.mjs", import.meta.url)), s.id], { env: process.env, stdio: ["ignore", "ignore", "inherit"] });
    // La clôture est constatée à la lecture : une lecture suffit à la déclencher.
    for (let i = 0; i < 20; i += 1) {
      const got = await call("GET", `/sujets/${s.id}`, { cookie: cookies.camille });
      if (got.json?.status !== "VOTE_FINAL") return got.json?.status;
      await call("GET", `/sujets/${s.id}/vote-final/results`, { cookie: cookies.camille });
      await sleep(500);
    }
    throw new Error(`le vote final de « ${s.title} » ne se clôt pas après l'échéance avancée`);
  };

  // Vote final ouvert de Montclair : 4 votes déjà exprimés par des comptes de test, avec des valeurs différentes.
  await vote(sVote, "paul", "POUR");
  await vote(sVote, "nadia", "CONTRE", "Je crains le bruit pour les riverains.");
  await vote(sVote, "camille", "POUR");
  await vote(sVote, "marie", "ABSTENTION");

  // Débat riche : 5 raisons pour, 4 contre (une anonyme, mode Mixte), 2 réponses, 2 questions (une sans réponse), 1 problème, 1 choix.
  const sRiche = await sujet(pFete, "Installer des bancs sur la place de l'église", "Quatre bancs en bois, face à la fontaine, pour que chacun puisse s'asseoir un moment.", "camille");
  await validate(sRiche);
  await must("mode mixte", call("POST", `/sujets/${sRiche.id}/anonymat-mode`, { cookie: cookies.camille, body: { mode: "MIXTE" } }));
  await must("débat riche", call("POST", `/sujets/${sRiche.id}/open-debat`, { cookie: cookies.camille }));
  const pour = [];
  for (const [who, text] of [["marie", "Les personnes âgées pourront se reposer."], ["paul", "Un lieu de rencontre de plus au village."], ["nadia", "Le bois s'accorde avec la fontaine."], ["hugo", "Peu d'entretien : un coup de lasure par an."], ["camille", "Le budget est déjà voté."]]) {
    pour.push(await argument(sRiche, who, "POUR", text));
  }
  const contre = [];
  for (const [who, text, extra] of [["marie", "Des jeunes risquent de s'y attarder tard le soir."], ["paul", "La place sert aux voitures le jour du marché."], ["nadia", "Les bancs bloquent le passage des poussettes."], ["hugo", "Une raison qui préfère rester sans nom.", { estAnonyme: true }]]) {
    contre.push(await argument(sRiche, who, "CONTRE", text, extra ?? {}));
  }
  await must("réponse 1", call("POST", `/arguments/${pour[0].id}/replies`, { cookie: cookies.paul, body: { text: "Surtout l'été, à l'ombre du tilleul." } }));
  await must("réponse 2", call("POST", `/arguments/${pour[0].id}/replies`, { cookie: cookies.nadia, body: { text: "Et pour les marchés du samedi." } }));
  for (const d of [pour[0], pour[1], pour[2]]) await must("d'accord", call("POST", `/arguments/${d.id}/react`, { cookie: cookies.hugo, body: { type: "D_ACCORD" } }));
  await must("question 1", call("POST", `/sujets/${sRiche.id}/questions`, { cookie: cookies.paul, body: { title: "Qui paie l'entretien des bancs ?" } }));
  await must("question 2", call("POST", `/sujets/${sRiche.id}/questions`, { cookie: cookies.nadia, body: { title: "Peut-on les enlever pendant le marché ?" } }));
  await must("problème riche", call("POST", `/sujets/${sRiche.id}/problemes`, { cookie: cookies.marie, body: { title: "Que faire des bancs en hiver ?" } }));
  await must("choix riche", call("POST", `/sujets/${sRiche.id}/choix`, { cookie: cookies.paul, body: { title: "Quel bois choisir ?", options: ["Chêne", "Châtaignier"] } }));
  for (const who of ["marie", "paul"]) await must("avis riche", call("POST", `/sujets/${sRiche.id}/avis`, { cookie: cookies[who], body: { valeur: "POUR" } }));

  // Relecture : débat clos, compte rendu généré, pas encore approuvé.
  const sRelecture = await sujet(pSalle, "Installer un range-vélos devant la salle", "Cinq arceaux, côté parking.", "paul");
  await toDebat(sRelecture);
  await argument(sRelecture, "marie", "POUR", "Les vélos ne traîneraient plus dans l'entrée.");
  await argument(sRelecture, "nadia", "CONTRE", "Il faudra sacrifier deux places de parking.");
  await must("clôture (relecture)", call("POST", `/sujets/${sRelecture.id}/cloturer-debat`, { cookie: cookies.camille }));

  // Clos au vote, résultat annoncé : 5 votants, des commentaires.
  const sClos = await sujet(pSalle, "Remplacer l'éclairage de la salle par des LED", "Douze projecteurs LED à la place des néons.", "marie");
  await toDebat(sClos);
  await argument(sClos, "paul", "POUR", "Moins de consommation, moins d'entretien.");
  await argument(sClos, "nadia", "CONTRE", "La lumière froide ne plaît pas à tout le monde.");
  await toVoteFinal(sClos);
  await vote(sClos, "camille", "POUR", "Un bon investissement sur dix ans.");
  await vote(sClos, "marie", "POUR", "Les factures baisseront.");
  await vote(sClos, "paul", "POUR");
  await vote(sClos, "nadia", "CONTRE", "Je préfère une lumière chaude.");
  await vote(sClos, "hugo", "ABSTENTION", "Je ne me prononce pas.");
  await expire(sClos);

  // Validé (responsable proposé à Paul, deux tâches dont une qui cherche de l'aide), en réalisation, terminé, refusé au vote.
  const toValidated = async (title, description, who, voters) => {
    const s = await sujet(pFete, title, description, who);
    await toDebat(s);
    await argument(s, "paul", "POUR", "Cela rendrait la fête plus accueillante.");
    await argument(s, "nadia", "CONTRE", "Il faudra trouver du monde pour s'en occuper.");
    await toVoteFinal(s);
    for (const [v, valeur] of voters) await vote(s, v, valeur);
    await expire(s);
    return s;
  };
  const yes = [["camille", "POUR"], ["marie", "POUR"], ["paul", "POUR"], ["nadia", "POUR"], ["hugo", "CONTRE"]];
  const sValide = await toValidated("Décorer la place avec des guirlandes", "Des guirlandes lumineuses entre les tilleuls.", "camille", yes);
  const participants = await must("participants", call("GET", `/groups/${group.id}/participants`, { cookie: cookies.camille }));
  const pId = participants.find((m) => m.name === "Paul Martin").userId;
  const mId = participants.find((m) => m.name === "Marie Durand").userId;
  await must("responsable proposé", call("POST", `/sujets/${sValide.id}/responsables`, { cookie: cookies.camille, body: { userId: pId } }));
  await must("tâche 1", call("POST", `/sujets/${sValide.id}/taches`, { cookie: cookies.camille, body: { titre: "Acheter les guirlandes", type: "SIMPLE", chercheDeLAide: false } }));
  await must("tâche 2", call("POST", `/sujets/${sValide.id}/taches`, { cookie: cookies.camille, body: { titre: "Les accrocher aux tilleuls", type: "BENEVOLES", chercheDeLAide: true } }));

  const sReal = await toValidated("Peindre les bancs de l'école", "Une couleur par classe.", "marie", yes);
  const resp = await must("responsable (réalisation)", call("POST", `/sujets/${sReal.id}/responsables`, { cookie: cookies.camille, body: { userId: mId } }));
  await must("accepter", call("POST", `/responsables/${resp.id}/reponse`, { cookie: cookies.marie, body: { accept: true } }));
  await must("tâche réalisation 1", call("POST", `/sujets/${sReal.id}/taches`, { cookie: cookies.marie, body: { titre: "Acheter la peinture", type: "SIMPLE", chercheDeLAide: false } }));
  await must("tâche réalisation 2", call("POST", `/sujets/${sReal.id}/taches`, { cookie: cookies.marie, body: { titre: "Poncer les bancs", type: "BENEVOLES", chercheDeLAide: true } }));
  await must("tâche réalisation 3", call("POST", `/sujets/${sReal.id}/taches`, { cookie: cookies.marie, body: { titre: "Peindre le samedi", type: "SIMPLE", chercheDeLAide: false } }));

  const sTermine = await toValidated("Réparer le panneau d'affichage", "Le panneau de la mairie penche.", "camille", yes);
  const resp2 = await must("responsable (terminé)", call("POST", `/sujets/${sTermine.id}/responsables`, { cookie: cookies.camille, body: { userId: mId } }));
  await must("accepter 2", call("POST", `/responsables/${resp2.id}/reponse`, { cookie: cookies.marie, body: { accept: true } }));
  const tFin = await must("tâche terminée", call("POST", `/sujets/${sTermine.id}/taches`, { cookie: cookies.marie, body: { titre: "Remplacer le poteau", type: "SIMPLE", chercheDeLAide: false } }));
  await must("tâche faite", call("POST", `/taches/${tFin.id}/statut`, { cookie: cookies.marie, body: { statut: "FAIT" } }));
  await must("fin du sujet", call("POST", `/sujets/${sTermine.id}/confirmer-termine`, { cookie: cookies.camille }));

  const sRefuse = await toValidated("Supprimer le feu d'artifice", "Remplacé par un spectacle de lumière.", "nadia", [["camille", "CONTRE"], ["marie", "CONTRE"], ["paul", "CONTRE"], ["nadia", "POUR"], ["hugo", "CONTRE"]]);

  // Troisième groupe sans aucun projet (état vide du groupe).
  const group3 = await must("groupe 3", call("POST", "/groups", { cookie: cookies.camille, body: { name: `Jardin ouvert${suffix ? ` ${suffix}` : ""}` } }));


  // --- Tranche 22 : pire cas des annonces, de l'agenda, des sondages, de la modération (option `--pire22`) -------------------------------
  // Aucune valeur de vote, aucun jeton ni code dans la sortie : seulement des comptes et des identifiants non secrets.
  const pire22 = {};
  if (process.argv.includes("--pire22")) {
    const G = `/groups/${group.id}`;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const longTitle = "Compte rendu Électroencéphalographiquement long pour tester les retours à la ligne"; // 80 caractères, un mot de 29 lettres
    const ann = (cookie, body) => must(`annonce ${body.titre}`, call("POST", `${G}/annonces`, { cookie, body }));
    const annIds = [];
    annIds.push((await ann(cookies.camille, { titre: "Coupure d'eau jeudi : prévoyez des réserves", texte: "L'eau sera coupée de 9 h à 12 h.", niveau: "URGENT", confirmeUrgent: true, endsAt: inDays(5) })).id);
    annIds.push((await ann(cookies.camille, { titre: longTitle, texte: "Un texte assez long pour la lecture. ".repeat(6), niveau: "IMPORTANT", readConfirmationRequired: true, endsAt: inDays(20) })).id);
    for (const t of ["Passage du facteur à 10 h", "Nouvel horaire de la bibliothèque", "Objets trouvés au local"]) {
      annIds.push((await ann(cookies.camille, { titre: t, texte: "Les détails sont à lire ici.", niveau: "INFORMATION", endsAt: inDays(30) })).id);
    }
    await ann(cookies.camille, { titre: "Fête d'hiver (annonce programmée)", texte: "Publication dans quelques jours.", niveau: "INFORMATION", publishAt: inDays(6, 9), endsAt: inDays(40) });
    const soon = new Date(Date.now() + 4000).toISOString();
    for (const t of ["Vide-grenier de septembre", "Réunion de rentrée"]) await ann(cookies.camille, { titre: t, texte: "Terminé.", niveau: "INFORMATION", endsAt: soon });
    const retiree = await ann(cookies.camille, { titre: "Annonce retirée par erreur", texte: "À ne plus lire.", niveau: "INFORMATION", endsAt: inDays(9) });
    await must("retrait annonce", call("POST", `/annonces/${retiree.id}/retirer`, { cookie: cookies.camille, body: {} }));
    pire22.annonces = { enCours: annIds.length, urgente: annIds[0], aConfirmer: annIds[1] };

    const ev = (cookie, body, path = "evenements") => must(`événement ${body.titre}`, call("POST", `${G}/${path}`, { cookie, body }));
    const evs = [];
    const mk = async (titre, n, hour, extra = {}) => {
      const e = await ev(cookies.camille, { titre, categorie: "REUNION", startsAt: inDays(n, hour), lieu: "Salle des fêtes", inscriptionActive: false, ...extra });
      evs.push(e.id);
      return e;
    };
    await mk("Assemblée générale du hameau", 3, 18);
    const complet = await mk("Repas partagé (complet)", 6, 12, { inscriptionActive: true, placesMax: 2, listeAttenteActive: true, repondreAvant: inDays(5, 12) });
    await mk("Atelier compost au jardin", 12, 14);
    await mk("Concert de la chorale", 20, 20);
    await mk("Marché de printemps", 34, 9);
    await mk("Journée plantations", 41, 9);
    const annule = await mk("Sortie à la mer (annulée)", 8, 8);
    await must("annulation", call("POST", `/agenda/evenements/${annule.id}/annuler`, { cookie: cookies.camille, body: { motif: "Météo défavorable" } }));
    for (const who of ["camille", "marie", "paul"]) {
      await must(`réponse complet (${who})`, call("PUT", `/agenda/evenements/${complet.id}/reponse`, { cookie: cookies[who], body: { reponse: "VIENT", personnes: 1 } }));
    }
    const prop = await ev(cookies.paul, { titre: "Troc de plantes (proposé par un membre)", categorie: "FETE", startsAt: inDays(15, 15), lieu: "Place de l'église", inscriptionActive: false }, "evenements/propositions");
    pire22.evenements = { total: evs.length + 1, complet: complet.id, annule: annule.id, proposition: prop.id };

    const poll = (body) => must(`sondage ${body.question}`, call("POST", `${G}/sondages`, { cookie: cookies.camille, body }));
    const pNominatif = await poll({ question: "Quel jour pour le repas de printemps ?", format: "CHOIX", options: ["Samedi midi", "Dimanche midi", "Samedi soir", "Vendredi soir"], anonyme: false, dureeJours: 7 });
    const pAnonyme = await poll({ question: "Faut-il un second composteur ?", format: "CHOIX", options: ["Oui", "Non"], anonyme: true, dureeJours: 9 });
    const pDates = await poll({ question: "Quelle date pour la journée plantations ?", format: "DATES", dates: [inDays(20, 10), inDays(21, 10), inDays(27, 10)].map((startsAt) => ({ startsAt })), dureeJours: 12 });
    const pFini = await poll({ question: "Faut-il changer l'heure du marché ?", format: "CHOIX", options: ["Oui", "Non", "Peu importe"], anonyme: false, dureeJours: 5 });
    const pFiniDetail = await must("lire sondage fini", call("GET", `/sondages/${pFini.id}`, { cookie: cookies.camille }));
    for (const [who, i] of [["camille", 0], ["marie", 1], ["paul", 0]]) {
      await must(`réponse sondage fini (${who})`, call("PUT", `/sondages/${pFini.id}/reponse`, { cookie: cookies[who], body: { reponses: [{ optionId: pFiniDetail.options[i].id }] } }));
    }
    await must("clôture sondage", call("POST", `/sondages/${pFini.id}/cloturer`, { cookie: cookies.camille, body: {} }));
    const pNomDetail = await must("lire nominatif", call("GET", `/sondages/${pNominatif.id}`, { cookie: cookies.camille }));
    await must("réponse nominatif (camille)", call("PUT", `/sondages/${pNominatif.id}/reponse`, { cookie: cookies.camille, body: { reponses: [{ optionId: pNomDetail.options[0].id }] } }));
    pire22.sondages = { nominatif: pNominatif.id, anonyme: pAnonyme.id, dates: pDates.id, termine: pFini.id };

    // Modération : 5 signalements ouverts (raisons d'un sujet en débat), 3 sanctions dont une contestée, journal.
    const pModere = await sujet(pFete, "Fleurir les pieds d'arbres", "Des fleurs vivaces au pied des tilleuls.", "camille");
    await toDebat(pModere);
    const reported = [];
    for (const [i, who] of [[0, "paul"], [1, "nadia"], [2, "hugo"], [3, "marie"], [4, "paul"]]) {
      const a = await argument(pModere, who, i % 2 ? "CONTRE" : "POUR", `Raison de test numéro ${i + 1} pour la modération.`);
      reported.push(a.id);
    }
    for (const [idx, id] of reported.entries()) {
      await must(`signalement ${idx + 1}`, call("POST", `/arguments/${id}/report`, { cookie: cookies[idx % 2 ? "marie" : "hugo"], body: { motif: ["INSULTE", "HORS_SUJET", "INFO_FAUSSE", "DONNEES_PERSO", "AUTRE"][idx], commentaire: "Signalement de test." } }));
    }
    const mem = await must("participants", call("GET", `${G}/participants`, { cookie: cookies.camille }));
    const uid = (n) => mem.find((m) => m.name === n)?.userId;
    const s1 = await must("sanction 1", call("POST", `${G}/moderation/sanctions`, { cookie: cookies.camille, body: { targetUserId: uid("Nadia Benali"), niveau: "AVERTISSEMENT", motif: "Ton trop vif dans un débat." } }));
    await must("sanction 2", call("POST", `${G}/moderation/sanctions`, { cookie: cookies.camille, body: { targetUserId: uid("Hugo Lambert"), niveau: "SUSPENSION", motif: "Messages répétés hors sujet.", dureeJours: 7 } }));
    await must("sanction 3", call("POST", `${G}/moderation/sanctions`, { cookie: cookies.camille, body: { targetUserId: uid("Marie Durand"), niveau: "AVERTISSEMENT", motif: "Rappel des règles du groupe." } }));
    await must("contestation", call("POST", `/moderation/sanctions/${s1.id}/contest`, { cookie: cookies.nadia, body: { commentaire: "Je ne pense pas avoir dépassé les limites." } }));
    pire22.moderation = { signalements: reported.length, sanctions: 3, contestee: s1.id, sujet: pModere.id };
    pire22.membres = { count: mem.length };
    await wait(1500);
  }

  const summary = {
    api: apiUrl,
    note: "Connexion : saisir l'adresse, puis le code écrit dans le journal de l'API (MAIL_DRIVER=console). Aucun e-mail réel.",
    users: Object.fromEntries(Object.entries(people).map(([k, p]) => [k, { email: p.address, name: p.name }])),
    groups: { montclair: group.id, comite: group2.id, jardin: group3.id, equipe: group4.id },
    projects: { fete: pFete, salle: pSalle, parcours: pParcours, clos: pAncien },
    sujets: { voteFinal: sVote.id, voteInteret: sInteret.id, debat: sDebat.id, debat2: sDebat2.id, propose: sPropose.id, debatRiche: sRiche.id, relecture: sRelecture.id, clos: sClos.id, valide: sValide.id, realisation: sReal.id, termine: sTermine.id, refuseAuVote: sRefuse.id },
    votesCreated,
    ...(Object.keys(pire22).length ? { pire22 } : {}),
    evenements: { apero: apero.id },
  };
  if (out) writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("ux-seed.mjs")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
