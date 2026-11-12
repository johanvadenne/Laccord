import { describe, expect, it } from "vitest";
import { applyRetraitToContenu, buildCompteRenduContenu, type BuildCompteRenduInput } from "../src/domain/compteRenduLifecycle";

function minimalInput(overrides: Partial<BuildCompteRenduInput> = {}): BuildCompteRenduInput {
  return {
    sujetTitle: "Rénover la place du village",
    sujetDescription: "Faut-il rénover la place centrale ?",
    voteInteret: { participantCount: 12, breakdown: { oui: 10, non: 2 } },
    avisBreakdown: { pour: 8, contre: 3, sansAvis: 1 },
    participantsCount: 15,
    pointsAccord: [],
    argumentsPour: [],
    argumentsContre: [],
    questions: [],
    problemes: [],
    choix: [],
    ...overrides,
  };
}

describe("buildCompteRenduContenu — reprend des données déjà calculées, sans recalculer un seuil", () => {
  it("builds a 3-line 'en bref' summary", () => {
    const contenu = buildCompteRenduContenu(minimalInput());
    expect(contenu.enBref).toHaveLength(3);
    expect(contenu.enBref[0]).toContain("Rénover la place du village");
  });

  it("reflects the real vote d'intérêt breakdown in the protected section", () => {
    const contenu = buildCompteRenduContenu(minimalInput());
    expect(contenu.sections.voteInteret.lignes[0]?.texte).toContain("10 Oui, 2 Non");
  });

  it("falls back to a clear message when the débat was opened directly (no vote d'intérêt)", () => {
    const contenu = buildCompteRenduContenu(minimalInput({ voteInteret: null }));
    expect(contenu.sections.voteInteret.lignes[0]?.texte).toMatch(/directement/);
  });

  it("lists every argument pour/contre with their reaction counts", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        argumentsPour: [{ id: "a1", text: "Plus de place pour les enfants", authorUserId: "u1", dAccordCount: 3, pasDAccordCount: 1 }],
        argumentsContre: [{ id: "a2", text: "Trop cher", authorUserId: "u2", dAccordCount: 2, pasDAccordCount: 0 }],
      }),
    );
    expect(contenu.sections.argumentsPour.lignes).toHaveLength(1);
    expect(contenu.sections.argumentsPour.lignes[0]?.cle).toBe("a1");
    expect(contenu.sections.argumentsContre.lignes[0]?.texte).toContain("Trop cher");
  });

  it("builds points d'accord lines from the already-validated/en-cours data (no recomputation)", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        pointsAccord: [
          {
            argumentId: "a1",
            argumentOrientation: "POUR",
            argumentText: "Plus de place pour les enfants",
            statut: "VALIDE",
            pour: { dAccord: 5, pasDAccord: 0 },
            contre: { dAccord: 1, pasDAccord: 0 },
          },
        ],
      }),
    );
    expect(contenu.sections.pointsAccord.lignes[0]?.texte).toContain("Validé");
  });

  it("derives points de désaccord from reacted arguments not already a point d'accord", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        argumentsPour: [{ id: "a1", text: "Controversé", authorUserId: "u1", dAccordCount: 2, pasDAccordCount: 4 }],
        pointsAccord: [],
      }),
    );
    expect(contenu.sections.pointsDesaccord.lignes[0]?.cle).toBe("a1");
  });

  it("gives a friendly placeholder when there is no disagreement at all", () => {
    const contenu = buildCompteRenduContenu(minimalInput());
    expect(contenu.sections.pointsDesaccord.lignes[0]?.texte).toMatch(/Aucun/);
  });

  // Régression pour feedback-001.md, Bug majeur #1 : un argument n'ayant reçu
  // aucune réaction contradictoire (que des D'accord, ou que des Pas
  // d'accord) n'est pas un désaccord — il n'a simplement pas (encore) suscité
  // l'autre type de réaction.
  it("does NOT list an argument with a single reaction of only one type as a point de désaccord", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        argumentsPour: [{ id: "a1", text: "Que des D'accord", authorUserId: "u1", dAccordCount: 1, pasDAccordCount: 0 }],
        argumentsContre: [{ id: "a2", text: "Que des Pas d'accord", authorUserId: "u2", dAccordCount: 0, pasDAccordCount: 1 }],
      }),
    );
    const cles = contenu.sections.pointsDesaccord.lignes.map((l) => l.cle);
    expect(cles).not.toContain("a1");
    expect(cles).not.toContain("a2");
    expect(contenu.sections.pointsDesaccord.lignes[0]?.texte).toMatch(/Aucun/);
  });

  it("does NOT list a near-unanimous argument (one isolated dissenting reaction) as a point de désaccord", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        argumentsPour: [{ id: "a1", text: "Quasi unanime", authorUserId: "u1", dAccordCount: 10, pasDAccordCount: 1 }],
      }),
    );
    const cles = contenu.sections.pointsDesaccord.lignes.map((l) => l.cle);
    expect(cles).not.toContain("a1");
  });

  it("lists an argument with a genuinely balanced contradiction (both types present, ratio ≥ 1/3) as a point de désaccord", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        argumentsPour: [{ id: "a1", text: "Clivant", authorUserId: "u1", dAccordCount: 3, pasDAccordCount: 1 }],
      }),
    );
    const cles = contenu.sections.pointsDesaccord.lignes.map((l) => l.cle);
    expect(cles).toContain("a1");
  });

  it("shows the minority position's percentage among expressed avis", () => {
    const contenu = buildCompteRenduContenu(minimalInput({ avisBreakdown: { pour: 8, contre: 2, sansAvis: 0 } }));
    expect(contenu.sections.positionsMinoritaires.lignes[0]?.texte).toContain("20 %");
  });

  it("lists closed questions with their retained response text", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        questions: [{ id: "q1", title: "Quel budget ?", status: "REPONDUE", retainedResponseText: "50 000 euros", closureComment: null }],
      }),
    );
    expect(contenu.sections.questionsReponses.lignes[0]?.texte).toContain("50 000 euros");
  });

  it("lists resolved problèmes with their retained solution title", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        problemes: [{ id: "p1", title: "Accès handicapés", status: "RESOLU", retainedSolutionTitle: "Rampe d'accès", closureComment: null }],
      }),
    );
    expect(contenu.sections.problemesSolutions.lignes[0]?.texte).toContain("Rampe d'accès");
  });

  it("lists tranché choix with their retained option label", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({
        choix: [{ id: "c1", title: "Quel revêtement ?", status: "OPTION_RETENUE", retainedOptionLabel: "Pavés" }],
      }),
    );
    expect(contenu.sections.choixTranches.lignes[0]?.texte).toContain("Pavés");
  });
});

describe("applyRetraitToContenu (R-830/831)", () => {
  it("marks the targeted line as retiré, readable as text, without removing it", () => {
    const contenu = buildCompteRenduContenu(
      minimalInput({ argumentsPour: [{ id: "a1", text: "Une raison", authorUserId: "u1", dAccordCount: 0, pasDAccordCount: 0 }] }),
    );
    const updated = applyRetraitToContenu(contenu, "argumentsPour", "a1");
    expect(updated.sections.argumentsPour.lignes[0]?.texte).toMatch(/^\[Retiré\]/);
    expect(updated.sections.argumentsPour.lignes).toHaveLength(1);
  });
});
