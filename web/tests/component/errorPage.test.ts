// @vitest-environment jsdom
//
// Page d'erreur : titre et repères propres pour chaque statut, « Réessayer » quand le service est indisponible,
// aucune fuite du détail technique.
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";

const state = vi.hoisted(() => ({
  page: { status: 500, error: { message: "" } as { message: string; unavailable?: boolean; sanctionsHref?: string }, data: {} as Record<string, unknown> },
}));
vi.mock("$app/state", () => ({ page: state.page }));

import ErrorPage from "../../src/routes/+error.svelte";

function show(status: number, error: { message: string; unavailable?: boolean; sanctionsHref?: string }, data: Record<string, unknown> = {}) {
  state.page.status = status;
  state.page.error = error;
  state.page.data = data;
  render(ErrorPage);
}

afterEach(() => cleanup());

describe("+error.svelte", () => {
  it("service indisponible : titre, alerte, bouton « Réessayer » qui recharge, repère main si pas de mise en page", async () => {
    show(503, { message: "Le service est momentanément indisponible.", unavailable: true });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Le service est momentanément indisponible");
    expect(document.title).toBe("Le service est momentanément indisponible — Laccord");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(document.querySelectorAll("main")).toHaveLength(1);
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    await fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("dans la mise en page : pas de second repère main", () => {
    show(404, { message: "Ce projet est introuvable ou vous n'y avez pas accès." }, { apiDown: false });
    expect(document.querySelectorAll("main")).toHaveLength(0);
    expect(document.title).toBe("Page introuvable — Laccord");
    expect(screen.getByText("Ce projet est introuvable ou vous n'y avez pas accès.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
  });

  it("403 : titre « Accès refusé », message du serveur et lien vers les sanctions pour un membre suspendu", () => {
    show(403, { message: "Votre participation à ce groupe est suspendue.", sanctionsHref: "/groupes/g1/mes-sanctions" }, { apiDown: false });
    expect(document.title).toBe("Accès refusé — Laccord");
    expect(screen.getByRole("link", { name: "Voir mes sanctions" }).getAttribute("href")).toBe("/groupes/g1/mes-sanctions");
  });

  it("500 : message générique, sans le détail de l'erreur", () => {
    show(500, { message: "Internal Error" }, { apiDown: false });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Un problème est survenu");
    expect(screen.queryByText(/Internal Error/)).toBeNull();
  });
});
