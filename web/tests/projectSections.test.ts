import { describe, expect, it } from "vitest";
import type { SujetResponse } from "@laccord/api/contract";
import { describeRemaining, groupSujetsByStage, regroupForProject, sujetChip } from "../src/lib/projectSections";

const now = new Date("2026-10-15T10:00:00Z");

function sujet(id: string, status: SujetResponse["status"], over: Partial<SujetResponse> = {}): SujetResponse {
  return {
    id,
    projectId: "p1",
    groupId: "g1",
    title: `Sujet ${id}`,
    description: "d",
    authorUserId: "u",
    status,
    voteInteretOuvertAt: null,
    voteInteretDeadlineAt: null,
    debatOuvertAt: null,
    debatDeadlineAt: null,
    refusMotif: null,
    relectureDeadline: null,
    voteFinalOuvertAt: null,
    voteFinalDeadline: null,
    voteFinalProlongeAt: null,
    anonymatMode: null,
    projectClosedAt: null,
    createdAt: "2026-10-01T10:00:00Z",
    ...over,
  };
}

describe("groupSujetsByStage — sujets groupés par étape (fiche page projet, section 6)", () => {
  it("répartit chaque statut dans sa section, dans l'ordre du cycle de vie", () => {
    const sections = groupSujetsByStage(
      [
        sujet("1", "EN_ATTENTE_VALIDATION"),
        sujet("2", "VOTE_INTERET"),
        sujet("3", "PROPOSE"),
        sujet("4", "DEBAT"),
        sujet("5", "RELECTURE"),
        sujet("6", "VOTE_FINAL"),
        sujet("7", "VALIDE"),
        sujet("8", "REALISATION"),
        sujet("9", "TERMINE"),
        sujet("10", "PAS_RETENU"),
        sujet("11", "REFUSE"),
        sujet("12", "REFUSE_AU_VOTE"),
      ],
      now,
    );
    expect(sections.map((s) => [s.key, s.sujets.map((x) => x.id)])).toEqual([
      ["a-valider", ["1"]],
      ["vote-interet", ["2", "3"]],
      ["debat", ["4"]],
      ["relecture", ["5"]],
      ["vote-final", ["6"]],
      ["realisation", ["7", "8"]],
      ["termines", ["9", "10", "11", "12"]],
    ]);
  });

  it("R-430 : une section vide n'est pas affichée", () => {
    const sections = groupSujetsByStage([sujet("1", "DEBAT")], now);
    expect(sections.map((s) => s.key)).toEqual(["debat"]);
  });

  it("R-431 : la section « Terminés » est repliée par défaut, les autres dépliées ; chaque sujet terminé porte une icône et un mot", () => {
    const sections = groupSujetsByStage([sujet("1", "DEBAT"), sujet("2", "TERMINE"), sujet("3", "PAS_RETENU"), sujet("4", "REFUSE")], now);
    expect(sections.find((s) => s.key === "debat")!.collapsed).toBe(false);
    const termines = sections.find((s) => s.key === "termines")!;
    expect(termines.collapsed).toBe(true);
    expect(termines.sujets.map((x) => x.outcome)).toEqual([
      { word: "Réalisé", icon: "✓" },
      { word: "Non retenu", icon: "–" },
      { word: "Refusé", icon: "✕" },
    ]);
  });

  it("R-432 : dans une section, l'échéance la plus proche d'abord, puis la plus récente", () => {
    const sections = groupSujetsByStage(
      [
        sujet("tard", "DEBAT", { debatDeadlineAt: "2026-10-30T10:00:00Z", createdAt: "2026-10-02T10:00:00Z" }),
        sujet("tot", "DEBAT", { debatDeadlineAt: "2026-10-17T10:00:00Z", createdAt: "2026-10-01T10:00:00Z" }),
        sujet("sans", "DEBAT", { createdAt: "2026-10-10T10:00:00Z" }),
        sujet("sans-ancien", "DEBAT", { createdAt: "2026-10-03T10:00:00Z" }),
      ],
      now,
    );
    expect(sections[0]!.sujets.map((s) => s.id)).toEqual(["tot", "tard", "sans", "sans-ancien"]);
  });

  it("indique l'étape courante de la frise (sur 6 étapes) et l'information de temps restant", () => {
    const sections = groupSujetsByStage(
      [sujet("1", "DEBAT", { debatDeadlineAt: "2026-10-20T10:00:00Z" }), sujet("2", "VOTE_FINAL", { voteFinalDeadline: "2026-10-16T10:00:00Z" })],
      now,
    );
    const debat = sections.find((s) => s.key === "debat")!.sujets[0]!;
    expect(debat.step).toEqual({ current: 3, total: 6, label: "Débat" });
    expect(debat.info).toBe("encore 5 jours");
    const vote = sections.find((s) => s.key === "vote-final")!.sujets[0]!;
    expect(vote.step.current).toBe(5);
    expect(vote.info).toBe("se termine demain");
  });
});

describe("describeRemaining — temps restant (« encore 5 jours »)", () => {
  it("aujourd'hui, demain, N jours, échéance passée, absence d'échéance", () => {
    expect(describeRemaining("2026-10-15T20:00:00Z", now)).toBe("se termine aujourd'hui");
    expect(describeRemaining("2026-10-16T09:00:00Z", now)).toBe("se termine demain");
    expect(describeRemaining("2026-10-20T10:00:00Z", now)).toBe("encore 5 jours");
    expect(describeRemaining("2026-10-14T10:00:00Z", now)).toBe("échéance dépassée");
    expect(describeRemaining(null, now)).toBeNull();
  });
});

describe("regroupForProject — trois groupes au plus (tranche 19)", () => {
  const groups = (list: SujetResponse[], actions: Record<string, number> = {}) => regroupForProject(groupSujetsByStage(list, now), actions);

  it("À décider, En débat, Terminés (replié) : au plus trois groupes, mots existants", () => {
    const result = groups([sujet("1", "VOTE_FINAL"), sujet("2", "DEBAT"), sujet("3", "TERMINE"), sujet("4", "EN_ATTENTE_VALIDATION"), sujet("5", "RELECTURE")]);
    expect(result.map((g) => g.title)).toEqual(["À décider", "En débat", "Terminés"]);
    expect(result.map((g) => g.collapsed)).toEqual([false, false, true]);
    expect(result[0]!.sujets.map((s) => s.id).sort()).toEqual(["1", "4"]);
    expect(result[1]!.sujets.map((s) => s.id).sort()).toEqual(["2", "5"]);
  });

  it("un groupe vide n'existe pas ; sans sujet, aucun groupe", () => {
    expect(groups([sujet("1", "DEBAT")]).map((g) => g.key)).toEqual(["cours"]);
    expect(groups([])).toEqual([]);
  });

  it("le groupe du milieu s'appelle « En cours » dès qu'il contient une réalisation (le mot reste vrai)", () => {
    expect(groups([sujet("1", "DEBAT"), sujet("2", "REALISATION")])[0]!.title).toBe("En cours");
    expect(groups([sujet("1", "VALIDE")])[0]!.title).toBe("En cours");
  });

  it("les sujets avec une action attendue passent d'abord dans leur groupe", () => {
    const result = groups([sujet("a", "DEBAT"), sujet("b", "DEBAT"), sujet("c", "DEBAT")], { c: 1 });
    expect(result[0]!.sujets[0]!.id).toBe("c");
    expect(result[0]!.sujets.map((s) => s.id).slice(1).sort()).toEqual(["a", "b"]);
  });

  it("« Terminés » regroupe validés réalisés, refusés et non retenus, avec leur issue", () => {
    const result = groups([sujet("1", "TERMINE"), sujet("2", "REFUSE"), sujet("3", "PAS_RETENU"), sujet("4", "REFUSE_AU_VOTE")]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ key: "termines", collapsed: true });
    expect(result[0]!.sujets).toHaveLength(4);
    expect(result[0]!.sujets.every((s) => s.outcome)).toBe(true);
  });
});

describe("sujetChip — icône et mot, jamais la couleur seule", () => {
  const labels = { DEBAT: "Débat", TERMINE: "Terminé", REFUSE: "Refusé", VOTE_FINAL: "Vote final" };
  it("chaque état porte un mot et une icône", () => {
    expect(sujetChip("DEBAT", labels)).toMatchObject({ label: "Débat", icon: "info" });
    expect(sujetChip("VOTE_FINAL", labels)).toMatchObject({ label: "Vote final", icon: "alert", tone: "action" });
    expect(sujetChip("TERMINE", labels)).toMatchObject({ icon: "circle-check", tone: "ok" });
    expect(sujetChip("REFUSE", labels)).toMatchObject({ icon: "x" });
  });
});
