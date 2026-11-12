// @vitest-environment jsdom
//
// Tranche 12 : page d'erreur NEUTRE des pages publiques. Un lien inconnu, expiré, désactivé ou remplacé affiche toujours le même
// texte (aucun indice sur l'existence du jeton), sans lien vers l'application ; une limite de débit dit combien de temps attendre.
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/svelte";

type PageState = {
  status: number;
  error: { message: string; neutral?: boolean; retryAfter?: number; unavailable?: boolean } | null;
  data: Record<string, unknown>;
  route: { id: string | null };
};
const state = vi.hoisted(() => ({ page: { status: 404, error: null, data: {}, route: { id: "/p/[token]" } } as PageState }));
vi.mock("$app/state", () => ({ page: state.page }));

import ErrorPage from "../../src/routes/+error.svelte";
import { NEUTRAL_LINK_MESSAGE } from "../../src/lib/server/publicApi";

afterEach(() => cleanup());

function show(status: number, error: PageState["error"], routeId: string | null = "/p/[token]") {
  state.page.status = status;
  state.page.error = error;
  state.page.data = { apiDown: false };
  state.page.route = { id: routeId };
  render(ErrorPage);
}

describe("page d'erreur neutre", () => {
  it("lien indisponible : titre, alerte avec le texte neutre, conseil, AUCUN lien vers l'application", () => {
    show(404, { message: NEUTRAL_LINK_MESSAGE, neutral: true });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ce lien n'est pas disponible");
    expect(document.title).toBe("Ce lien n'est pas disponible — Laccord");
    expect(screen.getByRole("alert").textContent).toBe(NEUTRAL_LINK_MESSAGE);
    expect(screen.getByText(/demandez un nouveau lien à la personne qui vous l'a transmis/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("le texte neutre ne dit rien de la cause (ni « expiré » seul, ni « désactivé » seul, ni « introuvable »)", () => {
    show(404, { message: NEUTRAL_LINK_MESSAGE, neutral: true });
    expect(NEUTRAL_LINK_MESSAGE).toMatch(/inconnu, a expiré, a été désactivé ou remplacé/);
    expect(screen.queryByText(/introuvable/i)).toBeNull();
  });

  it("limite de débit : dit combien de secondes attendre, sans lien vers l'application", () => {
    show(429, { message: "Trop de demandes en peu de temps. Patientez un instant avant de réessayer.", retryAfter: 42 });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Un instant, s'il vous plaît");
    expect(screen.getByRole("alert").textContent).toContain("Réessayez dans 42 secondes.");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("une page de l'application garde son lien de retour", () => {
    show(404, { message: "Ce projet est introuvable." }, "/projets/[projectId]");
    expect(screen.getByRole("link", { name: "Revenir à mes groupes" })).toBeTruthy();
  });
});
