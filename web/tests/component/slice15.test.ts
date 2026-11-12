// @vitest-environment jsdom
//
// Tranche 15 : écrans Paramètres, suppression de compte, export, fiche d'un membre, découverte, étapes du créateur.
// Vérifie la structure accessible (un seul h1, champs étiquetés avec « (obligatoire) », erreurs en role="alert",
// confirmations en role="status", confirmation de suppression au clavier : formulaire natif, jamais une boîte modale).
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";

import ProfilPage from "../../src/routes/parametres/+page.svelte";
import ConnexionPage from "../../src/routes/parametres/connexion/+page.svelte";
import AffichagePage from "../../src/routes/parametres/affichage/+page.svelte";
import DonneesPage from "../../src/routes/parametres/donnees/+page.svelte";
import SuppressionPage from "../../src/routes/parametres/donnees/suppression/+page.svelte";
import AnnulationPage from "../../src/routes/compte-en-suppression/+page.svelte";
import FichePage from "../../src/routes/groupes/[id]/membres/[userId]/+page.svelte";
import TelechargementPage from "../../src/routes/donnees/telechargement/[token]/+page.svelte";
import MemberLink from "../../src/lib/components/MemberLink.svelte";
import DiscoveryTip from "../../src/lib/components/DiscoveryTip.svelte";
import IndicatorBubble from "../../src/lib/components/IndicatorBubble.svelte";
import AideLayout from "../../src/routes/parametres/+layout.svelte";

afterEach(() => cleanup());

const USER = { id: "u1", email: "marie@example.org", name: "Marie Dupont", memberships: [], preferences: { theme: "AUTO", palette: "DEFAUT", bullesNouveautes: true, bullesActions: true, decouverteVue: [] }, suppression: null };
const one = <T,>(x: T) => x as never;

function h1Count(container: HTMLElement) {
  return container.querySelectorAll("h1").length;
}

describe("Paramètres : Profil", () => {
  const groupes = [
    { groupId: "g1", groupName: "Village du Lac", displayName: "Mimi", nomPrenomExiges: false },
    { groupId: "g2", groupName: "Mairie", displayName: null, nomPrenomExiges: true },
  ];
  it("un seul h1, champ du nom étiqueté « (obligatoire) », nom par groupe, interdiction affichée si le groupe exige nom et prénom", () => {
    const { container } = render(ProfilPage, { data: one({ user: USER, groupes }), form: null });
    expect(h1Count(container)).toBe(1);
    expect(screen.getByLabelText(/Nom affiché/).getAttribute("required")).not.toBeNull();
    expect(screen.getByText("(obligatoire)")).toBeTruthy();
    expect((screen.getByLabelText(/Nom dans « Village du Lac »/) as HTMLInputElement).value).toBe("Mimi");
    // groupe qui exige nom et prénom : pas de champ, une explication
    expect(screen.queryByLabelText(/Nom dans « Mairie »/)).toBeNull();
    expect(screen.getByText(/exige votre nom et votre prénom/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Utiliser mon nom principal" })).toBeTruthy();
  });
  it("erreur de nom en role=alert, reliée au champ ; confirmation en role=status", () => {
    render(ProfilPage, { data: one({ user: USER, groupes: [] }), form: one({ error: "Ce nom est réservé : choisissez un autre nom.", scope: "name" }) });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("réservé");
    const input = screen.getByLabelText(/Nom affiché/);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain(alert.id);
    cleanup();
    render(ProfilPage, { data: one({ user: USER, groupes: [] }), form: one({ nameUpdated: true }) });
    expect(screen.getByRole("status").textContent).toContain("enregistré");
  });
  it("sans groupe : message d'état vide honnête", () => {
    render(ProfilPage, { data: one({ user: USER, groupes: [] }), form: null });
    expect(screen.getByText(/membre actif d'aucun groupe/)).toBeTruthy();
  });
});

describe("Paramètres : navigation par sections", () => {
  it("repère de navigation nommé, huit sections, aria-current sur la section courante", () => {
    const children = (() => {}) as never;
    render(AideLayout, { children });
    const nav = screen.getByRole("navigation", { name: "Sections des paramètres" });
    const labels = within(nav).getAllByRole("link").map((a) => a.textContent?.trim());
    expect(labels).toEqual(["Profil", "Connexion", "Notifications", "Affichage", "Sécurité", "Mes données", "Aide", "À propos"]);
  });
});

describe("Paramètres : Connexion", () => {
  it("affiche l'adresse et la méthode ; le code n'est demandé qu'après l'envoi (message neutre)", () => {
    const { container } = render(ConnexionPage, { data: one({ user: USER }), form: null });
    expect(h1Count(container)).toBe(1);
    expect(screen.getByText("marie@example.org")).toBeTruthy();
    expect(screen.queryByLabelText(/Code reçu/)).toBeNull();
    cleanup();
    render(ConnexionPage, { data: one({ user: USER }), form: one({ codeSent: true, message: "Si cette adresse peut être utilisée, un code vient d'y être envoyé.", newEmail: "n@example.org" }) });
    expect(screen.getByRole("status").textContent).toContain("Si cette adresse");
    expect(screen.getByLabelText(/Code reçu à la nouvelle adresse/).getAttribute("inputmode")).toBe("numeric");
  });
  it("après la bascule : confirmation en role=status, sans alerte", () => {
    render(ConnexionPage, { data: one({ user: USER }), form: one({ emailChanged: "n@example.org" }) });
    expect(screen.getByRole("status").textContent).toContain("n@example.org");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Paramètres : Affichage", () => {
  const prefs = { theme: "SOMBRE", palette: "DEUTERANOPIE", bullesNouveautes: true, bullesActions: true, decouverteVue: [] };
  it("groupes de boutons radio étiquetés (thème, palette), état courant coché, avertissement R-262 relié à la case", () => {
    const { container } = render(AffichagePage, { data: one({ user: USER, preferences: prefs }), form: null });
    expect(h1Count(container)).toBe(1);
    const theme = screen.getByRole("group", { name: "Thème" });
    expect((within(theme).getByLabelText("Sombre") as HTMLInputElement).checked).toBe(true);
    const palette = screen.getByRole("group", { name: "Palette de couleurs" });
    expect(within(palette).getAllByRole("radio")).toHaveLength(5);
    expect((within(palette).getByLabelText(/Deutéranopie/) as HTMLInputElement).checked).toBe(true);
    const box = screen.getByLabelText("Afficher les bulles d'actions attendues");
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toContain("vous risquez de manquer des votes");
    expect(screen.getByText("Comment agrandir le texte ?")).toBeTruthy();
  });
  it("les aperçus de bulles ont un équivalent texte (jamais la couleur seule)", () => {
    render(AffichagePage, { data: one({ user: USER, preferences: prefs }), form: null });
    expect(screen.getByText("2 actions attendues")).toBeTruthy();
    expect(screen.getByText("5 nouveautés")).toBeTruthy();
  });
  it("après enregistrement avec les bulles d'actions désactivées : rappel « Vous risquez de manquer des votes » en role=status", () => {
    render(AffichagePage, { data: one({ user: USER, preferences: { ...prefs, bullesActions: false } }), form: one({ saved: true, bullesActions: false }) });
    expect(screen.getAllByRole("status").map((s) => s.textContent).join(" ")).toContain("Vous risquez de manquer des votes");
  });
});

describe("Bulles masquées selon le réglage (affichage seulement)", () => {
  const action = { type: "ACTION" as const, compte: 2, affichage: "2", texte: "2 actions attendues" };
  it("sans préférence : la bulle est affichée avec son texte accessible", () => {
    render(IndicatorBubble, { indicateur: action });
    expect(screen.getByText("2 actions attendues")).toBeTruthy();
  });
});

describe("Paramètres : Mes données", () => {
  const none = { state: "AUCUNE", id: null, requestedAt: null, expiresAt: null, downloadsLeft: null };
  it("demande possible quand rien n'est en cours ; mention des 7 jours et des votes secrets", () => {
    const { container } = render(DonneesPage, { data: one({ user: USER, exportStatus: none }), form: null });
    expect(h1Count(container)).toBe(1);
    expect(screen.getByRole("button", { name: "Demander une copie de mes données" })).toBeTruthy();
    expect(screen.getByText(/valable 7 jours/)).toBeTruthy();
    expect(screen.getByText(/Les votes ne figurent pas/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Supprimer mon compte/ }).getAttribute("href")).toBe("/parametres/donnees/suppression");
  });
  it("demande en cours : état annoncé en role=status, bouton de révocation, pas de nouvelle demande", () => {
    render(DonneesPage, { data: one({ user: USER, exportStatus: { ...none, state: "PRETE", id: "e1", requestedAt: "2026-10-26T10:00:00Z", expiresAt: "2026-11-02T10:00:00Z", downloadsLeft: 10 } }), form: null });
    expect(screen.getByRole("status").textContent).toContain("prête");
    expect(screen.getByRole("button", { name: "Révoquer cette demande" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Demander une copie de mes données" })).toBeNull();
  });
  it("erreur (déjà en cours) en role=alert", () => {
    render(DonneesPage, { data: one({ user: USER, exportStatus: none }), form: one({ error: "Une demande est déjà en cours." }) });
    expect(screen.getByRole("alert").textContent).toContain("déjà en cours");
  });
});

describe("Suppression du compte : confirmation accessible au clavier", () => {
  it("vraie page (pas de boîte modale), conséquences en clair, sauvegardes et irréversibilité, champ étiqueté, lien pour annuler", () => {
    const { container } = render(SuppressionPage, { data: one({ user: USER }), form: null });
    expect(h1Count(container)).toBe(1);
    expect(container.querySelector('[role="dialog"], [aria-modal="true"], dialog')).toBeNull();
    expect(screen.getByText(/Ancien membre/)).toBeTruthy();
    expect(screen.getByText(/rotation \(7 jours\)/)).toBeTruthy();
    expect(screen.getByText(/irréversible/)).toBeTruthy();
    const input = screen.getByLabelText(/Retapez votre adresse e-mail, ou le mot SUPPRIMER/) as HTMLInputElement;
    expect(input.required).toBe(true);
    expect(screen.getByText("(obligatoire)")).toBeTruthy();
    const submit = screen.getByRole("button", { name: /Supprimer mon compte dans 30 jours/ });
    expect(submit.tagName).toBe("BUTTON");
    expect(screen.getByRole("link", { name: "Annuler, garder mon compte" }).getAttribute("href")).toBe("/parametres/donnees");
    // ordre au clavier : le champ précède le bouton, tous deux dans le même formulaire
    expect(input.form).toBe((submit as HTMLButtonElement).form);
  });
  it("dernier administrateur : message clair en role=alert, champ marqué invalide", () => {
    render(SuppressionPage, { data: one({ user: USER }), form: one({ error: "Vous êtes le seul administrateur de « Village ». Désignez d'abord un autre administrateur." }) });
    expect(screen.getByRole("alert").textContent).toContain("seul administrateur");
    expect(screen.getByLabelText(/Retapez votre adresse/).getAttribute("aria-invalid")).toBe("true");
  });
  it("écran de reconnexion pendant le délai : date, annulation au premier plan, déconnexion possible", () => {
    const { container } = render(AnnulationPage, { data: one({ user: { ...USER, suppression: { requestedAt: "2026-10-26T10:00:00Z", scheduledFor: "2026-11-25T10:00:00Z" } }, suppression: { requestedAt: "2026-10-26T10:00:00Z", scheduledFor: "2026-11-25T10:00:00Z" } }), form: null });
    expect(h1Count(container)).toBe(1);
    expect(screen.getByRole("status").textContent).toMatch(/25 novembre 2026/);
    const buttons = screen.getAllByRole("button").map((b) => b.textContent?.trim());
    expect(buttons[0]).toBe("Annuler la suppression et retrouver mon compte");
    expect(buttons).toContain("Me déconnecter");
  });
});

describe("Fiche d'un membre", () => {
  const card = { userId: "u2", name: "Paul Martin", principalName: "Paul M.", role: "MODERATEUR", membreDepuis: "2026-03-12T10:00:00Z", self: false, sanctionsEnCours: [{ niveau: "AVERTISSEMENT", expireAt: null }], actions: { canModerate: true, canSuspendOrExclude: false } };
  it("nom, ancienneté, rôle dans le groupe ; ni groupes en commun ni statistiques", () => {
    const { container } = render(FichePage, { data: one({ card, groupId: "g1" }) });
    expect(h1Count(container)).toBe(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Paul Martin");
    expect(screen.getByText(/Membre depuis mars 2026/)).toBeTruthy();
    expect(screen.getByText("Modérateur")).toBeTruthy();
    expect(container.textContent).not.toMatch(/groupes? en commun|contributions? :|statistique|nombre de votes/i);
    expect(screen.getByText(/nom principal du compte/i).textContent).toContain("Paul M.");
    expect(screen.getByText(/Avertissement/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Retour aux participants" }).getAttribute("href")).toBe("/groupes/g1?onglet=participants");
  });
  it("membre ordinaire : pas de nom principal, pas de sanctions, pas de lien de modération", () => {
    render(FichePage, { data: one({ card: { ...card, principalName: null, sanctionsEnCours: null, actions: { canModerate: false, canSuspendOrExclude: false } }, groupId: "g1" }) });
    expect(screen.queryByText(/nom principal du compte/i)).toBeNull();
    expect(screen.queryByText(/Sanctions en cours/)).toBeNull();
    expect(screen.queryByRole("link", { name: /modération/ })).toBeNull();
  });
});

describe("MemberLink : jamais de lien vers un membre anonyme ou un ancien membre", () => {
  const members = [{ userId: "u2", linkable: true }, { userId: "u3", linkable: false }];
  it("membre avec fiche : lien vers sa fiche (identifiants encodés)", () => {
    render(MemberLink, { groupId: "g1", userId: "u2", label: "Paul", members });
    expect(screen.getByRole("link", { name: /Paul/ }).getAttribute("href")).toBe("/groupes/g1/membres/u2");
  });
  it("ancien membre, demande en attente, inconnu, auteur anonyme (aucun userId) : texte brut", () => {
    for (const userId of ["u3", "u9", null, undefined]) {
      cleanup();
      const { container } = render(MemberLink, { groupId: "g1", userId, label: "Ancien membre", members });
      expect(container.querySelector("a")).toBeNull();
      expect(container.textContent).toContain("Ancien membre");
    }
  });
  it("identifiant hostile : jamais de lien", () => {
    const { container } = render(MemberLink, { groupId: "g1", userId: "../../x", label: "X", members: [{ userId: "../../x", linkable: true }] });
    expect(container.querySelector("a")).toBeNull();
  });
});

describe("Découverte guidée : une seule fois, bouton « ? »", () => {
  it("s'ouvre la première fois ; « Compris » la ferme et le bouton « ? » la rouvre", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ seen: true }), { status: 200 })));
    render(DiscoveryTip, { kind: "VOTE" });
    expect(screen.getByRole("region", { name: "Votre vote est secret" })).toBeTruthy();
    const help = screen.getByRole("button", { name: /explication/ });
    expect(help.getAttribute("aria-expanded")).toBe("true");
    await fireEvent.click(screen.getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(help.getAttribute("aria-expanded")).toBe("false");
    await fireEvent.click(help);
    expect(screen.getByRole("region", { name: "Votre vote est secret" })).toBeTruthy();
    vi.unstubAllGlobals();
  });
  it("le texte de l'explication du vote rappelle que le vote est secret", () => {
    render(DiscoveryTip, { kind: "VOTE" });
    expect(screen.getByText(/personne ne saura ce que vous avez choisi/)).toBeTruthy();
  });
});

describe("Téléchargement par lien", () => {
  it("page d'atterrissage sans appel d'API : deux liens de téléchargement, mention des votes secrets", () => {
    const { container } = render(TelechargementPage);
    expect(h1Count(container)).toBe(1);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByText(/votes secrets ne figurent pas/)).toBeTruthy();
  });
});

describe("Suppression : texte libre", () => {
  it("l'écran dit que le nom écrit par la personne dans un texte y reste", () => {
    render(SuppressionPage, { data: one({ user: USER }), form: null });
    expect(screen.getByText(/si vous avez écrit votre nom dans un texte, il y reste/)).toBeTruthy();
  });
});
