import { describe, expect, it } from "vitest";
import { renderTitre } from "../src/domain/notificationLifecycle";

describe("titres des notifications de sondage", () => {
  it("annonce un sondage indicatif avec sa question", () => {
    expect(renderTitre("SONDAGE_PUBLIE", null, { sondageQuestion: "Quel thème ?" })).toBe("Sondage indicatif : Quel thème ?");
  });

  it("rappel avant la clôture", () => {
    expect(renderTitre("SONDAGE_RAPPEL", null, { sondageQuestion: "Quel thème ?" })).toBe("Dernières heures pour répondre au sondage : Quel thème ?");
  });

  it("résultats disponibles : jamais le détail des réponses dans le titre", () => {
    expect(renderTitre("SONDAGE_RESULTATS", null, { sondageQuestion: "Quel thème ?" })).toBe("Les résultats du sondage sont disponibles : Quel thème ?");
  });

  it("question absente : texte neutre", () => {
    expect(renderTitre("SONDAGE_PUBLIE", null, {})).toBe("Sondage indicatif : nouveau sondage");
  });
});
