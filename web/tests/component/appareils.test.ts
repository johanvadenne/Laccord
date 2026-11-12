// @vitest-environment jsdom
import "@testing-library/svelte/vitest";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/svelte";
import Page from "../../src/routes/parametres/appareils/+page.svelte";
import type { PageData } from "../../src/routes/parametres/appareils/$types";

const USER: PageData["user"] = { id: "u1", email: "t@example.org", name: "T", memberships: [] };
const SESSIONS: PageData["sessions"] = [
  { id: "s-1", device: "Firefox sur Linux", createdAt: "2026-10-20T08:00:00.000Z", lastSeenAt: "2026-10-25T09:30:00.000Z", expiresAt: "2026-11-24T09:30:00.000Z", current: true },
  { id: "s-2", device: "Application mobile (Android)", createdAt: "2026-10-01T08:00:00.000Z", lastSeenAt: "2026-10-24T18:00:00.000Z", expiresAt: "2026-11-23T18:00:00.000Z", current: false },
];

function data(confirming: string | null): PageData {
  return { user: USER, unreadCount: 0, apiDown: false, sessions: SESSIONS, confirming } as unknown as PageData;
}

describe("Mes appareils connectes", () => {
  it("tableau accessible : legende, en-tetes de colonnes et de lignes, appareil courant signale", () => {
    render(Page, { data: data(null), form: null });
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent?.trim())).toEqual(["Appareil", "Dernière activité", "Connecté depuis", "Action"]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByRole("rowheader").textContent).toContain("Firefox sur Linux");
    expect(within(rows[1]!).getByText("cet appareil")).toBeTruthy();
  });

  it("chaque bouton Deconnecter a un nom accessible qui precise l'appareil", () => {
    render(Page, { data: data(null), form: null });
    const names = screen.getAllByRole("link").map((l) => l.getAttribute("aria-label") ?? "");
    expect(names.some((n) => n.startsWith("Déconnecter Application mobile (Android)"))).toBe(true);
    expect(names.some((n) => n.includes("(cet appareil)"))).toBe(true);
  });

  it("rien n'est deconnecte sans confirmation : le lien ouvre la confirmation, aucun formulaire de revocation avant", () => {
    const { container } = render(Page, { data: data(null), form: null });
    expect(container.querySelector('form[action="?/revoke"]')).toBeNull();
    const link = screen.getAllByRole("link").find((l) => l.getAttribute("aria-label")?.startsWith("Déconnecter Application mobile"));
    expect(link?.getAttribute("href")).toBe("/parametres/appareils?confirmer=s-2");
  });

  it("la confirmation nomme l'appareil, propose Confirmer et Annuler, et envoie l'identifiant de la session", () => {
    const { container } = render(Page, { data: data("s-2"), form: null });
    expect(screen.getByRole("heading", { name: /Déconnecter « Application mobile \(Android\) » \?/ })).toBeTruthy();
    const form = container.querySelector('form[action="?/revoke"]')!;
    expect((form.querySelector('input[name="sessionId"]') as HTMLInputElement).value).toBe("s-2");
    expect(screen.getByRole("button", { name: "Confirmer la déconnexion" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Annuler" }).getAttribute("href")).toBe("/parametres/appareils");
  });

  it("tout deconnecter passe aussi par une confirmation", () => {
    const { container } = render(Page, { data: data("tous"), form: null });
    expect(screen.getByRole("heading", { name: "Déconnecter tous les appareils ?" })).toBeTruthy();
    expect(container.querySelector('form[action="?/revokeAll"]')).not.toBeNull();
  });

  it("etat annonce en role=status apres une deconnexion, erreur en role=alert", () => {
    const ok = render(Page, { data: data(null), form: { revoked: true } as never });
    expect(ok.getByRole("status").textContent).toContain("Appareil déconnecté");
    ok.unmount();
    const ko = render(Page, { data: data(null), form: { error: "Cet appareil est déjà déconnecté." } as never });
    expect(ko.getByRole("alert").textContent).toContain("déjà déconnecté");
  });
});
