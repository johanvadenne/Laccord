import { describe, expect, it } from "vitest";
import {
  GROUPING_WINDOW_MS,
  isGroupable,
  renderTitre,
  resolveActorLabel,
  resolveEffectiveCanalEmail,
  shouldSendEmail,
} from "../src/domain/notificationLifecycle";

describe("isGroupable (R-1610/1611)", () => {
  it("regroupe une notification non lue créée il y a moins d'une heure", () => {
    const now = new Date("2026-10-14T12:00:00Z");
    const createdAt = new Date(now.getTime() - 30 * 60 * 1000);
    expect(isGroupable({ luAt: null, createdAt }, now)).toBe(true);
  });

  it("ne regroupe pas une notification créée il y a une heure ou plus", () => {
    const now = new Date("2026-10-14T12:00:00Z");
    const createdAt = new Date(now.getTime() - GROUPING_WINDOW_MS);
    expect(isGroupable({ luAt: null, createdAt }, now)).toBe(false);
  });

  it("ne regroupe jamais une notification déjà lue, même récente", () => {
    const now = new Date("2026-10-14T12:00:00Z");
    const createdAt = new Date(now.getTime() - 1000);
    expect(isGroupable({ luAt: new Date(now.getTime() - 500), createdAt }, now)).toBe(false);
  });
});

describe("resolveEffectiveCanalEmail (R-1613)", () => {
  it("DEFAUT retombe sur la préférence générale", () => {
    expect(resolveEffectiveCanalEmail("TOUTES", "DEFAUT")).toBe("TOUTES");
    expect(resolveEffectiveCanalEmail("AUCUNE", "DEFAUT")).toBe("AUCUNE");
    expect(resolveEffectiveCanalEmail("IMPORTANTES", "DEFAUT")).toBe("IMPORTANTES");
  });

  it("IMPORTANTES/AUCUNE priment pour ce groupe précis", () => {
    expect(resolveEffectiveCanalEmail("TOUTES", "AUCUNE")).toBe("AUCUNE");
    expect(resolveEffectiveCanalEmail("AUCUNE", "IMPORTANTES")).toBe("IMPORTANTES");
  });
});

describe("shouldSendEmail (R-1613)", () => {
  it("TOUTES envoie toujours", () => {
    expect(shouldSendEmail("TOUTES", true)).toBe(true);
    expect(shouldSendEmail("TOUTES", false)).toBe(true);
  });

  it("IMPORTANTES envoie seulement si important", () => {
    expect(shouldSendEmail("IMPORTANTES", true)).toBe(true);
    expect(shouldSendEmail("IMPORTANTES", false)).toBe(false);
  });

  it("AUCUNE n'envoie jamais", () => {
    expect(shouldSendEmail("AUCUNE", true)).toBe(false);
    expect(shouldSendEmail("AUCUNE", false)).toBe(false);
  });
});

describe("resolveActorLabel (R-1622)", () => {
  it("renvoie le nom réel si l'acteur n'est pas anonyme", () => {
    expect(resolveActorLabel("Marie", false)).toBe("Marie");
  });

  it("renvoie « Un membre » si l'acteur est anonyme, même avec un nom connu", () => {
    expect(resolveActorLabel("Marie", true)).toBe("Un membre");
  });

  it("renvoie « Un membre » si aucun nom n'est disponible", () => {
    expect(resolveActorLabel(null, false)).toBe("Un membre");
  });
});

describe("renderTitre (R-1620/R-1622/R-1623)", () => {
  it("réponse à une contribution, qui/quoi/où en une phrase", () => {
    expect(renderTitre("REPONSE_CONTRIBUTION", "Marie", { sujetTitle: "Fermeture du parc" })).toBe(
      "Marie a répondu à votre contribution sur « Fermeture du parc ».",
    );
  });

  it("réponse groupée (R-1610/1611) pluralise sans révéler qui exactement", () => {
    expect(renderTitre("REPONSE_CONTRIBUTION", "Marie", { sujetTitle: "Fermeture du parc" }, 3)).toBe(
      "3 nouvelles réponses à votre contribution sur « Fermeture du parc ».",
    );
  });

  it("mode anonyme : jamais le nom réel dans le titre", () => {
    const label = resolveActorLabel("Marie", true);
    expect(renderTitre("REPONSE_CONTRIBUTION", label, { sujetTitle: "Fermeture du parc" })).not.toContain("Marie");
    expect(renderTitre("REPONSE_CONTRIBUTION", label, { sujetTitle: "Fermeture du parc" })).toContain("Un membre");
  });

  it("vote final ouvert / résultats disponibles ne révèlent jamais le contenu d'un vote (R-1623)", () => {
    const voteOuvert = renderTitre("VOTE_FINAL_OUVERT", null, { sujetTitle: "Fermeture du parc" });
    const resultats = renderTitre("RESULTATS_DISPONIBLES", null, { sujetTitle: "Fermeture du parc" });
    for (const titre of [voteOuvert, resultats]) {
      expect(titre.toLowerCase()).not.toMatch(/abstention|a voté|votant|majorité|voix/);
    }
  });

  it("sanction appliquée porte le motif, sans jamais nommer l'acteur (l'administrateur)", () => {
    const titre = renderTitre("SANCTION_APPLIQUEE", null, {
      groupName: "Village de Test",
      niveau: "SUSPENSION",
      motif: "Propos insultants répétés",
    });
    expect(titre).toContain("une suspension");
    expect(titre).toContain("Propos insultants répétés");
  });

  it("contenu masqué porte le motif", () => {
    const titre = renderTitre("CONTENU_MASQUE", null, { motif: "Hors sujet" });
    expect(titre).toContain("masquée");
    expect(titre).toContain("Hors sujet");
  });
});
