// @vitest-environment jsdom
//
// Tranche 12 : pages des personnes SANS compte (lien public en lecture seule, réponse à une invitation, opposition, demande
// d'adhésion). Accessibilité : h1 unique, formulaire étiqueté (fieldset / legend, label), erreurs en role=alert, région status
// toujours présente, mentions « qui vous écrit / à quoi servent vos données / supprimer » lisibles, texte utilisateur affiché en
// texte (jamais interprété), aucune interaction sur la page en lecture seule.
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import type { InvitationViewDto, PublicLinkViewDto } from "@laccord/api/contract";

import LinkPage from "../../src/routes/p/[token]/+page.svelte";
import JoinPage from "../../src/routes/p/[token]/rejoindre/+page.svelte";
import InvitationPage from "../../src/routes/i/[token]/+page.svelte";
import ErasedPage from "../../src/routes/i/[token]/supprime/+page.svelte";
import ConfirmErasePage from "../../src/routes/i/[token]/supprimer/+page.svelte";
import OptOutPage from "../../src/routes/ne-plus-ecrire/[token]/+page.svelte";
import OptOutDonePage from "../../src/routes/ne-plus-ecrire/[token]/fait/+page.svelte";

afterEach(() => cleanup());

const TOKEN = "t".repeat(43);
const NOW = "2026-10-20T10:00:00.000Z";

function annonce(over: Partial<PublicLinkViewDto> = {}): PublicLinkViewDto {
  return {
    type: "ANNONCE",
    groupe: "Village du Lac",
    titre: "Coupure d'eau <b>mardi</b>",
    texte: "L'eau sera coupée de 9 h à 12 h.\nPrévoir des réserves. <script>alert(1)</script>",
    niveau: "IMPORTANT",
    publieLe: "2026-10-19T08:00:00.000Z",
    categorie: null,
    debut: null,
    fin: null,
    lieu: null,
    statut: null,
    ...over,
  };
}

function evenementPublic(over: Partial<PublicLinkViewDto> = {}): PublicLinkViewDto {
  return {
    type: "EVENEMENT",
    groupe: "Village du Lac",
    titre: "Repas des anciens",
    texte: "Apportez un plat.",
    niveau: null,
    publieLe: null,
    categorie: "FETE",
    debut: "2026-11-15T11:00:00.000Z",
    fin: "2026-11-15T14:00:00.000Z",
    lieu: "Salle des fêtes",
    statut: "A_VENIR",
    ...over,
  };
}

function invitationEvent(over: Partial<NonNullable<InvitationViewDto["evenement"]>> = {}, top: Partial<InvitationViewDto> = {}): InvitationViewDto {
  return {
    type: "EVENEMENT",
    groupe: "Village du Lac",
    invitePar: "Alice",
    nom: "Marie",
    evenement: {
      titre: "Repas des anciens",
      description: "Apportez un plat.",
      categorie: "FETE",
      debut: "2026-11-15T11:00:00.000Z",
      fin: "2026-11-15T14:00:00.000Z",
      lieu: "Salle des fêtes",
      statut: "A_VENIR",
      peutRepondre: true,
      reponseAvant: "2026-11-15T11:00:00.000Z",
      personnesMax: 5,
      reponse: null,
      ...over,
    },
    sondage: null,
    ...top,
  };
}

function invitationPoll(over: Partial<NonNullable<InvitationViewDto["sondage"]>> = {}): InvitationViewDto {
  return {
    type: "SONDAGE",
    groupe: "Village du Lac",
    invitePar: null,
    nom: null,
    evenement: null,
    sondage: {
      question: "Quel thème pour la fête ?",
      format: "CHOIX",
      multiple: false,
      anonyme: false,
      fin: "2026-10-23T10:00:00.000Z",
      options: ["Années 80", "Médiéval", "Western"].map((label, position) => ({ id: `o${position + 1}`, position, label, debut: null, fin: null })),
      peutRepondre: true,
      aRepondu: false,
      reponses: null,
      ...over,
    },
  };
}

const invitationData = (invitation: InvitationViewDto) => ({ invitation, token: TOKEN, now: NOW });

describe("lien public en lecture seule (/p/<jeton>)", () => {
  it("annonce : un seul h1, texte affiché comme texte, niveau dit par un mot, aucune interaction, lien d'adhésion", () => {
    const { container } = render(LinkPage, { props: { data: { lien: annonce(), joinHref: `/p/${TOKEN}/rejoindre` } } as never });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Coupure d'eau <b>mardi</b>");
    // Le HTML saisi n'est jamais interprété.
    expect(container.querySelector("h1 b")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText(/alert\(1\)/)).toBeTruthy();
    expect(screen.getByText("Important")).toBeTruthy();
    expect(screen.getByText(/Information partagée par le groupe « Village du Lac »/)).toBeTruthy();
    expect(screen.getByText(/lecture seule/)).toBeTruthy();
    expect(container.querySelectorAll("form, button, input, textarea, select")).toHaveLength(0);
    const join = screen.getByRole("link", { name: "Rejoindre le groupe dans l'application" });
    expect(join.getAttribute("href")).toBe(`/p/${TOKEN}/rejoindre`);
    expect(document.title).toContain("Coupure d'eau");
    expect(document.querySelector("meta[name=robots]")?.getAttribute("content")).toBe("noindex, nofollow");
  });

  it("événement : date, heure et lieu en texte ; statut Annulé dit par un mot ET une phrase ; aucun participant", () => {
    render(LinkPage, { props: { data: { lien: evenementPublic({ statut: "ANNULE" }), joinHref: `/p/${TOKEN}/rejoindre` } } as never });
    expect(screen.getByText("Annulé")).toBeTruthy();
    expect(screen.getByText("Cet événement est annulé.")).toBeTruthy();
    expect(screen.getByText("Salle des fêtes")).toBeTruthy();
    expect(screen.getByText(/dimanche 15 novembre/)).toBeTruthy();
    expect(screen.queryByText(/participant|inscrit|places/i)).toBeNull();
  });

  it("événement terminé : statut et phrase « terminé »", () => {
    render(LinkPage, { props: { data: { lien: evenementPublic({ statut: "TERMINE" }), joinHref: "/x" } } as never });
    expect(screen.getByText("Terminé")).toBeTruthy();
    expect(screen.getByText("Cet événement est terminé.")).toBeTruthy();
  });
});

describe("réponse à une invitation (/i/<jeton>)", () => {
  it("événement : h1 unique, qui vous écrit, à quoi servent vos données, suppression, opposition, formulaire étiqueté, région status toujours présente", () => {
    render(InvitationPage, { props: { data: invitationData(invitationEvent()), form: null } as never });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Repas des anciens");
    expect(screen.getByText(/Alice \(groupe « Village du Lac »\) vous invite à cet événement\. Invitation adressée à Marie\./)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Qui vous écrit, et vos données" })).toBeTruthy();
    expect(screen.getByText(/servent uniquement à organiser cet événement/)).toBeTruthy();
    expect(screen.getByText(/supprimées 30 jours après la fin de l'événement/)).toBeTruthy();
    expect(screen.getByText(/Aucun compte n'est nécessaire/)).toBeTruthy();
    expect(screen.getByLabelText(/Nombre de personnes/)).toBeTruthy();
    for (const name of ["Je viens", "Peut-être", "Je ne viens pas"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    // Suppression : un LIEN vers une page de confirmation (jamais un bouton qui efface d'un clic accidentel).
    expect(screen.queryByRole("button", { name: /Supprimer mes données/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Supprimer mes données/ }).getAttribute("href")).toBe(`/i/${TOKEN}/supprimer`);
    expect(screen.getByRole("group", { name: "Choisissez une réponse" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Ne plus jamais recevoir d'invitation/ }).getAttribute("href")).toBe(`/ne-plus-ecrire/${TOKEN}`);
    // L'invité extérieur n'occupe aucune place : le texte du champ ne parle pas de places.
    expect(screen.queryByText(/compte dans les places/)).toBeNull();
    expect(screen.getAllByRole("status").length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector("meta[name=robots]")?.getAttribute("content")).toBe("noindex, nofollow");
  });

  it("réponse enregistrée : message dans une région status ; réponse actuelle dite en toutes lettres et bouton enfoncé", () => {
    render(InvitationPage, {
      props: {
        data: invitationData(invitationEvent({ reponse: { reponse: "VIENT", personnes: 3 } })),
        form: { scope: "reponse", message: "Réponse enregistrée : Je viens (3 personnes)." },
      } as never,
    });
    expect(screen.getByText("Vous venez (3 personnes).")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Je viens/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Réponse enregistrée : Je viens (3 personnes).").getAttribute("role")).toBe("status");
  });

  it("erreur : message dans une alerte (role=alert), jamais dans la région status", () => {
    render(InvitationPage, { props: { data: invitationData(invitationEvent()), form: { scope: "reponse", error: "Le nombre de personnes doit être compris entre 1 et 5." } } as never });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Le nombre de personnes doit être compris entre 1 et 5.");
  });

  it("l'événement a commencé : on lit mais on ne peut plus répondre (message clair, aucun bouton de réponse)", () => {
    render(InvitationPage, { props: { data: invitationData(invitationEvent({ peutRepondre: false, statut: "EN_COURS" })), form: null } as never });
    expect(screen.getByText(/Les réponses sont closes/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Je viens" })).toBeNull();
    expect(screen.getByRole("link", { name: /Supprimer mes données/ })).toBeTruthy();
  });

  it("sondage nominatif : fieldset / legend, options en boutons radio, mention « réponses nominatives », texte des données adapté", () => {
    render(InvitationPage, { props: { data: invitationData(invitationPoll()), form: null } as never });
    expect(screen.getByRole("group", { name: /Choisissez une réponse/ })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByText("Réponses nominatives")).toBeTruthy();
    expect(screen.getByText(/visibles des organisateurs du groupe \(le sondage est nominatif\)/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Répondre" })).toBeTruthy();
    // Sans nom d'invitant : le groupe seul écrit.
    expect(screen.getByText(/Le groupe « Village du Lac » vous invite à répondre à ce sondage/)).toBeTruthy();
  });

  it("sondage anonyme : la réponse est chiffrée puis scellée sans lien avec l'adresse, dit AVANT de répondre", () => {
    render(InvitationPage, { props: { data: invitationData(invitationPoll({ anonyme: true })), form: null } as never });
    expect(screen.getByText("Sondage anonyme")).toBeTruthy();
    expect(screen.getByText(/votre réponse est chiffrée par le serveur, puis mise sous scellé/)).toBeTruthy();
  });

  it("sondage de dates : vrai tableau avec en-têtes, une valeur par date", () => {
    const poll = invitationPoll({
      format: "DATES",
      options: [
        { id: "d1", position: 0, label: null, debut: "2026-11-14T17:00:00.000Z", fin: null },
        { id: "d2", position: 1, label: null, debut: "2026-11-15T17:00:00.000Z", fin: null },
      ],
    });
    render(InvitationPage, { props: { data: invitationData(poll), form: null } as never });
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Date", "Oui", "Si besoin", "Non"]);
    expect(within(table).getAllByRole("rowheader")).toHaveLength(2);
  });

  it("page de confirmation de la suppression : explication, bouton explicite, retour possible, alerte en cas d'erreur", () => {
    render(ConfirmErasePage, { props: { data: { token: TOKEN }, form: { scope: "donnees", error: "Trop de demandes en peu de temps." } } as never });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Supprimer mes données ?");
    expect(screen.getByText(/vous ne pourrez pas\s+revenir en arrière/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Oui, supprimer mes données" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Non, revenir à ma réponse" }).getAttribute("href")).toBe(`/i/${TOKEN}`);
    expect(screen.getByRole("alert").textContent).toBe("Trop de demandes en peu de temps.");
  });

  it("sondage de dates : le tableau de reponses est dans un fieldset avec sa legende", () => {
    render(InvitationPage, { props: { data: invitationData(invitationPoll({ format: "DATES", options: [
      { id: "d1", position: 0, label: null, debut: "2026-11-02T18:00:00.000Z", fin: null },
      { id: "d2", position: 1, label: null, debut: "2026-11-09T18:00:00.000Z", fin: null },
    ] } as never)), form: null } as never });
    expect(screen.getByRole("group", { name: /Votre disponibilité pour chaque date/ })).toBeTruthy();
  });

  it("un nom d'invité hostile reste du texte", () => {
    const { container } = render(InvitationPage, {
      props: { data: invitationData(invitationEvent({}, { nom: "<img src=x onerror=alert(1)>", invitePar: "<script>x</script>" })), form: null } as never,
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("article script")).toBeNull();
  });
});

describe("opposition, adhésion et confirmations", () => {
  it("opposition : h1 unique, explication, bouton de confirmation (rien n'est enregistré par la simple ouverture), alerte en cas d'erreur", () => {
    render(OptOutPage, { props: { data: { token: TOKEN }, form: { error: "Trop de demandes en peu de temps." } } as never });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText(/ne pourra\s+plus jamais recevoir d'invitation/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ne plus jamais m'écrire" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Trop de demandes en peu de temps.");
  });

  it("pages de confirmation : h1 et message en région status", () => {
    render(ErasedPage);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Vos données sont supprimées");
    expect(screen.getByRole("status")).toBeTruthy();
    cleanup();
    render(OptOutDonePage);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("C'est noté : plus aucune invitation");
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("rejoindre : sans session, lien de connexion ; avec session, formulaire ; après la demande, statut dit en texte", () => {
    render(JoinPage, { props: { data: { groupe: "Village du Lac", user: null }, form: null } as never });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rejoindre le groupe « Village du Lac »");
    // Un bouton de formulaire (POST), pas un lien : la destination n'est mémorisée qu'au clic, jamais par un simple GET.
    expect(screen.queryByRole("link", { name: "Se connecter pour rejoindre" })).toBeNull();
    expect(screen.getByRole("button", { name: "Se connecter pour rejoindre" }).closest("form")?.getAttribute("method")).toBe("post");
    cleanup();
    render(JoinPage, { props: { data: { groupe: "Village du Lac", user: { id: "u1", name: "Bob", memberships: [] } }, form: null } as never });
    expect(screen.getByRole("button", { name: "Demander à rejoindre" })).toBeTruthy();
    cleanup();
    render(JoinPage, { props: { data: { groupe: "Village du Lac", user: { id: "u1", name: "Bob", memberships: [] } }, form: { joined: true, groupe: "Village du Lac", statut: "EN_ATTENTE" } } as never });
    expect(screen.getByRole("status").textContent).toMatch(/en attente de validation par un administrateur/);
    cleanup();
    render(JoinPage, { props: { data: { groupe: "Village du Lac", user: { id: "u1", name: "Bob", memberships: [] } }, form: { error: "Votre adhésion à ce groupe est suspendue." } } as never });
    expect(screen.getByRole("alert").textContent).toBe("Votre adhésion à ce groupe est suspendue.");
  });
});
