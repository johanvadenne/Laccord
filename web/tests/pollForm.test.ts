import { describe, expect, it } from "vitest";
import { defaultPollValues, readPollFormValues, toCreateBody, validatePollValues, type PollFormValues } from "../src/lib/pollForm";

function form(fields: Array<[string, string]>): FormData {
  const data = new FormData();
  for (const [k, v] of fields) data.append(k, v);
  return data;
}

const choix = (over: Partial<PollFormValues> = {}): PollFormValues => ({ ...defaultPollValues("CHOIX"), question: "Quel thème ?", options: ["A", "B", "", ""], ...over });
const dates = (over: Partial<PollFormValues> = {}): PollFormValues => ({
  ...defaultPollValues("DATES"),
  question: "Quand ?",
  dates: [{ debut: "2026-11-14T18:00", fin: "" }, { debut: "2026-11-15T18:00", fin: "" }, { debut: "", fin: "" }],
  ...over,
});

describe("valeurs par defaut", () => {
  it("question a choix : anonyme, resultats a la fin, 4 champs de reponse", () => {
    expect(defaultPollValues("CHOIX")).toMatchObject({ format: "CHOIX", anonyme: true, resultatsApresReponse: false, multiple: false, dureeJours: "" });
    expect(defaultPollValues("CHOIX").options).toHaveLength(4);
  });

  it("dates : nominatif, resultats apres reponse", () => {
    expect(defaultPollValues("DATES")).toMatchObject({ format: "DATES", anonyme: false, resultatsApresReponse: true });
  });
});

describe("lecture du formulaire", () => {
  it("lit les champs repetes dans l'ordre et les modes", () => {
    const values = readPollFormValues(
      form([
        ["question", " Quel thème ? "],
        ["format", "CHOIX"],
        ["option", "A"],
        ["option", "B"],
        ["option", ""],
        ["multiple", "on"],
        ["anonymat", "NOMINATIF"],
        ["visibilite", "APRES"],
        ["dureeJours", "5"],
        ["projectId", "p1"],
      ]),
    );
    expect(values).toMatchObject({ question: " Quel thème ? ", format: "CHOIX", options: ["A", "B", ""], multiple: true, anonyme: false, resultatsApresReponse: true, dureeJours: "5", projectId: "p1" });
  });

  it("lit les dates par paires debut / fin", () => {
    const values = readPollFormValues(form([["format", "DATES"], ["dateDebut", "2026-11-14T18:00"], ["dateFin", ""], ["dateDebut", "2026-11-15T18:00"], ["dateFin", "2026-11-15T20:00"]]));
    expect(values.dates).toEqual([{ debut: "2026-11-14T18:00", fin: "" }, { debut: "2026-11-15T18:00", fin: "2026-11-15T20:00" }]);
  });

  it("un format ou un mode inconnu retombe sur les valeurs par defaut du format", () => {
    const values = readPollFormValues(form([["format", "X"], ["anonymat", "???"]]));
    expect(values.format).toBe("CHOIX");
    expect(values.anonyme).toBe(true);
  });
});

describe("validation locale (messages lisibles, avant l'API)", () => {
  it("accepte un sondage a choix et un sondage de dates", () => {
    expect(validatePollValues(choix())).toBeNull();
    expect(validatePollValues(dates())).toBeNull();
  });

  it.each([
    ["question vide", choix({ question: "  " }), "La question est obligatoire."],
    ["question trop longue", choix({ question: "x".repeat(201) }), "La question est limitée à 200 caractères."],
    ["caractere interdit", choix({ question: "a\u0000b" }), "La question contient un caractère non autorisé."],
    ["moins de 2 reponses", choix({ options: ["A", "", "", ""] }), "Proposez au moins 2 réponses."],
    ["plus de 10 reponses", choix({ options: Array.from({ length: 11 }, (_, i) => `R${i}`) }), "Un sondage propose 10 réponses au plus."],
    ["doublon", choix({ options: ["Western", "western ", "", ""] }), "La réponse « western » est proposée plusieurs fois."],
    ["reponse trop longue", choix({ options: ["A", "x".repeat(101), "", ""] }), "Une réponse est limitée à 100 caractères."],
    ["duree invalide", choix({ dureeJours: "0" }), "La durée doit être un nombre entier de jours entre 1 et 90."],
    ["duree decimale", choix({ dureeJours: "1,5" }), "La durée doit être un nombre entier de jours entre 1 et 90."],
    ["anonyme + apres reponse", choix({ anonyme: true, resultatsApresReponse: true }), "Un sondage anonyme n'affiche ses résultats qu'à la fin."],
  ])("refuse : %s", (_name, values, message) => {
    expect(validatePollValues(values)).toBe(message);
  });

  it("dates : moins de 2, date invalide, fin avant le debut, doublon, heure inexistante", () => {
    expect(validatePollValues(dates({ dates: [{ debut: "2026-11-14T18:00", fin: "" }] }))).toBe("Proposez au moins 2 dates.");
    expect(validatePollValues(dates({ dates: [{ debut: "2026-11-14T18:00", fin: "" }, { debut: "pas une date", fin: "" }] }))).toBe("La date 2 n'est pas valide : choisissez une date et une heure.");
    expect(validatePollValues(dates({ dates: [{ debut: "2026-11-14T18:00", fin: "2026-11-14T17:00" }, { debut: "2026-11-15T18:00", fin: "" }] }))).toBe("La fin de la date 1 doit être après son début.");
    expect(validatePollValues(dates({ dates: [{ debut: "2026-11-14T18:00", fin: "" }, { debut: "2026-11-14T18:00", fin: "" }] }))).toBe("Deux dates proposées sont identiques.");
    expect(validatePollValues(dates({ dates: [{ debut: "2027-03-28T02:30", fin: "" }, { debut: "2027-03-29T18:00", fin: "" }] }))).toBe(
      "L'heure de la date 1 n'existe pas ce jour-là (passage à l'heure d'été : on passe de 2 h à 3 h). Choisissez une autre heure.",
    );
    expect(validatePollValues(dates({ multiple: true }))).toBe("Un sondage de dates n'a pas de réponses multiples.");
  });
});

describe("corps de requete", () => {
  it("question a choix : reponses rognees, vides ignorees, anonymat et visibilite", () => {
    const built = toCreateBody(choix({ options: [" A ", "B", "", ""], multiple: true, dureeJours: "7", projectId: "p1" }));
    expect(built).toEqual({
      ok: true,
      body: { question: "Quel thème ?", format: "CHOIX", options: ["A", "B"], multiple: true, anonyme: true, resultatsApresReponse: false, dureeJours: 7, projectId: "p1" },
    });
  });

  it("sans duree ni projet : la duree du groupe et tout le groupe", () => {
    const built = toCreateBody(choix());
    expect(built.ok && built.body.dureeJours).toBeUndefined();
    expect(built.ok && built.body.projectId).toBeNull();
  });

  it("dates : instants UTC calcules depuis l'heure de Paris (ete et hiver)", () => {
    const built = toCreateBody(dates({ dates: [{ debut: "2026-11-14T18:00", fin: "2026-11-14T20:30" }, { debut: "2026-07-14T18:00", fin: "" }, { debut: "", fin: "" }] }));
    expect(built.ok && built.body.dates).toEqual([
      { startsAt: "2026-11-14T17:00:00.000Z", endsAt: "2026-11-14T19:30:00.000Z" },
      { startsAt: "2026-07-14T16:00:00.000Z", endsAt: null },
    ]);
    expect(built.ok && built.body.multiple).toBe(false);
  });

  it("renvoie l'erreur de validation", () => {
    expect(toCreateBody(choix({ question: "" }))).toEqual({ ok: false, error: "La question est obligatoire." });
  });
});
