import { describe, expect, it } from "vitest";
import { defaultTab, parseSujetTab, sujetTabHref, tabAccessibleName, tabsFor } from "../src/lib/sujetTabs";
import { allowedKinds, buildContribRows, parseContribHref, parseContribType, selectedKind, type ContribContext } from "../src/lib/contribOptions";
import { compteRenduLine, compteRenduSectionTitle, deadlinePhrase, frenchPlurals, participationLine, splitDescription, stepLine } from "../src/lib/sujetView";
import { actionUrl, noticeKeepsFocus, successNotice } from "../src/lib/sujetActions";

describe("onglets du sujet", () => {
  it("onglet par défaut selon le statut", () => {
    expect(defaultTab("DEBAT")).toBe("debat");
    expect(defaultTab("REALISATION")).toBe("taches");
    expect(defaultTab("VOTE_FINAL")).toBe("resume");
    expect(defaultTab("VALIDE")).toBe("resume");
  });
  it("liste blanche : valeur inconnue ou onglet absent à ce statut = onglet par défaut", () => {
    expect(parseSujetTab("questions", "DEBAT")).toBe("questions");
    expect(parseSujetTab("n'importe quoi", "DEBAT")).toBe("debat");
    expect(parseSujetTab("taches", "DEBAT")).toBe("debat");
    expect(parseSujetTab("questions", "VOTE_FINAL")).toBe("resume");
    expect(parseSujetTab("__proto__", "DEBAT")).toBe("debat");
  });
  it("?voir= ouvre l'onglet Débat, sauf s'il n'est pas affiché", () => {
    expect(parseSujetTab(null, "RELECTURE", "pour")).toBe("debat");
    expect(parseSujetTab(null, "PROPOSE", "pour")).toBe("resume");
  });
  it("pas de barre à un onglet, Tâches aux étapes de réalisation", () => {
    expect(tabsFor("PROPOSE")).toEqual(["resume"]);
    expect(tabsFor("DEBAT")).toHaveLength(5);
    expect(tabsFor("REALISATION")).toContain("taches");
  });
  it("noms accessibles avec compteur", () => {
    expect(tabAccessibleName("debat", 9)).toBe("Débat 9 contributions");
    expect(tabAccessibleName("questions", 2)).toBe("Questions 2");
    // WCAG 2.5.3 : le nom accessible contient le texte visible (« Débat 9 »)
    expect(tabAccessibleName("debat", 9).startsWith("Débat 9")).toBe(true);
    expect(sujetTabHref("s1", "debat", { voir: "pour" })).toBe("/sujets/s1?onglet=debat&voir=pour");
  });
});

const ctx = (over: Partial<ContribContext>): ContribContext => ({ status: "DEBAT", active: true, role: "MEMBRE", isResponsable: false, projectClosed: false, ...over });

describe("droits d'ajout (lignes absentes, jamais grisées)", () => {
  it("débat : cinq lignes pour un membre actif", () => {
    expect(allowedKinds(ctx({}))).toEqual(["pour", "contre", "question", "probleme", "choix"]);
  });
  it("rien pour un membre non actif, un projet clos ou un autre statut", () => {
    expect(allowedKinds(ctx({ active: false }))).toEqual([]);
    expect(allowedKinds(ctx({ projectClosed: true }))).toEqual([]);
    expect(allowedKinds(ctx({ status: "VOTE_FINAL" }))).toEqual([]);
  });
  it("réalisation : tâche pour l'administrateur ou le responsable, responsable pour l'administrateur seul", () => {
    expect(allowedKinds(ctx({ status: "REALISATION", role: "ADMINISTRATEUR" }))).toEqual(["tache", "responsable"]);
    expect(allowedKinds(ctx({ status: "REALISATION", isResponsable: true }))).toEqual(["tache"]);
    expect(allowedKinds(ctx({ status: "REALISATION", role: "MODERATEUR" }))).toEqual(["tache"]); // spec E-3 et API : le modérateur crée une tâche (il ne désigne pas de responsable)
    expect(allowedKinds(ctx({ status: "REALISATION", role: "MEMBRE" }))).toEqual([]);
  });
  it("présélection par onglet et type en liste blanche", () => {
    const kinds = allowedKinds(ctx({}));
    expect(selectedKind(kinds, null, "questions")).toBe("question");
    expect(selectedKind(kinds, null, "debat")).toBeNull();
    expect(selectedKind(kinds, "tache", null)).toBeNull();
    expect(parseContribType("x")).toBeNull();
    expect(buildContribRows("s1", kinds, "debat")[0]?.href).toBe("/sujets/s1/ajouter?onglet=debat&type=pour");
    expect(parseContribHref("/sujets/s1/ajouter?type=pour")).toEqual({ sujetId: "s1" });
    expect(parseContribHref("/ajouter")).toBeNull();
  });
  it("libellés sans le mot Argument, 4 mots au plus", () => {
    for (const row of buildContribRows("s", ["pour", "contre", "question", "probleme", "choix", "tache", "responsable"], null)) {
      expect(row.label).not.toMatch(/argument/i);
      expect(row.label.split(" ").length).toBeLessThanOrEqual(4);
    }
  });
});

describe("textes du sujet et du vote", () => {
  it("accord de la participation", () => {
    expect(participationLine(0)).toBe("Personne n'a encore voté.");
    expect(participationLine(1)).toBe("1 personne a voté.");
    expect(participationLine(14)).toBe("14 personnes ont voté.");
  });
  it("échéance jamais inventée", () => {
    expect(deadlinePhrase(null, new Date())).toBeNull();
    const now = new Date("2026-11-08T10:00:00Z");
    expect(deadlinePhrase("2026-11-09T17:00:00Z", now)?.chip).toBe("Se termine demain à 18 h");
  });
  it("lire la suite coupe au mot entier sans dupliquer", () => {
    const text = "mot ".repeat(100).trim();
    const { head, rest } = splitDescription(text, 280);
    expect(head + rest).toBe(text);
    expect(head.length).toBeGreaterThanOrEqual(280);
    expect(splitDescription("court").rest).toBe("");
  });
  it("ligne d'étape sans numéro pour un refus", () => {
    const base = { status: "REFUSE", voteInteretDeadlineAt: null, debatDeadlineAt: null, relectureDeadline: null, voteFinalDeadline: null } as never;
    expect(stepLine(base, new Date())).toBe("Refusé");
  });
  it("actions conservent l'onglet ; succès sans valeur de vote", () => {
    expect(actionUrl("avis", "debat", "pour")).toBe("?/avis&onglet=debat&voir=pour");
    expect(successNotice({ voted: true })).toBe("Votre réponse est enregistrée.");
    expect(successNotice({ error: "x", voted: true })).toBeNull();
  });
});

describe("français : prépositions contractées", () => {
  it("« jusqu'au 16 novembre », jamais « jusqu'à le »", () => {
    const now = new Date("2026-11-09T10:00:00Z");
    const far = deadlinePhrase("2026-11-16T08:53:00Z", now);
    expect(far?.upTo).toMatch(/^jusqu'au 16 novembre à /);
    expect(deadlinePhrase("2026-11-10T17:00:00Z", now)?.upTo).toMatch(/^jusqu'à demain à /);
    expect(deadlinePhrase("2026-11-09T17:00:00Z", now)?.upTo).toMatch(/^jusqu'à aujourd'hui à /);
    expect(deadlinePhrase("2026-11-01T17:00:00Z", now)?.upTo).toBe("jusqu'à l'échéance");
  });
  it("aucun texte des pages du sujet ne contient « à le », « de le », « à les », « de les »", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const roots = [path.resolve(__dirname, "../src/routes/sujets"), path.resolve(__dirname, "../src/lib/components"), path.resolve(__dirname, "../src/lib")];
    const files: string[] = [];
    const walk = (d: string, deep: boolean) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) {
          if (deep) walk(f, true);
        } else if (/\.(svelte|ts)$/.test(e.name)) files.push(f);
      }
    };
    walk(roots[0], true);
    walk(roots[1], false);
    walk(roots[2], false);
    const bad: string[] = [];
    for (const f of files) {
      for (const [i, line] of fs.readFileSync(f, "utf8").split("\n").entries()) {
        if (/^\s*(\/\/|\*|\/\*|<!--)/.test(line)) continue;
        if (/(^|[^\w])(à|de|À|De) (le|les) [a-zàéèêîôû]/.test(line) && /["'`>]/.test(line)) bad.push(`${path.basename(f)}:${i + 1}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe("frenchPlurals (lignes générées du compte rendu)", () => {
  it("accorde selon le dernier nombre, sans toucher au texte des membres", () => {
    expect(frenchPlurals("1 raison(s) pour, 3 raison(s) contre, 0 point(s) d'accord validé(s).")).toBe("1 raison pour, 3 raisons contre, 0 point d'accord validé.");
    expect(frenchPlurals("5 participant(s) distinct(s) au débat.")).toBe("5 participants distincts au débat.");
    expect(frenchPlurals("2/4 question(s) traitée(s)")).toBe("2/4 questions traitées");
    expect(frenchPlurals("« 12 mots(s) bizarres » — 2 d'accord, 1 pas d'accord.")).toBe("« 12 mots(s) bizarres » — 2 d'accord, 1 pas d'accord.");
    expect(frenchPlurals("2 Oui, 1 Non (3 votant(s)).")).toBe("2 Oui, 1 Non (3 votants).");
  });
});

describe("compteRenduLine / compteRenduSectionTitle", () => {
  it("décompte entre parenthèses, pluriels accordés, texte des membres intact", () => {
    expect(compteRenduLine("« On y verra clair. » — 10 d'accord, 1 pas d'accord.")).toBe("« On y verra clair. » (10 d'accord, 1 pas d'accord)");
    expect(compteRenduLine("« A. » — 3 d'accord, 0 pas d'accord.")).toBe("« A. » (3 d'accord)");
    expect(compteRenduLine("« A. » — 0 d'accord, 2 pas d'accord.")).toBe("« A. » (2 pas d'accord)");
    expect(compteRenduLine("« A. » — 0 d'accord, 0 pas d'accord.")).toBe("« A. » (aucune réaction)");
    expect(compteRenduLine("2 participant(s) distinct(s) au débat.")).toBe("2 participants distincts au débat.");
    expect(compteRenduSectionTitle("propositionVote", "Ce qui sera soumis au vote final")).toBe("À soumettre au vote");
    expect(compteRenduSectionTitle("leSujet", "Le sujet")).toBe("Le sujet");
  });
});

describe("focus des confirmations", () => {
  it("D'accord, avis et vote d'intérêt : message annoncé sans prendre le focus ; les autres actions le prennent", () => {
    expect(noticeKeepsFocus({ reacted: true })).toBe(true);
    expect(noticeKeepsFocus({ avisGiven: true })).toBe(true);
    expect(noticeKeepsFocus({ voted: true })).toBe(true);
    expect(noticeKeepsFocus({ validated: true })).toBe(false);
    expect(noticeKeepsFocus({ opened: true })).toBe(false);
    expect(noticeKeepsFocus(null)).toBe(false);
  });
});

describe("titre de la page du sujet (source)", () => {
  it("le <title> contient le nom de l'onglet affiché (annonce du changement de vue)", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(path.resolve(__dirname, "../src/routes/sujets/[sujetId]/+page.svelte"), "utf8");
    expect(src).toMatch(/<title>[^<]*TAB_LABELS\[data\.tab\][^<]*<\/title>/);
  });
});
