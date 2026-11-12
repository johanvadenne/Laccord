// @vitest-environment jsdom
//
// Régression pour le Bug critique #1 de feedback-001.md : modifier un vote
// final déjà soumis pouvait échouer silencieusement (le commentaire se
// mettait à jour, la réponse Pour/Contre/Abstention restait l'ancienne).
//
// Cause : les trois <input type="radio"> utilisaient `checked={results.ownVote
// === "POUR"}` (binding à sens unique), recalculé — et donc réimposé par-dessus
// un clic récent de l'utilisateur — à chaque nouveau rendu déclenché par les
// données serveur (hydratation, navigation...). Corrigé en liant les trois
// radios à une seule variable locale via `bind:group`, initialisée une seule
// fois au montage (voir +page.svelte).
//
// Ce test simule, à l'intérieur du composant (sans environnement Playwright
// complet), le scénario qui a trahi le bug : l'utilisateur clique sur un
// autre choix que son vote déjà enregistré, puis le composant est re-rendu
// avec de nouvelles données serveur reflétant l'ANCIEN vote (ce qu'un cycle
// d'hydratation ou de revalidation produit) — la valeur réellement présente
// dans le <form>, celle qui serait soumise via FormData, doit rester celle du
// dernier clic de l'utilisateur, jamais l'ancienne valeur serveur.
import "@testing-library/svelte/vitest";
import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/svelte";
import Page from "../../src/routes/sujets/[sujetId]/vote-final/+page.svelte";
// Le vrai type généré par SvelteKit pour cette route (voir rootDirs dans
// .svelte-kit/tsconfig.json) : `buildData()` doit lui être structurellement
// conforme, pour que ce test échoue à la compilation si la forme attendue par
// la page change — contrairement à un `as never` qui désactivait toute
// vérification.
import type { PageData } from "../../src/routes/sujets/[sujetId]/vote-final/$types";

const USER: PageData["user"] = {
  id: "user-1",
  email: "test@example.org",
  name: "Test",
  memberships: [{ membershipId: "m-1", groupId: "groupe-1", groupName: "Groupe de test", role: "MEMBRE", status: "ACTIF" }],
};

function buildData(ownVote: "POUR" | "CONTRE" | "ABSTENTION" | null): PageData {
  return {
    user: USER,
    unreadCount: 0,
    apiDown: false,
    nav: { groupes: [], actions: 0, failed: false },
    // Données du layout /sujets/[sujetId] (fil d'Ariane et état "projet clos").
    projectClosedAt: null,
    projectHref: "/projets/projet-1",
    projectName: "Projet de test",
    breadcrumb: [],
    forbidden: false,
    pending: null,
    // La lecture envoyée au navigateur est MINIMISÉE (secret du vote) : seuls les champs affichés existent.
    sujet: { id: "sujet-1", title: "Sujet de test", status: "VOTE_FINAL" },
    results: { revealed: false, ownVote, participantCount: 2, warnLowParticipation: false },
    points: [],
    deadline: null,
    hideBreadcrumb: true,
    isActive: true,
    isAdmin: false,
  };
}

describe("page /sujets/[sujetId]/vote-final — formulaire de vote", () => {
  it("soumet la valeur réellement cliquée par l'utilisateur, même après un nouveau rendu reflétant l'ancien vote serveur", async () => {
    const { container, rerender } = render(Page, { data: buildData("POUR"), form: null });

    const pourRadio = container.querySelector('input[name="valeur"][value="POUR"]') as HTMLInputElement;
    const contreRadio = container.querySelector('input[name="valeur"][value="CONTRE"]') as HTMLInputElement;
    expect(pourRadio.checked).toBe(true);
    expect(contreRadio.checked).toBe(false);

    // L'utilisateur change d'avis et clique sur "Contre".
    await fireEvent.click(contreRadio);
    expect(contreRadio.checked).toBe(true);
    expect(pourRadio.checked).toBe(false);

    // Un nouveau rendu arrive avec les données serveur de l'ANCIEN vote
    // ("POUR") — analogue à ce qui se produit pendant l'hydratation ou une
    // revalidation juste après le clic. Le choix de l'utilisateur ne doit pas
    // être écrasé.
    await rerender({ data: buildData("POUR"), form: null });

    expect(contreRadio.checked).toBe(true);
    expect(pourRadio.checked).toBe(false);

    // La valeur qui serait effectivement envoyée au serveur (celle que
    // `event.request.formData().get("valeur")` lirait côté +page.server.ts)
    // doit correspondre au dernier clic, jamais à l'ancien vote "POUR".
    const form = container.querySelector('form[action="?/voter"]') as HTMLFormElement;
    expect(form).not.toBeNull();
    const formData = new FormData(form);
    expect(formData.get("valeur")).toBe("CONTRE");
  });

  it("n'a aucun radio coché quand l'utilisateur n'a encore jamais voté", () => {
    const { container } = render(Page, { data: buildData(null), form: null });
    const radios = container.querySelectorAll<HTMLInputElement>('input[name="valeur"]');
    expect(radios.length).toBe(3);
    for (const radio of radios) {
      expect(radio.checked).toBe(false);
    }
  });
});

describe("vote final ouvert : cibles tactiles", () => {
  it("chaque choix est un libelle englobant (zone cliquable >= 44 px via la classe choice) autour de sa case", () => {
    const { container } = render(Page, { data: buildData(null), form: null });
    const labels = container.querySelectorAll("label.choice");
    expect(labels).toHaveLength(3);
    for (const label of labels) expect(label.querySelector('input[type="radio"]')).not.toBeNull();
  });
});
