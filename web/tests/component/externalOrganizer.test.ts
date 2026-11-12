// @vitest-environment jsdom
//
// Tranche 12 : interface des organisateurs (onglets « Partage » et « Invités »). Accessibilité : vrais tableaux (légende, en-têtes
// de colonnes et de lignes), statuts dits en texte, mention « Invité extérieur », actions étiquetées par la personne concernée, erreurs
// en role=alert avec champ marqué invalide, région status toujours présente, jeton du lien affiché UNE fois.
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import type { InvitationSummaryDto, PublicLinkSummaryDto } from "@laccord/api/contract";

import InvitationsSection from "../../src/lib/components/InvitationsSection.svelte";
import PublicLinksSection from "../../src/lib/components/PublicLinksSection.svelte";
import AnnouncementSharePage from "../../src/routes/groupes/[id]/annonces/[announcementId]/partage/+page.svelte";
import EventInvitesPage from "../../src/routes/groupes/[id]/evenements/[eventId]/invites/+page.svelte";
import PollInvitesPage from "../../src/routes/groupes/[id]/sondages/[pollId]/invites/+page.svelte";
import { canActOnInvitation, EXTERNAL_LABEL, invitationAnswerText } from "../../src/lib/externalAccess";

afterEach(() => cleanup());

const NOW = new Date("2026-10-20T10:00:00.000Z");

function inv(over: Partial<InvitationSummaryDto> = {}): InvitationSummaryDto {
  return {
    id: "i1",
    cible: "EVENEMENT",
    cibleId: "e1",
    email: "marie@example.test",
    nom: "Marie",
    statut: "ACTIVE",
    envoi: "ENVOYE",
    createdAt: "2026-10-19T08:00:00.000Z",
    expireAt: "2026-11-15T14:00:00.000Z",
    aRepondu: false,
    reponse: null,
    choix: null,
    exterieur: true,
    ...over,
  };
}

function link(over: Partial<PublicLinkSummaryDto> = {}): PublicLinkSummaryDto {
  return { id: "l1", cible: "ANNONCE", cibleId: "a1", statut: "ACTIF", expiresAt: null, createdAt: "2026-10-19T08:00:00.000Z", disabledAt: null, ...over };
}

describe("textes de l'interface des organisateurs", () => {
  it("dit la réponse d'une personne invitée en toutes lettres, sans jamais identifier un bulletin anonyme", () => {
    expect(invitationAnswerText(inv())).toBe("Pas encore de réponse");
    expect(invitationAnswerText(inv({ aRepondu: true, reponse: { reponse: "VIENT", personnes: 3 } }))).toBe("Je viens (3 personnes)");
    expect(invitationAnswerText(inv({ aRepondu: true, reponse: { reponse: "NE_VIENT_PAS", personnes: 1 } }))).toBe("Je ne viens pas");
    const options = [
      { id: "o1", label: "Années 80", startsAt: null, endsAt: null },
      { id: "o2", label: "Médiéval", startsAt: null, endsAt: null },
    ];
    expect(invitationAnswerText(inv({ aRepondu: true, choix: [{ optionId: "o2", valeur: "OUI" }] }), options)).toBe("Médiéval");
    expect(invitationAnswerText(inv({ aRepondu: true, choix: null }))).toMatch(/réponse anonyme/);
    expect(EXTERNAL_LABEL).toBe("Invité extérieur");
  });

  it("seule une invitation active reçoit des actions", () => {
    expect(canActOnInvitation({ statut: "ACTIVE" })).toBe(true);
    for (const statut of ["REMPLACEE", "REVOQUEE", "EXPIREE", "EFFACEE"] as const) expect(canActOnInvitation({ statut })).toBe(false);
  });
});

describe("InvitationsSection", () => {
  it("tableau accessible : légende, en-têtes, en-tête de ligne avec adresse, nom et mention « Invité extérieur », statuts en texte", () => {
    render(InvitationsSection, {
      props: {
        invitations: [inv(), inv({ id: "i2", email: null, nom: null, statut: "EFFACEE", envoi: "ENVOYE" }), inv({ id: "i3", email: "paul@example.test", nom: null, envoi: "A_RENVOYER" })],
        now: NOW,
        subject: "à cet événement",
      },
    });
    const table = screen.getByRole("table");
    expect(within(table).getByText("Personnes invitées (3)")).toBeTruthy();
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Personne", "Statut", "Réponse", "Actions"]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    const first = within(rows[1] as HTMLElement);
    expect(first.getByRole("rowheader").textContent).toContain("marie@example.test");
    expect(first.getByRole("rowheader").textContent).toContain("Marie");
    expect(first.getByText("Invité extérieur")).toBeTruthy();
    expect(first.getByText("Active")).toBeTruthy();
    expect(first.getByText("E-mail envoyé")).toBeTruthy();
    // Adresse effacée : dite en texte, aucune action.
    const erased = within(rows[2] as HTMLElement);
    expect(erased.getByText("Adresse effacée")).toBeTruthy();
    expect(erased.getByText("Données effacées")).toBeTruthy();
    expect(erased.queryByRole("button")).toBeNull();
    // Échec d'envoi : état « à renvoyer » dit par des mots, l'invitation reste active.
    expect(within(rows[3] as HTMLElement).getByText("Envoi échoué : à renvoyer")).toBeTruthy();
  });

  it("actions étiquetées par la personne concernée (pas deux boutons « Renvoyer » indiscernables)", () => {
    render(InvitationsSection, { props: { invitations: [inv(), inv({ id: "i3", email: "paul@example.test" })], now: NOW, subject: "à cet événement" } });
    expect(screen.getByRole("button", { name: "Renvoyer l'invitation à marie@example.test" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Révoquer l'invitation de paul@example.test" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Renvoyer/ })).toHaveLength(2);
  });

  it("formulaire : champs étiquetés, adresse obligatoire, nom facultatif ; saisie conservée après une erreur annoncée par une alerte", () => {
    render(InvitationsSection, { props: { invitations: [], now: NOW, subject: "à cet événement", error: "L'adresse e-mail n'est pas valide.", email: "pas-une-adresse", nom: "Marie" } });
    const email = screen.getByLabelText(/Adresse e-mail/) as HTMLInputElement;
    expect(email.value).toBe("pas-une-adresse");
    expect(email.required).toBe(true);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe("invite-erreur");
    expect((screen.getByLabelText(/Nom/) as HTMLInputElement).value).toBe("Marie");
    expect(screen.getByRole("alert").textContent).toBe("L'adresse e-mail n'est pas valide.");
    expect(screen.getByText("Aucune personne invitée pour le moment.")).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("réponse d'un sondage anonyme : « a répondu » sans contenu ; nominatif : les choix", () => {
    const options = [{ id: "o1", label: "Années 80", startsAt: null, endsAt: null }];
    render(InvitationsSection, {
      props: {
        invitations: [inv({ id: "a", aRepondu: true }), inv({ id: "n", email: "n@example.test", aRepondu: true, choix: [{ optionId: "o1", valeur: "OUI" }] })],
        options,
        now: NOW,
        subject: "à ce sondage",
      },
    });
    expect(screen.getByText(/réponse anonyme/)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Années 80" })).toBeTruthy();
  });

  it("un texte hostile (adresse, nom) reste du texte", () => {
    const { container } = render(InvitationsSection, { props: { invitations: [inv({ nom: "<img src=x onerror=alert(1)>" })], now: NOW, subject: "à cet événement" } });
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("PublicLinksSection", () => {
  it("lien créé : adresse affichée UNE fois avec l'avertissement, champ en lecture seule, copie annoncée", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(PublicLinksSection, { props: { liens: [link()], created: { url: "http://localhost:3000/p/abc" }, message: "Lien public créé.", minDate: "2026-10-20" } });
    expect(screen.getByText(/Copiez-le maintenant : il ne sera plus affiché ensuite/)).toBeTruthy();
    const url = screen.getByLabelText("Adresse du lien") as HTMLInputElement;
    expect(url.readOnly).toBe(true);
    expect(url.value).toBe("http://localhost:3000/p/abc");
    await fireEvent.click(screen.getByRole("button", { name: "Copier le lien" }));
    expect(writeText).toHaveBeenCalledWith("http://localhost:3000/p/abc");
    expect(await screen.findByText("Lien copié.")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("« Lien copié. » ne reste pas affiché pour un AUTRE lien (nouvelle création)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { rerender } = render(PublicLinksSection, { props: { liens: [link()], created: { url: "http://localhost:3000/p/abc" }, minDate: "2026-10-20" } });
    await fireEvent.click(screen.getByRole("button", { name: "Copier le lien" }));
    expect(await screen.findByText("Lien copié.")).toBeTruthy();
    await rerender({ liens: [link()], created: { url: "http://localhost:3000/p/autre" }, minDate: "2026-10-20" });
    expect(screen.queryByText("Lien copié.")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("liste : statut en texte, échéance, « Désactiver » seulement pour un lien actif, étiqueté par sa date", () => {
    render(PublicLinksSection, {
      props: {
        liens: [link(), link({ id: "l2", statut: "EXPIRE", expiresAt: "2026-10-01T10:00:00.000Z" }), link({ id: "l3", statut: "DESACTIVE", disabledAt: "2026-10-18T10:00:00.000Z" })],
        minDate: "2026-10-20",
      },
    });
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Créé le", "Statut", "Échéance", "Action"]);
    expect(within(table).getByText("Actif")).toBeTruthy();
    expect(within(table).getByText("Expiré")).toBeTruthy();
    expect(within(table).getByText("Désactivé")).toBeTruthy();
    expect(within(table).getAllByText("Sans date d'expiration")).toHaveLength(2);
    expect(within(table).getAllByRole("button", { name: /Désactiver le lien créé le/ })).toHaveLength(1);
    expect(within(table).getAllByText("Aucune action")).toHaveLength(2);
  });

  it("formulaire : échéance facultative (date minimale), erreur en alerte, aucun jeton dans la liste", () => {
    const { container } = render(PublicLinksSection, { props: { liens: [], error: "Cet élément a déjà 10 liens publics actifs.", minDate: "2026-10-20" } });
    const date = screen.getByLabelText(/Expire le/) as HTMLInputElement;
    expect(date.type).toBe("date");
    expect(date.min).toBe("2026-10-20");
    expect(date.required).toBe(false);
    expect(screen.getByRole("alert").textContent).toBe("Cet élément a déjà 10 liens publics actifs.");
    expect(container.querySelector("#lien-url")).toBeNull();
    expect(screen.getByText("Aucun lien public pour le moment.")).toBeTruthy();
  });
});

describe("pages d'organisation", () => {
  it("annonce : h1, lien public seulement (pas d'invitation individuelle)", () => {
    render(AnnouncementSharePage, {
      props: { data: { group: { id: "g1", name: "Village" }, annonce: { id: "a1", titre: "Coupure d'eau" }, liens: [link()], minDate: "2026-10-20" }, form: null } as never,
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Partager l'annonce");
    expect(screen.getByRole("heading", { level: 2, name: "Lien public en lecture seule" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Inviter une personne/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Retour à l'annonce" }).getAttribute("href")).toBe("/groupes/g1/annonces/a1");
  });

  it("événement : invitations ET lien public ; précise que les réponses n'occupent aucune place", () => {
    render(EventInvitesPage, {
      props: {
        data: {
          group: { id: "g1", name: "Village" },
          evenement: { id: "e1", titre: "Repas", placesMax: 20 },
          liens: [],
          invitations: [inv()],
          totaux: { lignes: [{ reponse: "VIENT", repondants: 2, personnes: 5 }] },
          now: NOW.toISOString(),
          minDate: "2026-10-20",
        },
        form: { scope: "invites", message: "Invitation créée : l'e-mail part dans un instant." },
      } as never,
    });
    // Totaux des invités extérieurs a côté de la capacité (ils n'occupent aucune place).
    expect(screen.getByRole("heading", { level: 2, name: "Invités extérieurs : totaux" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "Je viens 2 5" })).toBeTruthy();
    expect(screen.getByText(/Capacité de l'événement : 20 places/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Invités extérieurs et lien public");
    expect(screen.getAllByText(/n'occupent aucune place/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { level: 2, name: "Inviter une personne sans compte" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Lien public en lecture seule" })).toBeTruthy();
    expect(screen.getByText("Invitation créée : l'e-mail part dans un instant.").getAttribute("role")).toBe("status");
  });

  it("événement : un simple organisateur (sans droit de lien public) ne voit pas la section du lien, avec une explication", () => {
    render(EventInvitesPage, {
      props: {
        data: { group: { id: "g1", name: "Village" }, evenement: { id: "e1", titre: "Repas", placesMax: null }, liens: null, invitations: [], totaux: { lignes: [] }, now: NOW.toISOString(), minDate: "2026-10-20" },
        form: null,
      } as never,
    });
    expect(screen.queryByRole("heading", { level: 2, name: "Lien public en lecture seule" })).toBeNull();
    expect(screen.getByText(/Seuls les administrateurs et les modérateurs du groupe peuvent créer un lien public/)).toBeTruthy();
    expect(screen.getByText(/Aucune réponse d'une personne extérieure/)).toBeTruthy();
  });

  it("sondage : dit si le sondage est anonyme (qui a répondu, jamais quoi)", () => {
    render(PollInvitesPage, {
      props: {
        data: { group: { id: "g1", name: "Village" }, sondage: { id: "p1", question: "Quel thème ?", anonyme: true, options: [] }, invitations: [inv({ cible: "SONDAGE", aRepondu: true })], now: NOW.toISOString() },
        form: null,
      } as never,
    });
    expect(screen.getByText(/vous voyez qui a répondu, jamais ce qu'il a répondu/)).toBeTruthy();
    expect(screen.getByText(/comptées dans les résultats comme celles des membres/)).toBeTruthy();
  });
});
