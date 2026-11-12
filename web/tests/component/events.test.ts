// @vitest-environment jsdom
//
// Tranche 10 : composants des evenements (formulaire, boutons de reponse, liste et grille calendrier de l'agenda, page
// d'un evenement, ligne « A la une »). Accessibilite : statuts dits par des mots, tableau accessible, groupe de boutons a
// etat, region status, champs etiquetes, erreurs en role=alert.
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import type { EventDetailResponse, EventResponseDto } from "@laccord/api/contract";

import CalendarGrid from "../../src/lib/components/CalendarGrid.svelte";
import EventForm from "../../src/lib/components/EventForm.svelte";
import EventItem from "../../src/lib/components/EventItem.svelte";
import EventResponseButtons from "../../src/lib/components/EventResponseButtons.svelte";
import HighlightsBlock from "../../src/lib/components/HighlightsBlock.svelte";
import AgendaPage from "../../src/routes/groupes/[id]/agenda/+page.svelte";
import DetailPage from "../../src/routes/groupes/[id]/evenements/[eventId]/+page.svelte";
import NewPage from "../../src/routes/groupes/[id]/evenements/nouveau/+page.svelte";
import type { EventFormValues } from "../../src/lib/eventForm";
import { groupByMonth } from "../../src/lib/events";

function evenement(over: Partial<EventResponseDto> = {}): EventResponseDto {
  return {
    id: "e1",
    groupId: "g1",
    projectId: null,
    projectName: null,
    organizerUserId: "u-org",
    organisateurNom: "Alice",
    createdByUserId: "u-org",
    titre: "Repas des anciens",
    description: null,
    categorie: "FETE",
    startsAt: "2026-11-15T11:00:00.000Z",
    endsAt: "2026-11-15T14:00:00.000Z",
    lieu: "Salle des fêtes, 3 rue du Lac",
    itineraireUrl: "https://www.openstreetmap.org/search?query=Salle%20des%20f%C3%AAtes",
    inscriptionActive: true,
    placesMax: null,
    placesRestantes: null,
    complet: false,
    personnesMax: 5,
    repondreAvant: null,
    listeAttenteActive: false,
    visibiliteParticipants: "LISTE",
    statut: "PUBLIE",
    statutAffiche: "A_VENIR",
    motifRefus: null,
    motifAnnulation: null,
    annuleAt: null,
    totaux: { vient: 0, peutEtre: 0, enAttente: 0, reponsesVient: 0, reponsesPeutEtre: 0, reponsesEnAttente: 0 },
    maReponse: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    updatedAt: "2026-10-01T10:00:00.000Z",
    ...over,
  };
}

function detail(over: Partial<EventDetailResponse> = {}): EventDetailResponse {
  return {
    ...evenement(),
    canEdit: false,
    canCancel: false,
    canDecide: false,
    canRespond: true,
    canWithdraw: false,
    canRemoveResponses: false,
    fenetreReponse: "OUVERTE",
    isOrganizer: false,
    canSeeParticipantNames: true,
    ...over,
  };
}

function formValues(over: Partial<EventFormValues> = {}): EventFormValues {
  return {
    titre: "",
    categorie: "FETE",
    description: "",
    lieu: "",
    startsLocal: "2026-11-15T12:00",
    endsLocal: "",
    projectId: "",
    inscriptionActive: true,
    placesMax: "",
    repondreAvantLocal: "",
    listeAttenteActive: false,
    visibilite: "LISTE",
    personnesMax: "5",
    ...over,
  };
}

beforeEach(() => {
  // La requete part mais sa reponse n'arrive jamais : `use:enhance` n'appelle donc pas `applyAction`, qui a besoin de l'application
  // SvelteKit montee (absente en test : `root.$set` sur undefined = Unhandled Rejection, code de sortie 1). Seule la requete emise est verifiee.
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ligne « A la une » : prochain evenement", () => {
  it("sans annonce mais avec un evenement : le bloc apparait avec la ligne calendrier, date courte et texte lu en premier", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [], evenement: evenement() } });
    const region = screen.getByRole("region", { name: "À la une" });
    const link = within(region).getByRole("link", { name: /Prochain événement : Repas des anciens · 15 nov\./ });
    expect(link).toHaveAttribute("href", "/groupes/g1/evenements/e1");
    expect(within(region).getByRole("link", { name: "Agenda" })).toHaveAttribute("href", "/groupes/g1/agenda");
  });

  it("sans evenement : aucune ligne evenement (R-1011)", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [], evenement: null } });
    expect(screen.queryByTestId("une-evenement")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("evenement en cours ou complet : dit par un mot", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [], evenement: evenement({ statutAffiche: "EN_COURS", complet: true, placesMax: 5, placesRestantes: 0 }) } });
    expect(screen.getByTestId("une-evenement")).toHaveTextContent("En cours");
    expect(screen.getByTestId("une-evenement")).toHaveTextContent("Complet");
  });
});

describe("EventItem : statuts jamais portes par la couleur seule", () => {
  it.each([
    ["ANNULE", "Annulé"],
    ["EN_ATTENTE_VALIDATION", "En attente de validation"],
    ["REFUSE", "Refusé"],
    ["EN_COURS", "En cours"],
  ] as const)("%s -> « %s »", (statutAffiche, text) => {
    render(EventItem, { props: { evenement: evenement({ statutAffiche }), href: "/x" } });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("complet, liste d'attente, date et lieu en texte, element <time>", () => {
    const { container } = render(EventItem, {
      props: {
        evenement: evenement({ complet: true, placesMax: 5, placesRestantes: 0, listeAttenteActive: true, maReponse: { reponse: "EN_ATTENTE", personnes: 1, positionAttente: 2 } }),
        href: "/x",
      },
    });
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("Complet");
    expect(link).toHaveTextContent("Liste d'attente");
    expect(link).toHaveTextContent("dimanche 15 novembre, de 12 h à 15 h");
    expect(link).toHaveTextContent("Salle des fêtes, 3 rue du Lac");
    expect(container.querySelector("time")).toHaveAttribute("datetime", "2026-11-15T11:00:00.000Z");
  });

  it("le titre n'est jamais interprete comme du HTML", () => {
    render(EventItem, { props: { evenement: evenement({ titre: "<img src=x onerror=alert(1)>" }), href: "/x" } });
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("link")).toHaveTextContent("<img src=x onerror=alert(1)>");
  });
});

describe("boutons de reponse", () => {
  const base = { maReponse: null, canRespond: true, fenetreReponse: "OUVERTE" as const, statutAffiche: "A_VENIR" as const, complet: false, listeAttenteActive: false, personnesMax: 5 };

  it("groupe nomme de trois boutons a etat, champ « Nombre de personnes » etiquete avec sa plage, region status toujours presente", () => {
    render(EventResponseButtons, { props: { event: base } });
    // Un fieldset / legend (et non un simple role=group) : le groupe de boutons a un intitulé natif.
    const group = screen.getByRole("group", { name: "Choisissez une réponse" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(["Je viens", "Peut-être", "Je ne viens pas"]);
    for (const b of buttons) expect(b).toHaveAttribute("aria-pressed", "false");
    const input = screen.getByLabelText(/Nombre de personnes/);
    expect(input).toHaveAttribute("min", "1");
    expect(input).toHaveAttribute("max", "5");
    expect(input).toHaveValue(1);
    expect(input).toHaveAccessibleDescription(/entre 1 et 5/);
    expect(screen.getByLabelText(/Nombre de personnes/).closest("div")).toHaveTextContent("de 1 à 5, vous compris");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("TS-mineur : le champ « personnes » suit la reponse du serveur (apres une reponse ou une promotion) sans ecraser une saisie en cours", async () => {
    const { rerender } = render(EventResponseButtons, { props: { event: base } });
    const input = screen.getByLabelText(/Nombre de personnes/);
    expect(input).toHaveValue(1);
    await rerender({ event: { ...base, maReponse: { reponse: "VIENT", personnes: 3, positionAttente: null } } });
    expect(input).toHaveValue(3);
    await fireEvent.input(input, { target: { value: "4" } });
    await rerender({ event: { ...base, maReponse: { reponse: "VIENT", personnes: 3, positionAttente: null }, complet: true } });
    expect(input).toHaveValue(4); // meme reponse serveur : la saisie en cours est conservee
    await rerender({ event: { ...base, maReponse: null } });
    expect(input).toHaveValue(1); // reponse retiree par un organisateur : retour au defaut
  });

  it("l'etat courant est annonce : bouton enfonce et phrase « Vous venez (2 personnes). »", () => {
    render(EventResponseButtons, { props: { event: { ...base, maReponse: { reponse: "VIENT", personnes: 2, positionAttente: null } } } });
    expect(screen.getByRole("button", { name: /Je viens/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Peut-être/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Vous venez (2 personnes).")).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre de personnes/)).toHaveValue(2);
  });

  it("liste d'attente : « Je viens » reste enfonce et le rang est dit", () => {
    render(EventResponseButtons, {
      props: { event: { ...base, complet: true, listeAttenteActive: true, maReponse: { reponse: "EN_ATTENTE", personnes: 1, positionAttente: 3 } } },
    });
    expect(screen.getByRole("button", { name: /Je viens/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Vous êtes en liste d'attente, rang 3.")).toBeInTheDocument();
    expect(screen.getByText(/vous place en liste d'attente/)).toBeInTheDocument();
  });

  it("complet sans liste d'attente : explique le refus", () => {
    render(EventResponseButtons, { props: { event: { ...base, complet: true } } });
    expect(screen.getByText(/« Je viens » est refusé/)).toBeInTheDocument();
  });

  it("confirmation dans la region status ; erreur en role=alert ; les boutons restent presents (focus non deplace)", () => {
    render(EventResponseButtons, { props: { event: base, message: "Réponse enregistrée : Je viens (2 personnes)." } });
    expect(screen.getByRole("status")).toHaveTextContent("Réponse enregistrée : Je viens (2 personnes).");
    expect(screen.getAllByRole("button")).toHaveLength(3);
    cleanup();
    render(EventResponseButtons, { props: { event: base, error: "Cet événement est complet." } });
    expect(screen.getByRole("alert")).toHaveTextContent("Cet événement est complet.");
  });

  it.each([
    [{ canRespond: false, fenetreReponse: "FERMEE" as const }, /Les réponses sont closes/],
    [{ canRespond: false, fenetreReponse: "SANS_INSCRIPTION" as const }, /ne demande pas d'inscription/],
    [{ canRespond: false, fenetreReponse: "NON_PUBLIE" as const, statutAffiche: "ANNULE" as const }, /est annulé/],
  ])("reponses impossibles : texte explicite, aucun bouton (%j)", (over, text) => {
    render(EventResponseButtons, { props: { event: { ...base, ...over } } });
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("chaque bouton envoie sa valeur (name=reponse) : fonctionne sans JavaScript", () => {
    render(EventResponseButtons, { props: { event: base } });
    const values = screen.getAllByRole("button").map((b) => [b.getAttribute("name"), b.getAttribute("value")]);
    expect(values).toEqual([
      ["reponse", "VIENT"],
      ["reponse", "PEUT_ETRE"],
      ["reponse", "NE_VIENT_PAS"],
    ]);
  });

  it("un clic soumet le formulaire par fetch avec la reponse choisie et le nombre de personnes", async () => {
    render(EventResponseButtons, { props: { event: base } });
    await fireEvent.input(screen.getByLabelText(/Nombre de personnes/), { target: { value: "3" } });
    await fireEvent.click(screen.getByRole("button", { name: /Peut-être/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    // SvelteKit envoie le formulaire encode (application/x-www-form-urlencoded) quand il n'y a pas de fichier.
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("reponse")).toBe("PEUT_ETRE");
    expect(body.get("personnes")).toBe("3");
  });
});

describe("grille du calendrier mensuel", () => {
  const events = [
    evenement({ id: "a", titre: "Repas des anciens", startsAt: "2026-11-15T11:00:00.000Z" }),
    evenement({ id: "b", titre: "Réunion", startsAt: "2026-11-15T17:00:00.000Z", statutAffiche: "ANNULE" }),
  ];
  const hrefFor = (e: EventResponseDto) => `/groupes/g1/evenements/${e.id}`;

  it("vrai tableau : caption, en-tetes de colonnes avec noms complets, sept colonnes", () => {
    render(CalendarGrid, { props: { monthKey: "2026-11", evenements: events, hrefFor } });
    const table = screen.getByRole("table", { name: "novembre 2026" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers).toHaveLength(7);
    expect(headers[0]).toHaveAttribute("abbr", "lundi");
    expect(headers[6]).toHaveTextContent("dimanche");
    expect(within(table).getAllByRole("row")).toHaveLength(7); // en-tete + 6 semaines
  });

  it("cellule annoncee : « 15 novembre : Repas des anciens, 12 h » ; annule dit par un mot ; jours vides « aucun evenement »", () => {
    render(CalendarGrid, { props: { monthKey: "2026-11", evenements: events, hrefFor } });
    const cell = screen.getByRole("cell", { name: /15 novembre/ });
    expect(cell).toHaveTextContent("15 novembre :");
    expect(cell).toHaveTextContent("Repas des anciens, 12 h");
    expect(cell).toHaveTextContent("Réunion (annulé), 18 h");
    expect(within(cell).getAllByRole("link")).toHaveLength(2);
    expect(within(cell).getAllByRole("link")[0]).toHaveAttribute("href", "/groupes/g1/evenements/a");
    expect(screen.getByRole("cell", { name: /(^|s)3 novembre/ })).toHaveTextContent("3 novembre : aucun événement");
  });

  it("jour courant : aria-current=date et mention « aujourd'hui »", () => {
    render(CalendarGrid, { props: { monthKey: "2026-11", evenements: [], hrefFor, today: "2026-11-10" } });
    const current = document.querySelector('td[aria-current="date"]');
    expect(document.querySelectorAll('td[aria-current="date"]')).toHaveLength(1);
    expect(current).toHaveAttribute("data-date", "2026-11-10");
    expect(current).toHaveTextContent("10 novembre (aujourd'hui)");
  });

  it("TS-M5 : un evenement sur plusieurs jours apparait chaque jour, « suite » les jours suivants", () => {
    const long = evenement({ id: "w", titre: "Week-end", startsAt: "2026-11-27T10:00:00.000Z", endsAt: "2026-11-29T16:00:00.000Z" });
    render(CalendarGrid, { props: { monthKey: "2026-11", evenements: [long], hrefFor } });
    expect(screen.getByRole("cell", { name: /27 novembre/ })).toHaveTextContent("Week-end, 11 h");
    expect(screen.getByRole("cell", { name: /28 novembre/ })).toHaveTextContent("Week-end (suite)");
    expect(screen.getByRole("cell", { name: /29 novembre/ })).toHaveTextContent("Week-end (suite)");
    expect(screen.getByRole("cell", { name: /30 novembre/ })).not.toHaveTextContent("Week-end");
  });

  describe("navigation aux fleches (tabindex itinerant)", () => {
    const cellOf = (day: number) => document.querySelector<HTMLElement>(`td[data-date="2026-11-${String(day).padStart(2, "0")}"]`)!;

    it("un seul arret de tabulation dans la grille pour les jours : le jour courant", () => {
      render(CalendarGrid, { props: { monthKey: "2026-11", evenements: [], hrefFor, today: "2026-11-10" } });
      const stops = [...document.querySelectorAll<HTMLElement>("td[tabindex]")].filter((td) => td.getAttribute("tabindex") === "0");
      expect(stops).toHaveLength(1);
      expect(stops[0]).toBe(cellOf(10));
      expect(cellOf(11)).toHaveAttribute("tabindex", "-1");
    });

    it("sans jour courant dans le mois affiche, l'arret est le 1er du mois", () => {
      render(CalendarGrid, { props: { monthKey: "2026-12", evenements: [], hrefFor, today: "2026-11-10" } });
      expect(document.querySelector('td[data-date="2026-12-01"]')).toHaveAttribute("tabindex", "0");
    });

    it("fleches droite/gauche/bas/haut, Debut/Fin de semaine, bornes du mois", async () => {
      render(CalendarGrid, { props: { monthKey: "2026-11", evenements: [], hrefFor, today: "2026-11-10" } });
      cellOf(10).focus();
      await fireEvent.keyDown(cellOf(10), { key: "ArrowRight" });
      expect(document.activeElement).toBe(cellOf(11));
      expect(cellOf(11)).toHaveAttribute("tabindex", "0");
      expect(cellOf(10)).toHaveAttribute("tabindex", "-1");
      await fireEvent.keyDown(cellOf(11), { key: "ArrowDown" });
      expect(document.activeElement).toBe(cellOf(18));
      await fireEvent.keyDown(cellOf(18), { key: "ArrowUp" });
      expect(document.activeElement).toBe(cellOf(11));
      await fireEvent.keyDown(cellOf(11), { key: "ArrowLeft" });
      expect(document.activeElement).toBe(cellOf(10));
      await fireEvent.keyDown(cellOf(10), { key: "Home" });
      expect(document.activeElement).toBe(cellOf(9)); // lundi 9 novembre 2026
      await fireEvent.keyDown(cellOf(9), { key: "End" });
      expect(document.activeElement).toBe(cellOf(15)); // dimanche
      cellOf(1).focus();
      await fireEvent.keyDown(cellOf(1), { key: "ArrowLeft" });
      expect(document.activeElement).toBe(cellOf(1)); // pas de sortie du mois
      cellOf(30).focus();
      await fireEvent.keyDown(cellOf(30), { key: "ArrowDown" });
      expect(document.activeElement).toBe(cellOf(30));
    });

    it("les fleches depuis un lien d'evenement de la cellule deplacent aussi vers le jour voisin", async () => {
      render(CalendarGrid, { props: { monthKey: "2026-11", evenements: events, hrefFor, today: "2026-11-10" } });
      const link = within(cellOf(15)).getAllByRole("link")[0]!;
      link.focus();
      await fireEvent.keyDown(link, { key: "ArrowLeft" });
      expect(document.activeElement).toBe(cellOf(14));
    });
  });

  it("les jours des mois voisins sont signales « hors du mois » et sans lien", () => {
    render(CalendarGrid, { props: { monthKey: "2026-11", evenements: events, hrefFor } });
    const outside = document.querySelectorAll("td.outside");
    // novembre 2026 commence un dimanche : 6 jours d'octobre avant, 6 jours de decembre apres (6 semaines de 7).
    expect(outside).toHaveLength(12);
    for (const td of outside) {
      expect(td).toHaveTextContent("Hors du mois");
      expect(td.querySelector("a")).toBeNull();
    }
  });
});

describe("page Agenda", () => {
  function agendaData(over: Record<string, unknown> = {}) {
    const items = [
      evenement({ id: "a", titre: "Repas des anciens", startsAt: "2026-11-15T11:00:00.000Z" }),
      evenement({ id: "b", titre: "Atelier", startsAt: "2026-12-02T17:00:00.000Z" }),
    ];
    return {
      group: { id: "g1", name: "Village" },
      breadcrumb: [],
      vue: "liste",
      showPast: false,
      mois: "2026-11",
      moisPrecedent: "2026-10",
      moisSuivant: "2026-12",
      isCurrentMonth: true,
      today: "2026-11-10",
      now: "2026-11-10T10:00:00.000Z",
      projectId: "",
      categorie: "",
      projects: [{ id: "p1", name: "Lac", closed: false }],
      isAdminOrModo: true,
      propositions: [],
      items,
      total: 2,
      limit: 20,
      offset: 0,
      months: groupByMonth(items),
      createLabel: "Créer un événement",
      ...over,
    };
  }

  it("liste : un seul h1, evenements groupes par mois (titres de niveau 3), lien vers les passes, bouton de creation", () => {
    render(AgendaPage, { props: { data: agendaData() as never } });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 3, name: "novembre 2026" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "décembre 2026" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Repas des anciens/ })).toHaveAttribute("href", "/groupes/g1/evenements/a");
    expect(screen.getByRole("link", { name: "Voir les événements passés" })).toHaveAttribute("href", "/groupes/g1/agenda?passes=1");
    expect(screen.getByRole("link", { name: /Créer un événement/ })).toHaveAttribute("href", "/groupes/g1/evenements/nouveau");
  });

  it("bascule liste / calendrier : aria-current sur la vue courante, filtres etiquetes", () => {
    render(AgendaPage, { props: { data: agendaData() as never } });
    const nav = screen.getByRole("navigation", { name: "Affichage de l'agenda" });
    expect(within(nav).getByRole("link", { name: "Liste" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Calendrier du mois" })).toHaveAttribute("href", "/groupes/g1/agenda?vue=calendrier&mois=2026-11");
    expect(screen.getByLabelText("Projet")).toBeInTheDocument();
    expect(screen.getByLabelText("Catégorie")).toBeInTheDocument();
  });

  it("calendrier : tableau, navigation de mois par liens (precedent / suivant), liste alternative toujours presente", () => {
    render(AgendaPage, { props: { data: agendaData({ vue: "calendrier", months: [] }) as never } });
    expect(screen.getByRole("table", { name: "novembre 2026" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Changer de mois" });
    expect(within(nav).getByRole("link", { name: /Mois précédent/ })).toHaveAttribute("href", "/groupes/g1/agenda?vue=calendrier&mois=2026-10");
    expect(within(nav).getByRole("link", { name: /Mois suivant/ })).toHaveAttribute("href", "/groupes/g1/agenda?vue=calendrier&mois=2026-12");
    expect(screen.getByRole("heading", { name: "Événements de novembre 2026 (liste)" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Affichage de l'agenda" })).toBeInTheDocument();
  });

  it("EVAL-5 : le panneau « a traiter » ne montre ni ne compte les propositions deja refusees", () => {
    const attente = evenement({ id: "p1", titre: "Marché de Noël", statut: "PROPOSE", statutAffiche: "EN_ATTENTE_VALIDATION" });
    const refusee = evenement({ id: "p2", titre: "Tournoi refusé", statut: "REFUSE", statutAffiche: "REFUSE" });
    render(AgendaPage, { props: { data: agendaData({ propositions: [attente, refusee] }) as never } });
    const section = screen.getByRole("region", { name: "Propositions à traiter (1)" });
    expect(within(section).getByText("Marché de Noël")).toBeInTheDocument();
    expect(within(section).queryByText("Tournoi refusé")).toBeNull();
    cleanup();
    render(AgendaPage, { props: { data: agendaData({ propositions: [refusee] }) as never } });
    expect(screen.queryByRole("region", { name: /Propositions/ })).toBeNull();
  });

  it("DB-m4 : apres le retrait d'une proposition, l'agenda le confirme", () => {
    render(AgendaPage, { props: { data: agendaData({ withdrawn: true }) as never } });
    expect(screen.getByText("Votre proposition est retirée.")).toHaveAttribute("role", "status");
  });

  it("calendrier : la navigation de mois garde le focus sur le lien clique (keepfocus) et annonce le mois", () => {
    render(AgendaPage, { props: { data: agendaData({ vue: "calendrier" }) as never } });
    const nav = screen.getByRole("navigation", { name: "Changer de mois" });
    expect(nav).toHaveAttribute("data-sveltekit-keepfocus");
    expect(screen.getByRole("status")).toHaveTextContent("novembre 2026");
  });

  it("filtres conserves dans les liens ; effacer les filtres", () => {
    render(AgendaPage, { props: { data: agendaData({ projectId: "p1", categorie: "REUNION" }) as never } });
    expect(screen.getByRole("link", { name: "Voir les événements passés" })).toHaveAttribute("href", "/groupes/g1/agenda?projet=p1&categorie=REUNION&passes=1");
    expect(screen.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/groupes/g1/agenda");
  });

  it("vide : etat vide avec personnalite et invitation adaptee au role", () => {
    render(AgendaPage, { props: { data: agendaData({ items: [], months: [], total: 0 }) as never } });
    expect(screen.getByText("Rien de prévu pour l'instant.")).toBeInTheDocument();
    expect(screen.getByText(/créez le premier événement/)).toBeInTheDocument();
    cleanup();
    render(AgendaPage, { props: { data: agendaData({ items: [], months: [], total: 0, isAdminOrModo: false, createLabel: "Proposer un événement" }) as never } });
    expect(screen.getByText(/Proposez un événement/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Proposer un événement/ })).toBeInTheDocument();
  });

  it("passes : titre « Événements passés » et retour aux evenements a venir ; pagination par liens", () => {
    render(AgendaPage, { props: { data: agendaData({ showPast: true, total: 45, offset: 20, limit: 20 }) as never } });
    expect(screen.getByRole("heading", { level: 2, name: "Événements passés" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Revenir aux événements à venir" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir la suite \(5 de plus\)/ })).toHaveAttribute("href", "/groupes/g1/agenda?passes=1&debut=40");
    expect(screen.getByRole("link", { name: "Page précédente" })).toHaveAttribute("href", "/groupes/g1/agenda?passes=1&debut=0");
  });

  it("propositions : panneau pour les gestionnaires (« a traiter ») et pour les auteurs (« Vos propositions »)", () => {
    const proposition = evenement({ id: "p", titre: "Marché de Noël", statut: "PROPOSE", statutAffiche: "EN_ATTENTE_VALIDATION" });
    render(AgendaPage, { props: { data: agendaData({ propositions: [proposition] }) as never } });
    const section = screen.getByRole("region", { name: /Propositions à traiter \(1\)/ });
    expect(within(section).getByText("En attente de validation")).toBeInTheDocument();
    cleanup();
    render(AgendaPage, { props: { data: agendaData({ propositions: [proposition], isAdminOrModo: false }) as never } });
    expect(screen.getByRole("region", { name: /Vos propositions \(1\)/ })).toBeInTheDocument();
  });
});

describe("page d'un evenement", () => {
  const render_ = (d: EventDetailResponse, extra: Record<string, unknown> = {}, form: unknown = null) =>
    render(DetailPage, {
      props: {
        data: { group: { id: "g1", name: "Village" }, evenement: d, participants: null, now: "2026-11-10T10:00:00.000Z", created: false, proposed: false, modified: false, breadcrumb: [], ...extra } as never,
        form: form as never,
      },
    });

  it("un seul h1, date/heure/lieu en texte avec <time>, lien Itineraire sur nouvel onglet sans fuite de window.opener", () => {
    const { container } = render_(detail());
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Repas des anciens");
    expect(screen.getByText("dimanche 15 novembre, de 12 h à 15 h")).toBeInTheDocument();
    expect(container.querySelector("time")).toHaveAttribute("datetime", "2026-11-15T11:00:00.000Z");
    expect(screen.getByText("Salle des fêtes, 3 rue du Lac")).toBeInTheDocument();
    const route = screen.getByRole("link", { name: /Itinéraire/ });
    expect(route).toHaveAttribute("target", "_blank");
    expect(route).toHaveAttribute("rel", "noopener noreferrer");
    expect(route).toHaveAccessibleName(/s'ouvre dans un nouvel onglet/);
  });

  it("« Ajouter à mon agenda » : lien de telechargement vers le .ics", () => {
    render_(detail());
    const link = screen.getByRole("link", { name: /Ajouter à mon agenda/ });
    expect(link).toHaveAttribute("href", "/groupes/g1/evenements/e1/calendrier.ics");
    expect(link).toHaveAttribute("download");
  });

  it("annule : bandeau « Annulé » avec le motif, reponses impossibles, jamais la couleur seule", () => {
    render_(detail({ statutAffiche: "ANNULE", statut: "ANNULE", motifAnnulation: "Orage", annuleAt: "2026-11-09T10:00:00.000Z", canRespond: false, fenetreReponse: "NON_PUBLIE" }));
    expect(screen.getAllByText("Annulé").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Motif : Orage")).toBeInTheDocument();
    expect(screen.getByText(/Les réponses sont closes/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Votre réponse" })).toBeNull();
  });

  it("complet et liste d'attente : mots « Complet » et « Liste d'attente »", () => {
    render_(detail({ complet: true, placesMax: 5, placesRestantes: 0, listeAttenteActive: true, maReponse: { reponse: "EN_ATTENTE", personnes: 1, positionAttente: 1 } }));
    expect(screen.getAllByText("Complet")).toHaveLength(1); // le badge ; la ligne de places dit « Complet · liste d'attente ouverte »
    expect(screen.getAllByText("Liste d'attente")).toHaveLength(1);
    expect(screen.getByText("Complet · liste d'attente ouverte")).toBeInTheDocument();
  });

  it("proposition : « En attente de validation » ; l'auteur ne peut pas repondre ; le gestionnaire valide ou refuse (motif obligatoire)", async () => {
    const base = { statut: "PROPOSE" as const, statutAffiche: "EN_ATTENTE_VALIDATION" as const, canRespond: false, fenetreReponse: "NON_PUBLIE" as const };
    render_(detail({ ...base, canDecide: true, canEdit: true }));
    expect(screen.getAllByText("En attente de validation")).toHaveLength(2); // badge + titre du bandeau
    expect(screen.getByRole("button", { name: "Valider et publier" })).toBeEnabled();
    const toggle = screen.getByRole("button", { name: /Refuser avec un motif/ });
    expect(toggle).toHaveAttribute("aria-controls", "refuse-panel");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "false"));
    expect(screen.getByLabelText(/Motif du refus/)).toBeRequired();
    expect(screen.getByRole("link", { name: "Modifier" })).toHaveAttribute("href", "/groupes/g1/evenements/e1/modifier");
  });

  it("refuse : bandeau avec le motif envoye a l'auteur", () => {
    render_(detail({ statut: "REFUSE", statutAffiche: "REFUSE", motifRefus: "Date déjà prise", canRespond: false, fenetreReponse: "NON_PUBLIE" }));
    expect(screen.getByText("Motif : Date déjà prise")).toBeInTheDocument();
    expect(screen.getAllByText("Refusé")).toHaveLength(1);
    expect(screen.getByText("Proposition refusée")).toBeInTheDocument();
  });

  it("annulation : bouton de deploiement (aria-expanded) puis motif facultatif et confirmation", async () => {
    render_(detail({ canCancel: true, canEdit: true }));
    const toggle = screen.getByRole("button", { name: /Annuler l'événement/ });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "false"));
    expect(screen.getByLabelText(/Motif de l'annulation/)).not.toBeVisible();
    await fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText(/Motif de l'annulation/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirmer l'annulation" })).toBeVisible();
  });

  it("mode « nombre seulement » : aucun nom dans la page, une phrase l'explique", () => {
    const secret = "Zoé Secrète";
    render_(detail({ visibiliteParticipants: "NOMBRE", canSeeParticipantNames: false, totaux: { vient: 3, peutEtre: 1, enAttente: 0, reponsesVient: 2, reponsesPeutEtre: 1, reponsesEnAttente: 0 } }), {
      participants: { visibilite: "NOMBRE", totaux: { vient: 3, peutEtre: 1, enAttente: 0, reponsesVient: 2, reponsesPeutEtre: 1, reponsesEnAttente: 0 }, vient: null, peutEtre: null, enAttente: null, neVientPas: null },
    });
    expect(document.body).not.toHaveTextContent(secret);
    expect(screen.getByText("3 personnes inscrites", { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/seul le nombre de participants est affiché, jamais leurs noms/)).toBeInTheDocument();
  });

  it("mode « liste » : les noms et le nombre de personnes par reponse", () => {
    render_(detail({ totaux: { vient: 3, peutEtre: 0, enAttente: 0, reponsesVient: 2, reponsesPeutEtre: 0, reponsesEnAttente: 0 } }), {
      participants: {
        visibilite: "LISTE",
        totaux: { vient: 3, peutEtre: 0, enAttente: 0, reponsesVient: 2, reponsesPeutEtre: 0, reponsesEnAttente: 0 },
        vient: [{ userId: "u1", nom: "Bruno", personnes: 2 }, { userId: "u2", nom: "Chloé", personnes: 1 }],
        peutEtre: [],
        enAttente: null,
        neVientPas: null,
      },
    });
    expect(screen.getByText("Bruno (2 personnes)")).toBeInTheDocument();
    expect(screen.getByText("Chloé")).toBeInTheDocument();
  });

  it("confirmation de creation dans une region status focalisable ; le message de reponse arrive dans le status des boutons", async () => {
    render_(detail(), { created: true });
    const notice = screen.getByText("L'événement est publié : les membres du groupe sont prévenus.");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveAttribute("tabindex", "-1");
    await waitFor(() => expect(notice).toHaveFocus());
    expect(screen.getAllByRole("status")).toHaveLength(2); // le message de creation et la region de reponse (vide)
    cleanup();
    render_(detail(), {}, { scope: "reponse", message: "Réponse enregistrée : Je viens (1 personne)." });
    expect(screen.getByRole("status")).toHaveTextContent("Réponse enregistrée : Je viens (1 personne).");
  });

  it("EVAL-4 : apres annulation (plus aucun bouton de gestion), le message de resultat recoit le focus", async () => {
    const cancelled = detail({ statut: "ANNULE", statutAffiche: "ANNULE", canCancel: false, canEdit: false, canRespond: false });
    document.body.focus();
    render_(cancelled, { now: "2026-11-10T10:00:00.000Z" }, { scope: "gestion", message: "L'événement est annulé." });
    const status = document.querySelector<HTMLElement>("[data-gestion-status]");
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveTextContent("L'événement est annulé.");
    await waitFor(() => expect(document.activeElement).toBe(status));
  });

  it("EVAL-4 : apres validation d'une proposition, le message de resultat recoit le focus", async () => {
    const published = detail({ canDecide: false, canEdit: true });
    document.body.focus();
    render_(published, {}, { scope: "gestion", message: "La proposition est validée et publiée." });
    const status = document.querySelector<HTMLElement>("[data-gestion-status]");
    await waitFor(() => expect(document.activeElement).toBe(status));
    expect(status).toHaveTextContent("La proposition est validée et publiée.");
  });

  it("EVAL-4 : le focus n'est pas vole quand il est deja sur un controle de la page", async () => {
    const d = detail({ canCancel: true, canEdit: true });
    render_(d, {}, { scope: "gestion", message: "Fait." });
    const link = screen.getByRole("link", { name: "Modifier" });
    link.focus();
    await new Promise((r) => setTimeout(r, 30));
    expect(document.activeElement).toBe(link);
  });

  it("DB-m4 : l'auteur d'une proposition en attente peut la retirer (formulaire ?/retirer, nom accessible explicite)", () => {
    render_(detail({ statut: "PROPOSE", statutAffiche: "EN_ATTENTE_VALIDATION", canRespond: false, fenetreReponse: "NON_PUBLIE", canWithdraw: true, canEdit: true }));
    const button = screen.getByRole("button", { name: "Retirer ma proposition" });
    expect(button.closest("form")).toHaveAttribute("action", "?/retirer");
    cleanup();
    render_(detail({ canWithdraw: false }));
    expect(screen.queryByRole("button", { name: "Retirer ma proposition" })).toBeNull();
  });

  it("TS-M4 : l'organisateur retire une reponse ou un rang en liste d'attente ; un membre simple ne voit aucun bouton", () => {
    const participants = {
      visibilite: "LISTE" as const,
      totaux: { vient: 3, peutEtre: 0, enAttente: 1, reponsesVient: 2, reponsesPeutEtre: 0, reponsesEnAttente: 1 },
      vient: [{ userId: "u1", nom: "Bruno", personnes: 2 }, { userId: "u2", nom: "Chloé", personnes: 1 }],
      peutEtre: [],
      enAttente: [{ userId: "u3", nom: "Dario", personnes: 1 }],
      neVientPas: [],
    };
    render_(detail({ canRemoveResponses: true }), { participants });
    const bruno = screen.getByRole("button", { name: "Retirer la réponse de Bruno" });
    expect(bruno.closest("form")).toHaveAttribute("action", "?/retirerReponse");
    expect(bruno.closest("form")!.querySelector('input[name="userId"]')).toHaveValue("u1");
    expect(screen.getByRole("button", { name: "Retirer Dario de la liste d'attente" })).toBeEnabled();
    expect(screen.getAllByRole("button", { name: /^Retirer / })).toHaveLength(3);
    cleanup();
    render_(detail({ canRemoveResponses: false }), { participants });
    expect(screen.queryAllByRole("button", { name: /^Retirer / })).toHaveLength(0);
  });

  it("SEC-M2 : une modification sans nouvel avis (plafond atteint) le dit a l'organisateur", () => {
    render_(detail(), { modified: true, noNotice: true });
    expect(screen.getByText(/aucun nouvel avis n'a été envoyé/)).toBeInTheDocument();
    cleanup();
    render_(detail(), { modified: true, noNotice: false });
    expect(screen.queryByText(/aucun nouvel avis/)).toBeNull();
  });

  it("SEC-M1 : le formulaire propose « Personnes maximum par reponse » (nombre, 1 a 20)", () => {
    render(EventForm, { props: { values: formValues(), projects: [], submitAction: "?/enregistrer", submitLabel: "Publier", cancelHref: "/x" } });
    const input = screen.getByLabelText("Personnes par réponse");
    expect(input).toHaveAttribute("type", "number");
    expect(input).toHaveAttribute("min", "1");
    expect(input).toHaveAttribute("max", "20");
    expect(input).toHaveAttribute("name", "personnesMax");
    expect(input).toHaveValue(5);
  });

  it("projet clos / description : texte, jamais du HTML", () => {
    render_(detail({ description: "<script>alert(1)</script> Café offert", titre: "<b>Gras</b>" }));
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("b")).toBeNull();
    expect(document.body).toHaveTextContent("<script>alert(1)</script> Café offert");
  });
});

describe("formulaire d'evenement", () => {
  function renderForm(over: Record<string, unknown> = {}, values: Partial<EventFormValues> = {}) {
    return render(EventForm, {
      props: {
        values: formValues(values),
        projects: [{ id: "p1", name: "Lac" }],
        submitAction: "?/enregistrer",
        submitLabel: "Publier l'événement",
        cancelHref: "/groupes/g1/agenda",
        ...over,
      },
    });
  }

  it("QUATRE champs visibles (titre, date, heure, lieu) ; le reste sous « Plus d'options » avec les valeurs par defaut ecrites", () => {
    const view = renderForm();
    expect(screen.getByLabelText("Titre")).toBeRequired();
    expect(view.container.textContent).not.toMatch(/obligatoire/);
    const date = screen.getByLabelText("Date");
    expect(date).toHaveAttribute("type", "date");
    expect(date).toBeRequired();
    expect(screen.getByLabelText("Heure")).toHaveAttribute("type", "time");
    expect(screen.getByLabelText("Lieu")).toBeInTheDocument();
    const outside = Array.from(view.container.querySelectorAll("input:not([type=hidden]), textarea, select")).filter((el) => !el.closest("details"));
    expect(outside.map((el) => el.getAttribute("name"))).toEqual(["titre", "startsDate", "startsTime", "lieu"]);
    // Valeurs par defaut REELLES calculees depuis l'etat du formulaire (inscription ouverte, places illimitees, tout le groupe).
    const summary = view.container.querySelector("details.more > summary");
    expect(summary?.textContent).toContain("tout le groupe invité, places illimitées");
    expect(screen.getByLabelText("Fin")).toHaveAttribute("type", "datetime-local");
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    expect(screen.getByLabelText("Catégorie")).toBeInTheDocument();
    expect(screen.getByLabelText("Projet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publier l'événement" })).toBeInTheDocument();
  });

  it("erreur : role=alert, saisie conservee, seul le champ fautif porte aria-invalid", () => {
    renderForm({ error: "Le titre est obligatoire.", field: "titre" }, { titre: "Mon titre" });
    expect(screen.getByRole("alert")).toHaveTextContent("Le titre est obligatoire.");
    expect(screen.getByLabelText("Titre")).toHaveValue("Mon titre");
    expect(screen.getByLabelText("Titre")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Lieu")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("Date")).not.toHaveAttribute("aria-invalid");
  });

  it("une erreur sur la date designe la date ET l'heure (le champ en cause), pas le titre", () => {
    renderForm({ error: "La date et l'heure de début sont obligatoires : choisissez une date et une heure.", field: "startsDate" });
    expect(screen.getByLabelText("Date")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Titre")).not.toHaveAttribute("aria-invalid");
  });

  it("une erreur qui ne vise aucun des quatre champs ouvre « Plus d'options »", () => {
    const view = renderForm({ error: "Le nombre de places doit être un nombre entier d'au moins 1.", field: null });
    expect(view.container.querySelector("details.more")).toHaveAttribute("open");
  });

  it("les reglages d'inscription sont desactives quand l'inscription l'est ; la liste d'attente demande des places", async () => {
    renderForm();
    const places = screen.getByLabelText("Places");
    const waiting = screen.getByRole("checkbox", { name: "Liste d'attente" });
    const limit = screen.getByLabelText("Répondre avant");
    expect(places).toBeEnabled();
    expect(waiting).toBeDisabled(); // pas de limite de places
    await fireEvent.input(places, { target: { value: "20" } });
    expect(waiting).toBeEnabled();
    await fireEvent.click(screen.getByRole("checkbox", { name: /Réponses/ }));
    expect(places).toBeDisabled();
    expect(limit).toBeDisabled();
    expect(waiting).toBeDisabled();
  });

  it("la visibilite suit la categorie (Reunion = nombre seulement) tant qu'on n'a pas choisi soi-meme", async () => {
    renderForm();
    expect(screen.getByRole("radio", { name: "Noms et nombre" })).toBeChecked();
    await fireEvent.change(screen.getByLabelText(/Catégorie/), { target: { value: "REUNION" } });
    expect(screen.getByRole("radio", { name: "Nombre seulement" })).toBeChecked();
    await fireEvent.click(screen.getByRole("radio", { name: "Noms et nombre" }));
    await fireEvent.change(screen.getByLabelText(/Catégorie/), { target: { value: "SORTIE" } });
    await fireEvent.change(screen.getByLabelText(/Catégorie/), { target: { value: "REUNION" } });
    expect(screen.getByRole("radio", { name: "Noms et nombre" })).toBeChecked();
  });

  it("proposition d'un membre : la validation est annoncee", () => {
    renderForm({ mode: "proposer", submitLabel: "Envoyer la proposition" });
    expect(screen.getByText("Un administrateur valide ensuite votre proposition.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer la proposition" })).toBeInTheDocument();
  });

  it("modification : le rattachement est fige (champ desactive + valeur envoyee)", () => {
    renderForm({ lockProject: true, mode: "modifier" }, { projectId: "p1" });
    expect(screen.getByLabelText("Projet")).toBeDisabled();
    expect(document.querySelector('input[type="hidden"][name="projectId"]')).toHaveAttribute("value", "p1");
  });

  it("page de creation : un seul h1 selon le role", () => {
    render(NewPage, {
      props: {
        data: { group: { id: "g1", name: "Village" }, mode: "proposer", initial: formValues(), projects: [], breadcrumb: [] } as never,
        form: { values: formValues({ titre: "Gardé" }), error: "Le titre est obligatoire." } as never,
      },
    });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Proposer un événement");
    expect(screen.getByLabelText(/Titre/)).toHaveValue("Gardé");
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
