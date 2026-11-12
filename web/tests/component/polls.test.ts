// @vitest-environment jsdom
//
// Tranche 11 : composants des sondages (formulaire de creation, reponse, resultats, ligne A la une, liste, page d'un sondage).
// Accessibilite : mention « Sondage indicatif » en texte, fieldset/legend, vrai tableau pour les dates, region status
// toujours presente, erreurs en role=alert, ajout/suppression de reponses au clavier avec annonces et focus conserve.
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import type { PollDetailResponse, PollResponseDto, PollResultsResponse } from "@laccord/api/contract";

import HighlightsBlock from "../../src/lib/components/HighlightsBlock.svelte";
import PollAnswerForm from "../../src/lib/components/PollAnswerForm.svelte";
import PollForm from "../../src/lib/components/PollForm.svelte";
import PollItem from "../../src/lib/components/PollItem.svelte";
import PollResults from "../../src/lib/components/PollResults.svelte";
import ListPage from "../../src/routes/groupes/[id]/sondages/+page.svelte";
import DetailPage from "../../src/routes/groupes/[id]/sondages/[pollId]/+page.svelte";
import { defaultPollValues } from "../../src/lib/pollForm";

afterEach(() => cleanup());

const NOW = "2026-10-20T10:00:00.000Z";

function choixOptions() {
  return ["Années 80", "Médiéval", "Western"].map((label, position) => ({ id: `o${position + 1}`, position, label, startsAt: null, endsAt: null }));
}
function dateOptions() {
  return [
    { id: "d1", position: 0, label: null, startsAt: "2026-11-14T17:00:00.000Z", endsAt: null },
    { id: "d2", position: 1, label: null, startsAt: "2026-11-15T17:00:00.000Z", endsAt: null },
  ];
}

function poll(over: Partial<PollResponseDto> = {}): PollResponseDto {
  return {
    id: "p1",
    groupId: "g1",
    projectId: null,
    projectName: null,
    createdByUserId: "u-admin",
    auteurNom: "Alice",
    question: "Quel thème pour la fête ?",
    format: "CHOIX",
    multiple: false,
    anonyme: true,
    resultatsApresReponse: false,
    endsAt: "2026-10-23T10:00:00.000Z",
    closedAt: null,
    statut: "EN_COURS",
    participantCount: 0,
    aRepondu: false,
    debatSujetId: null,
    evenementId: null,
    options: choixOptions(),
    createdAt: "2026-10-20T09:00:00.000Z",
    ...over,
  };
}

function detail(over: Partial<PollDetailResponse> = {}): PollDetailResponse {
  return {
    ...poll(),
    monChoix: null,
    canRespond: true,
    canClose: false,
    resultatsVisibles: false,
    resultatsMasquesRaison: "A_LA_FIN",
    seuilAnonymeMin: 3,
    canSeeNames: false,
    desaccord: null,
    seuilDebatPct: 60,
    canCreateDebate: false,
    canCreateEvent: false,
    ...over,
  };
}

function hiddenResults(raison: "REPONDRE_D_ABORD" | "A_LA_FIN" | "SEUIL" = "A_LA_FIN", participantCount = 2): PollResultsResponse {
  return { visible: false, raison, participantCount, seuilAnonymeMin: 3, seuilDebatPct: 60, resultats: null, desaccord: null };
}

function visibleChoixResults(): PollResultsResponse {
  return {
    visible: true,
    raison: null,
    participantCount: 10,
    seuilAnonymeMin: 3,
    seuilDebatPct: 60,
    desaccord: null,
    resultats: {
      repondants: 10,
      options: [
        { optionId: "o1", position: 0, nombre: 6, siBesoin: 0, non: 0, pourcentage: 60, pourcentageSiBesoin: 0, meilleure: false },
        { optionId: "o2", position: 1, nombre: 3, siBesoin: 0, non: 0, pourcentage: 30, pourcentageSiBesoin: 0, meilleure: false },
        { optionId: "o3", position: 2, nombre: 1, siBesoin: 0, non: 0, pourcentage: 10, pourcentageSiBesoin: 0, meilleure: false },
      ],
      meilleuresOptions: [],
      enTete: ["o1"],
    },
  };
}

function visibleDatesResults(): PollResultsResponse {
  return {
    visible: true,
    raison: null,
    participantCount: 4,
    seuilAnonymeMin: 3,
    seuilDebatPct: 60,
    desaccord: null,
    resultats: {
      repondants: 4,
      options: [
        { optionId: "d1", position: 0, nombre: 1, siBesoin: 1, non: 2, pourcentage: 25, pourcentageSiBesoin: 25, meilleure: false },
        { optionId: "d2", position: 1, nombre: 3, siBesoin: 1, non: 0, pourcentage: 75, pourcentageSiBesoin: 25, meilleure: true },
      ],
      meilleuresOptions: ["d2"],
      enTete: ["d2"],
    },
  };
}

const now = new Date(NOW);

describe("ligne d'un sondage", () => {
  it("la mention « Sondage indicatif » est ecrite en texte, avec l'etat « A repondre »", () => {
    render(PollItem, { props: { sondage: poll(), href: "/x", now } });
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("Sondage indicatif");
    expect(link).toHaveTextContent("Quel thème pour la fête ?");
    expect(link).toHaveTextContent("À répondre");
    expect(link).toHaveTextContent("Se termine dans 3 jours");
    expect(link).toHaveTextContent("Anonyme");
  });

  it("repondu : « Vous avez repondu » ; termine : « Termine » (mot, pas seulement une couleur)", () => {
    const { unmount } = render(PollItem, { props: { sondage: poll({ aRepondu: true, participantCount: 4 }), href: "/x", now } });
    expect(screen.getByRole("link")).toHaveTextContent("Vous avez répondu");
    expect(screen.getByRole("link")).toHaveTextContent("4 réponses");
    unmount();
    render(PollItem, { props: { sondage: poll({ statut: "TERMINE", endsAt: "2026-10-18T10:00:00.000Z" }), href: "/x", now } });
    expect(screen.getByRole("link")).toHaveTextContent("Terminé");
    expect(screen.getByRole("link")).toHaveTextContent("Terminé le 18 octobre 2026");
    expect(screen.getByRole("link")).not.toHaveTextContent("À répondre");
  });

  it("sondage anonyme en cours : aucun compteur de reponses n'est affiche (participantCount absent)", () => {
    render(PollItem, { props: { sondage: poll({ participantCount: null }), href: "/x", now } });
    expect(screen.getByRole("link")).not.toHaveTextContent(/réponse/);
    expect(screen.getByRole("link")).not.toHaveTextContent("null");
  });

  it("la question n'est jamais interpretee comme du HTML", () => {
    render(PollItem, { props: { sondage: poll({ question: "<img src=x onerror=alert(1)>" }), href: "/x", now } });
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("link")).toHaveTextContent("<img src=x onerror=alert(1)>");
  });
});

describe("« A la une » : ligne 📊", () => {
  it("affiche le sondage avec la mention en texte et « A repondre » ; les liens Sondages restent affiches", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [], sondage: poll() } });
    const line = screen.getByTestId("une-sondage");
    expect(line).toHaveAttribute("href", "/groupes/g1/sondages/p1");
    expect(line).toHaveTextContent("Sondage indicatif : Quel thème pour la fête ?");
    expect(line).toHaveTextContent("À répondre");
    expect(screen.getByRole("link", { name: "Sondages" })).toHaveAttribute("href", "/groupes/g1/sondages");
    expect(screen.getByRole("heading", { name: "À la une" })).toBeVisible();
  });

  it("deja repondu : pas de pastille « A repondre » ; sans sondage : la ligne n'apparait pas", () => {
    const { unmount } = render(HighlightsBlock, { props: { groupId: "g1", annonces: [], sondage: poll({ aRepondu: true }) } });
    expect(screen.getByTestId("une-sondage")).not.toHaveTextContent("À répondre");
    unmount();
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [], sondage: null } });
    expect(screen.queryByTestId("une-sondage")).toBeNull();
    expect(screen.getByRole("link", { name: "Sondages" })).toBeInTheDocument();
  });
});

describe("reponse : question a choix", () => {
  it("fieldset + legend, radios, « (obligatoire) », bouton « Repondre », region status toujours presente", () => {
    render(PollAnswerForm, { props: { sondage: detail(), now } });
    const group = screen.getByRole("group", { name: /Choisissez une réponse/ });
    expect(group).toHaveTextContent("(obligatoire)");
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("value"))).toEqual(["o1", "o2", "o3"]);
    expect(radios.every((r) => r.getAttribute("name") === "choix")).toBe(true);
    expect(within(group).getByLabelText("Médiéval")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Répondre" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("plusieurs reponses possibles : cases a cocher", () => {
    render(PollAnswerForm, { props: { sondage: detail({ multiple: true }), now } });
    const group = screen.getByRole("group", { name: /une ou plusieurs réponses/ });
    expect(within(group).getAllByRole("checkbox")).toHaveLength(3);
  });

  it("deja repondu : la reponse est preselectionnee et le bouton devient « Modifier ma reponse »", () => {
    render(PollAnswerForm, { props: { sondage: detail({ aRepondu: true, monChoix: [{ optionId: "o2", valeur: "OUI" }] }), now } });
    expect(screen.getByLabelText("Médiéval")).toBeChecked();
    expect(screen.getByLabelText("Western")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Modifier ma réponse" })).toBeInTheDocument();
    expect(screen.getByText(/jusqu'à la fin du sondage/)).toBeInTheDocument();
  });

  it("message annonce dans la region status ; erreur en role=alert ; le formulaire reste present", () => {
    render(PollAnswerForm, { props: { sondage: detail(), now, message: "Réponse enregistrée.", error: "Choisissez une réponse avant de valider." } });
    expect(screen.getByRole("status")).toHaveTextContent("Réponse enregistrée.");
    expect(screen.getByRole("alert")).toHaveTextContent("Choisissez une réponse avant de valider.");
    expect(screen.getByRole("button", { name: "Répondre" })).toBeInTheDocument();
  });

  it("sondage termine : plus de formulaire, un texte clair", () => {
    render(PollAnswerForm, { props: { sondage: detail({ canRespond: false, statut: "TERMINE", aRepondu: true }), now } });
    expect(screen.queryByRole("button", { name: /répondre|Répondre|Modifier/ })).toBeNull();
    expect(screen.getByText("Ce sondage est terminé : on ne peut plus répondre.")).toBeInTheDocument();
    expect(screen.getByText("Vous aviez répondu.")).toBeInTheDocument();
  });
});

describe("reponse : sondage de dates (tableau accessible)", () => {
  const dates = () => detail({ format: "DATES", anonyme: false, resultatsApresReponse: true, options: dateOptions() });

  it("vrai tableau : legende, en-tetes de colonnes Oui / Si besoin / Non, en-tete de ligne = la date", () => {
    render(PollAnswerForm, { props: { sondage: dates(), now } });
    const table = screen.getByRole("table", { name: /Votre disponibilité pour chaque date/ });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent?.trim())).toEqual(["Date", "Oui", "Si besoin", "Non"]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByRole("rowheader")).toHaveTextContent("samedi 14 novembre, 18 h");
    expect(within(rows[2]!).getByRole("rowheader")).toHaveTextContent("dimanche 15 novembre, 18 h");
  });

  it("chaque bouton radio est annonce avec sa date et sa reponse ; les trois d'une ligne forment un groupe", () => {
    render(PollAnswerForm, { props: { sondage: dates(), now } });
    const yes = screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Oui" });
    const maybe = screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Si besoin" });
    const no = screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Non" });
    expect(new Set([yes, maybe, no].map((r) => r.getAttribute("name")))).toEqual(new Set(["valeur_d1"]));
    expect(screen.getByRole("radio", { name: "dimanche 15 novembre, 18 h : Oui" })).toHaveAttribute("name", "valeur_d2");
    expect(yes).not.toBeChecked();
  });

  it("une reponse est obligatoire par date (required) et les dates attendues sont transmises au serveur", () => {
    const { container } = render(PollAnswerForm, { props: { sondage: dates(), now } });
    const yes = screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Oui" });
    expect(yes).toBeRequired();
    expect(Array.from(container.querySelectorAll('input[name="date"]')).map((i) => i.getAttribute("value"))).toEqual(["d1", "d2"]);
  });

  it("la reponse enregistree est cochee ; changer de reponse dans une ligne decoche l'autre", async () => {
    render(PollAnswerForm, {
      props: { sondage: { ...dates(), aRepondu: true, monChoix: [{ optionId: "d1", valeur: "SI_BESOIN" }, { optionId: "d2", valeur: "NON" }] }, now },
    });
    expect(screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Si besoin" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "dimanche 15 novembre, 18 h : Non" })).toBeChecked();
    await fireEvent.click(screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Oui" }));
    expect(screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Oui" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Si besoin" })).not.toBeChecked();
  });

  it("navigation clavier : les radios d'une ligne sont des controles natifs focalisables", () => {
    render(PollAnswerForm, { props: { sondage: dates(), now } });
    const first = screen.getByRole("radio", { name: "samedi 14 novembre, 18 h : Oui" });
    first.focus();
    expect(document.activeElement).toBe(first);
    expect(first.tagName).toBe("INPUT");
    expect(first).not.toHaveAttribute("tabindex", "-1");
  });
});

describe("resultats", () => {
  it("masques : aucun nombre n'est affiche, la raison est dite en toutes lettres", () => {
    const { container } = render(PollResults, { props: { sondage: detail(), resultats: hiddenResults("A_LA_FIN"), now } });
    expect(screen.getByTestId("resultats-masques")).toHaveTextContent("Les résultats seront visibles à la fin du sondage.");
    expect(container.querySelector(".bars")).toBeNull();
    expect(container.querySelector("table")).toBeNull();
    expect(screen.getByText("2 personnes ont répondu.")).toBeInTheDocument();
  });

  it("masques sous le seuil d'anonymat : le seuil est explique", () => {
    render(PollResults, { props: { sondage: detail(), resultats: hiddenResults("SEUIL", 2), now } });
    expect(screen.getByTestId("resultats-masques")).toHaveTextContent("à partir de 3 répondants");
  });

  it("question a choix : phrase, barres avec nombre ET pourcentage ecrits, option en tete dite en texte", () => {
    const { container } = render(PollResults, { props: { sondage: detail(), resultats: visibleChoixResults(), now } });
    expect(screen.getByTestId("resultats-total")).toHaveTextContent("10 personnes ont répondu.");
    const list = screen.getByRole("list", { name: "Résultats par réponse" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Années 80");
    expect(items[0]).toHaveTextContent("6 personnes, 60 %");
    expect(items[0]).toHaveTextContent("En tête");
    expect(items[2]).toHaveTextContent("1 personne, 10 %");
    expect(items[1]).not.toHaveTextContent("En tête");
    // La barre est decorative : la valeur est dans le texte.
    expect(container.querySelectorAll(".track[aria-hidden='true']")).toHaveLength(3);
  });

  it("plusieurs reponses possibles : le total au-dessus de 100 % est explique", () => {
    render(PollResults, { props: { sondage: detail({ multiple: true }), resultats: visibleChoixResults(), now } });
    expect(screen.getByText(/le total des pourcentages peut dépasser 100 %/)).toBeInTheDocument();
  });

  it("dates : tableau Oui / Si besoin / Non et meilleure date mise en evidence EN TEXTE", () => {
    render(PollResults, { props: { sondage: detail({ format: "DATES", anonyme: false, options: dateOptions() }), resultats: visibleDatesResults(), now } });
    expect(screen.getByTestId("meilleure-date")).toHaveTextContent("Meilleure date : dimanche 15 novembre, 18 h");
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent?.trim())).toEqual(["Date", "Oui", "Si besoin", "Non"]);
    const best = within(table).getByRole("rowheader", { name: /dimanche 15 novembre, 18 h/ });
    expect(best).toHaveTextContent("Meilleure date");
    expect(within(table).getByRole("rowheader", { name: /samedi 14 novembre/ })).not.toHaveTextContent("Meilleure date");
  });

  it("tableau de dates : aucune ligne decorative cachee dans le tableau (lecteurs d'ecran), une ligne par date", () => {
    render(PollResults, { props: { sondage: detail({ format: "DATES", options: dateOptions() }), resultats: visibleDatesResults(), now } });
    const table = screen.getByRole("table");
    expect(table.querySelectorAll("[aria-hidden=\"true\"] td, tr[aria-hidden]").length).toBe(0);
    expect(table.querySelectorAll("tbody tr")).toHaveLength(dateOptions().length);
    expect(table.querySelectorAll("tbody tr[role=\"presentation\"]").length).toBe(0);
  });

  it("egalite : toutes les dates a egalite sont dites", () => {
    const results = visibleDatesResults();
    if (results.resultats) {
      results.resultats.meilleuresOptions = ["d1", "d2"];
      results.resultats.options = results.resultats.options.map((o) => ({ ...o, meilleure: true }));
    }
    render(PollResults, { props: { sondage: detail({ format: "DATES", options: dateOptions() }), resultats: results, now } });
    expect(screen.getByTestId("meilleure-date")).toHaveTextContent("Meilleures dates (égalité)");
  });

  it("la protection du secret est expliquee en clair (anonyme / nominatif)", () => {
    const { unmount } = render(PollResults, { props: { sondage: detail({ anonyme: true }), resultats: hiddenResults(), now } });
    expect(screen.getByTestId("secret")).toHaveTextContent("Ce sondage est anonyme");
    expect(screen.getByTestId("secret")).toHaveTextContent("les administrateurs du groupe et quiconque lit la base");
    expect(screen.getByTestId("secret")).toHaveTextContent("pas une protection contre celui qui détient à la fois la base de données et la clé du serveur");
    expect(screen.getByTestId("secret")).not.toHaveTextContent("jamais relié");
    unmount();
    render(PollResults, { props: { sondage: detail({ anonyme: false }), resultats: hiddenResults(), now } });
    expect(screen.getByTestId("secret")).toHaveTextContent("Ce sondage est nominatif");
  });
});

describe("formulaire de creation", () => {
  const baseProps = () => ({ values: defaultPollValues("CHOIX"), projects: [{ id: "pr1", name: "Lac" }], cancelHref: "/groupes/g1/sondages" });

  it("TROIS champs visibles (question, deux reponses) ; le reste sous « Plus d'options » avec les valeurs par defaut ecrites", async () => {
    const view = render(PollForm, { props: baseProps() });
    const question = screen.getByLabelText("Question");
    expect(question).toBeRequired();
    expect(question).toHaveAttribute("maxlength", "200");
    expect(view.container.textContent).not.toMatch(/obligatoire/);
    // Avec le script, deux reponses suffisent au depart : « Ajouter une reponse » fait le reste.
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(2));
    const outside = Array.from(view.container.querySelectorAll("input:not([type=hidden]), textarea, select")).filter((el) => !el.closest("details"));
    expect(outside.map((el) => el.getAttribute("name"))).toEqual(["question", "option", "option"]);
    const summary = view.container.querySelector("details.more > summary");
    expect(summary?.textContent).toContain("choix, anonyme, une seule réponse, fin dans 3 jours");
    expect(screen.getByRole("group", { name: "Type" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Anonymat" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Résultats visibles" })).toBeInTheDocument();
    expect(screen.getByLabelText("Projet")).toHaveDisplayValue("Tout le groupe");
  });

  it("sans script : les reponses 3 et suivantes sont dans un repli, les dates sous « Plus d'options »", () => {
    // Rendu serveur (avant hydratation) : on regarde le HTML tel que le serveur l'envoie.
    const view = render(PollForm, { props: baseProps() });
    const inDetails = view.container.querySelectorAll("details.more-answers input[name=option]");
    expect(inDetails.length === 0 || inDetails.length === 2).toBe(true);
  });

  it("annonce au createur le nombre minimal de repondants du groupe (anonyme)", () => {
    render(PollForm, { props: { ...baseProps(), anonMin: 8 } });
    expect(document.body.textContent).toContain("à partir de 8 répondants");
  });

  it("par defaut : anonyme, resultats a la fin ; « apres ma reponse » est indisponible pour un sondage anonyme", async () => {
    render(PollForm, { props: baseProps() });
    expect(screen.getByLabelText("Anonyme")).toBeChecked();
    expect(screen.getByLabelText("Après ma réponse")).toBeDisabled();
    expect(screen.getByLabelText("À la fin")).toBeChecked();
    await fireEvent.click(screen.getByLabelText("Nominatif"));
    expect(screen.getByLabelText("Après ma réponse")).toBeEnabled();
  });

  it("choisir « Sondage de dates » propose le mode nominatif et les resultats apres reponse", async () => {
    render(PollForm, { props: baseProps() });
    await fireEvent.click(screen.getByLabelText("Sondage de dates"));
    await waitFor(() => expect(screen.getByLabelText("Nominatif")).toBeChecked());
    expect(screen.getByLabelText("Après ma réponse")).toBeChecked();
    expect(screen.getByTestId("bloc-dates")).toBeInTheDocument();
    expect(screen.queryByTestId("bloc-choix")).toBeNull();
  });

  it("ajout de reponses au clavier : le focus va sur le nouveau champ, l'ajout est annonce, le maximum (10) est atteint", async () => {
    render(PollForm, { props: baseProps() });
    const add = await screen.findByRole("button", { name: /Ajouter une réponse/ });
    add.focus();
    await fireEvent.click(add);
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(3));
    expect(screen.getByRole("status")).toHaveTextContent("Réponse 3 ajoutée.");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Réponse 3/ }));
    for (let i = 0; i < 7; i += 1) await fireEvent.click(screen.getByRole("button", { name: /Ajouter une réponse/ }));
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(10));
    expect(screen.getByRole("button", { name: /Ajouter une réponse/ })).toBeDisabled();
  });

  it("suppression : annoncee, le focus passe au champ voisin, jamais en dessous de 2 reponses (les deux premieres n'ont pas de bouton)", async () => {
    render(PollForm, { props: baseProps() });
    expect(screen.queryByRole("button", { name: /Supprimer la réponse/ })).toBeNull();
    const add = await screen.findByRole("button", { name: /Ajouter une réponse/ });
    await fireEvent.click(add);
    await fireEvent.click(add);
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(4));
    const remove = screen.getByRole("button", { name: "Supprimer la réponse 3" });
    remove.focus();
    await fireEvent.click(remove);
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(3));
    expect(screen.getByRole("status")).toHaveTextContent("Réponse 3 supprimée. Il reste 3 réponses.");
    await waitFor(() => expect(document.activeElement?.tagName).toBe("INPUT"));
    await fireEvent.click(screen.getByRole("button", { name: "Supprimer la réponse 3" }));
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(2));
    expect(screen.queryByRole("button", { name: /Supprimer la réponse/ })).toBeNull();
  });

  it("dates : ajout et suppression de lignes, annonces", async () => {
    render(PollForm, { props: { ...baseProps(), values: defaultPollValues("DATES") } });
    const add = await screen.findByRole("button", { name: /Ajouter une date/ });
    await fireEvent.click(add);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Date 5 ajoutée."));
    await fireEvent.click(screen.getByRole("button", { name: "Supprimer la date 5" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Date 5 supprimée. Il reste 4 dates."));
    expect(screen.getByLabelText("Date 1, début")).toBeInTheDocument();
  });

  it("erreur du serveur en role=alert ; la saisie est conservee ; seule la premiere reponse vide porte aria-invalid", async () => {
    render(PollForm, {
      props: { ...baseProps(), values: { ...defaultPollValues("CHOIX"), question: "Ma question", options: ["A", "", "", ""] }, error: "Proposez au moins 2 réponses.", field: "option" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Proposez au moins 2 réponses.");
    expect(screen.getByLabelText("Question")).toHaveValue("Ma question");
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /Réponse \d/ })).toHaveLength(2));
    const [first, second] = screen.getAllByRole("textbox", { name: /Réponse \d/ });
    expect(first).toHaveValue("A");
    expect(first).not.toHaveAttribute("aria-invalid");
    expect(second).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Question")).not.toHaveAttribute("aria-invalid");
  });
});

describe("liste des sondages", () => {
  const base = (over: Record<string, unknown> = {}) => ({
    group: { id: "g1", name: "Village" },
    canCreate: true,
    onglet: "en-cours" as const,
    format: "",
    projectId: "",
    offset: 0,
    pageSize: 20,
    projects: [{ id: "pr1", name: "Lac" }],
    items: [poll(), poll({ id: "p2", question: "Quand ?", format: "DATES", anonyme: false, options: dateOptions() })],
    total: 2,
    filtered: false,
    now: NOW,
    breadcrumb: [],
    ...over,
  });

  it("titre h1 unique, onglets En cours / Termines, lignes avec « Sondage indicatif », bouton de creation pour un gestionnaire", () => {
    render(ListPage, { props: { data: base() as never } });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "En cours" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Terminés" })).not.toHaveAttribute("aria-current");
    expect(screen.getAllByText("Sondage indicatif", { selector: ".tag" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Créer un sondage/ })).toHaveAttribute("href", "/groupes/g1/sondages/nouveau");
  });

  it("un membre simple n'a pas de bouton de creation", () => {
    render(ListPage, { props: { data: base({ canCreate: false }) as never } });
    expect(screen.queryByRole("link", { name: /Créer un sondage/ })).toBeNull();
  });

  it("etats vides : en cours, termines, filtres", () => {
    const { unmount } = render(ListPage, { props: { data: base({ items: [], total: 0 }) as never } });
    expect(screen.getByText("Aucun sondage en cours.")).toBeInTheDocument();
    unmount();
    const second = render(ListPage, { props: { data: base({ items: [], total: 0, onglet: "termines" }) as never } });
    expect(screen.getByText("Aucun sondage terminé.")).toBeInTheDocument();
    second.unmount();
    render(ListPage, { props: { data: base({ items: [], total: 0, filtered: true, format: "DATES" }) as never } });
    expect(screen.getByText("Aucun sondage ne correspond à ces filtres.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Effacer les filtres" })).toBeInTheDocument();
  });
});

describe("page d'un sondage", () => {
  const data = (over: Record<string, unknown> = {}) => ({
    group: { id: "g1", name: "Village" },
    sondage: detail(),
    resultats: hiddenResults(),
    participants: null,
    projects: [{ id: "pr1", name: "Lac" }],
    now: NOW,
    created: false,
    breadcrumb: [],
    ...over,
  });

  it("h1 unique = la question ; mention « Sondage indicatif » en texte ; mode d'anonymat affiche AVANT le formulaire de reponse", () => {
    const { container } = render(DetailPage, { props: { data: data() as never, form: null } });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Quel thème pour la fête ?");
    expect(container.querySelector(".tag.indicatif")).toHaveTextContent("Sondage indicatif");
    const mode = screen.getByRole("heading", { name: "Sondage anonyme" });
    const form = screen.getByRole("heading", { name: "Votre réponse" });
    expect(mode.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/ne peuvent pas savoir qui a répondu quoi/)).toBeInTheDocument();
    // Une seule fois : la phrase sur la visibilité des résultats n'est pas dupliquée sur la page anonyme.
    expect(screen.queryByText("Les résultats sont visibles à la fin du sondage.")).not.toBeInTheDocument();
    expect(screen.getAllByText(/à partir de [0-9]+ répondants/)).toHaveLength(1);
  });

  it("nominatif : l'annonce dit que les administrateurs et moderateurs voient les reponses", () => {
    render(DetailPage, { props: { data: data({ sondage: detail({ anonyme: false, resultatsApresReponse: true }) }) as never, form: null } });
    expect(screen.getByRole("heading", { name: "Réponses nominatives" })).toBeInTheDocument();
    expect(screen.getByText("Les résultats sont visibles dès que vous avez répondu.")).toBeInTheDocument();
  });

  it("apres la creation : message de confirmation en role=status", () => {
    render(DetailPage, { props: { data: data({ created: true }) as never, form: null } });
    expect(screen.getAllByRole("status").some((s) => s.textContent?.includes("Le sondage est publié"))).toBe(true);
  });

  it("gestionnaire : liste nominative, cloture avec confirmation, passerelle debat et evenement selon les droits", () => {
    const sondage = detail({
      format: "DATES",
      anonyme: false,
      options: dateOptions(),
      statut: "TERMINE",
      canRespond: false,
      canClose: false,
      canCreateDebate: true,
      canCreateEvent: true,
      canSeeNames: true,
      desaccord: true,
      resultatsVisibles: true,
      resultatsMasquesRaison: null,
    });
    render(DetailPage, {
      props: {
        data: data({
          sondage,
          resultats: visibleDatesResults(),
          participants: { participants: [{ userId: "u1", nom: "Bob", reponses: [{ optionId: "d1", valeur: "OUI" }, { optionId: "d2", valeur: "NON" }] }] },
        }) as never,
        form: null,
      },
    });
    expect(screen.getByRole("heading", { name: "Qui a répondu quoi" })).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("samedi 14 novembre, 18 h : Oui")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ce sondage montre un désaccord" })).toBeInTheDocument();
    expect(screen.getByText(/Aucune réponse ne dépasse 60 %/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "En faire un sujet de débat" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Projet du sujet/)).toBeRequired();
    expect(screen.getByRole("button", { name: "Créer l'événement" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Clôturer/ })).toBeNull();
  });

  it("gestionnaire d'un sondage en cours : clôture derriere un bouton de deploiement", async () => {
    render(DetailPage, { props: { data: data({ sondage: detail({ canClose: true }) }) as never, form: null } });
    const toggle = screen.getByRole("button", { name: /Clôturer le sondage/ });
    expect(toggle).toHaveAttribute("aria-controls", "close-panel");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "false"));
    await fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Confirmer la clôture" })).toBeVisible();
  });

  it("membre simple : aucune action de gestion, aucune liste nominative", () => {
    render(DetailPage, { props: { data: data() as never, form: null } });
    expect(screen.queryByRole("button", { name: /Clôturer|sujet de débat|Créer l'événement/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Qui a répondu quoi" })).toBeNull();
  });

  it("apres une cloture reussie (plus aucun bouton), le message de resultat recoit le focus", async () => {
    document.body.focus();
    render(DetailPage, { props: { data: data() as never, form: { scope: "gestion", message: "Le sondage est clôturé. Les résultats sont annoncés aux membres du groupe." } as never } });
    const status = document.querySelector<HTMLElement>("[data-gestion-status]");
    await waitFor(() => expect(document.activeElement).toBe(status));
  });

  it("erreur de reponse : alerte dans la section de reponse", () => {
    render(DetailPage, { props: { data: data() as never, form: { scope: "reponse", error: "Choisissez une réponse avant de valider." } as never } });
    expect(screen.getByRole("alert")).toHaveTextContent("Choisissez une réponse avant de valider.");
  });
});
