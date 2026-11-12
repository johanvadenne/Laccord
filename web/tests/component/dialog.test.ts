// @vitest-environment jsdom
//
// Tranche 19 : boîte de dialogue réutilisable (ouverture, focus initial, piège de focus, Échap, retour du focus, fond, saisie, rôles ARIA).
import "@testing-library/svelte/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { nextFocusIndex } from "../../src/lib/dialogFocus";
import DialogHost from "./fixtures/DialogHost.svelte";

beforeAll(() => {
  // jsdom ne fournit pas showModal() : on reproduit son effet visible (attribut open).
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  document.documentElement.style.overflow = "";
});

async function openDialog(props: { withField?: boolean; onclose?: () => void; busy?: boolean; status?: string } = {}) {
  render(DialogHost, { props });
  const opener = screen.getByRole("button", { name: "Ajouter" });
  opener.focus();
  await fireEvent.click(opener);
  const dialog = await waitFor(() => {
    const el = document.querySelector("dialog[open]");
    if (!el) throw new Error("boîte fermée");
    return el as HTMLDialogElement;
  });
  return { opener, dialog };
}

const press = (key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });

describe("Dialog : rôles et nom", () => {
  it("est modale, nommée par son titre h2, avec un bouton Fermer de nom complet", async () => {
    const { dialog } = await openDialog();
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const heading = screen.getByRole("heading", { level: 2, name: "Que voulez-vous ajouter ?" });
    expect(dialog.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(screen.getByRole("button", { name: /Fermer la fenêtre « Que voulez-vous ajouter \? »/ })).toBeTruthy();
  });

  it("le défilement de la page est bloqué pendant l'ouverture puis rendu", async () => {
    const { dialog } = await openDialog();
    expect(document.documentElement.style.overflow).toBe("hidden");
    await fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(document.documentElement.style.overflow).toBe(""));
  });

  it("le contenu n'est pas rendu tant que la boîte est fermée", () => {
    render(DialogHost);
    expect(screen.queryByLabelText("Nom du groupe")).toBeNull();
  });
});

describe("Dialog : focus", () => {
  it("le focus va au premier champ à l'ouverture", async () => {
    await openDialog();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Nom du groupe")));
  });

  it("sans champ, le focus va au titre", async () => {
    await openDialog({ withField: false });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 })));
  });

  it("Tab boucle du dernier au premier élément, Maj+Tab du premier au dernier", async () => {
    await openDialog();
    const close = screen.getByRole("button", { name: /Fermer la fenêtre/ });
    const cancel = screen.getByRole("link", { name: "Annuler" });
    cancel.focus();
    await press("Tab");
    expect(document.activeElement).toBe(close);
    await press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(cancel);
  });

  // LIMITE : jsdom n'implémente pas la tabulation native (il ne déplace pas le focus à Tab). Ce test SIMULE donc lui-même le déplacement
  // quand le piège laisse passer l'événement : il vérifie la cohérence du piège (boucle aux deux bouts), pas le navigateur. La vérification
  // RÉELLE (vraies touches Tab / Maj+Tab dans Chrome, 28 appuis, 0 sortie) est faite par `node scripts/ux-mesure.mjs ... --trap 12`
  // (résultats dans gan-harness/generator-state.md). Le test suivant, lui, vérifie ce que le piège décide RÉELLEMENT.
  it("simulation de 12 appuis sur Tab (puis Maj+Tab) : le focus ne sort jamais de la boîte (voir la limite ci-dessus)", async () => {
    const { dialog } = await openDialog();
    const outside = screen.getByRole("link", { name: "Lien hors de la boîte" });
    const items = [
      screen.getByRole("button", { name: /Fermer la fenêtre/ }),
      screen.getByLabelText("Nom du groupe"),
      screen.getByRole("button", { name: "Créer le groupe" }),
      screen.getByRole("link", { name: "Annuler" }),
    ];
    items[0]!.focus();
    for (const shiftKey of [false, true]) {
      for (let i = 0; i < 12; i++) {
        const index = items.indexOf(document.activeElement as HTMLElement);
        const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
        document.activeElement!.dispatchEvent(event);
        // Si le piège ne retient pas l'événement (milieu de la boîte), le navigateur avance seul dans la boîte.
        if (!event.defaultPrevented) items[(index + (shiftKey ? items.length - 1 : 1)) % items.length]!.focus();
        expect(dialog.contains(document.activeElement)).toBe(true);
        expect(document.activeElement).not.toBe(outside);
      }
    }
  });

  it("le piège décide lui-même aux deux bouts (Tab sur le dernier, Maj+Tab sur le premier) et laisse le navigateur avancer au milieu", async () => {
    await openDialog();
    const items = [
      screen.getByRole("button", { name: /Fermer la fenêtre/ }),
      screen.getByLabelText("Nom du groupe"),
      screen.getByRole("button", { name: "Créer le groupe" }),
      screen.getByRole("link", { name: "Annuler" }),
    ];
    const tab = (shiftKey: boolean) => {
      const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    items[3]!.focus();
    expect(tab(false)).toBe(true);
    expect(document.activeElement).toBe(items[0]);
    expect(tab(true)).toBe(true);
    expect(document.activeElement).toBe(items[3]);
    items[1]!.focus();
    expect(tab(false)).toBe(false);
    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(items[1]);
  });

  it("depuis le titre (hors liste de tabulation), Tab va au premier élément de la boîte", async () => {
    const { dialog } = await openDialog({ withField: false });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 })));
    await press("Tab");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Fermer la fenêtre/ }));
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("Échap ferme et le focus revient sur le bouton qui a ouvert la boîte", async () => {
    const onclose = vi.fn();
    const { opener } = await openDialog({ onclose });
    await press("Escape");
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
    expect(document.activeElement).toBe(opener);
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it("le bouton Fermer ferme et rend le focus", async () => {
    const { opener } = await openDialog();
    await fireEvent.click(screen.getByRole("button", { name: /Fermer la fenêtre/ }));
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });
});

describe("Dialog : fermeture pendant un envoi, glisser, ouverture précoce", () => {
  it("occupée (envoi en cours) : Échap, fond et croix sont ignorés ; la croix est aria-disabled ; une fois libre, Échap ferme", async () => {
    const view = render(DialogHost, { props: { busy: true } });
    const opener = screen.getByRole("button", { name: "Ajouter" });
    await fireEvent.click(opener);
    const dialog = (await waitFor(() => document.querySelector("dialog[open]"))) as HTMLDialogElement;
    await press("Escape");
    await fireEvent.click(dialog);
    await fireEvent.click(screen.getByRole("button", { name: /Fermer la fenêtre/ }));
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Fermer la fenêtre/ }).getAttribute("aria-disabled")).toBe("true");
    await view.rerender({ busy: false });
    await press("Escape");
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
  });

  it("un glisser qui COMMENCE dans la boîte et finit sur le fond ne la ferme pas ; un appui ET un clic sur le fond la ferment", async () => {
    const { dialog } = await openDialog();
    const field = screen.getByLabelText("Nom du groupe");
    await fireEvent.pointerDown(field);
    await fireEvent.click(dialog);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    await fireEvent.pointerDown(dialog);
    await fireEvent.click(dialog);
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
  });

  it("ouverte dès le montage (avant que l'élément soit lié) : la boîte s'ouvre quand même", async () => {
    render(DialogHost, { props: { startOpen: true } });
    await waitFor(() => expect(document.querySelector("dialog[open]")).not.toBeNull());
    expect(document.documentElement.style.overflow).toBe("hidden");
  });

  it("la phrase de statut est annoncée par une région role=status, APRÈS l'ouverture (« Chargement… »)", async () => {
    await openDialog({ status: "Chargement…" });
    const region = document.querySelector<HTMLElement>("dialog [role=status]")!;
    expect(region).not.toBeNull();
    await waitFor(() => expect(region.textContent).toBe("Chargement…"));
  });

  it("le titre qui reçoit le focus garde un anneau visible (jamais outline: none)", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/components/Dialog.svelte"), "utf8");
    expect(source).not.toMatch(/h2:focuss*{s*outline:s*none/);
  });
});

describe("Dialog : fond et saisie", () => {
  it("un clic sur le fond ferme la boîte quand rien n'a été saisi", async () => {
    const { dialog } = await openDialog();
    await fireEvent.click(dialog);
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
  });

  it("un clic sur le fond ne ferme PAS la boîte quand une saisie a été faite (aucune perte silencieuse)", async () => {
    const { dialog } = await openDialog();
    const field = await waitFor(() => screen.getByLabelText("Nom du groupe"));
    await fireEvent.input(field, { target: { value: "Village" } });
    await fireEvent.click(dialog);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect((screen.getByLabelText("Nom du groupe") as HTMLInputElement).value).toBe("Village");
  });

  it("un clic dans le contenu ne ferme pas la boîte", async () => {
    await openDialog();
    await fireEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    expect(document.querySelector("dialog[open]")).not.toBeNull();
  });

  it("Échap ferme même avec une saisie (la fermeture est un geste explicite)", async () => {
    await openDialog();
    const field = await waitFor(() => screen.getByLabelText("Nom du groupe"));
    await fireEvent.input(field, { target: { value: "x" } });
    await press("Escape");
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
  });
});

describe("Dialog : texte agrandi et mouvement", () => {
  it("GARDE-FOU DE SOURCE (ne prouve rien sur le rendu) : les règles écrites ne coupent pas les mots, défilent dans la boîte, respectent les mouvements réduits", () => {
    // LIMITE : jsdom ne calcule pas la mise en page ; ce test lit le texte du composant (une règle en commentaire le tromperait). La mesure
    // RÉELLE (texte à 200 %, mots coupés, défilement horizontal, cibles) est faite dans Chrome par scripts/ux-mesure.mjs --fontsize 200 --click ...
    const source = readFileSync(join(process.cwd(), "src/lib/components/Dialog.svelte"), "utf8");
    expect(source).not.toMatch(/overflow-wrap:\s*anywhere/);
    expect(source).toMatch(/overflow-wrap:\s*break-word/);
    expect(source).toMatch(/overflow-y:\s*auto/);
    expect(source).toMatch(/max-height:\s*100dvh/);
    expect(source).toMatch(/prefers-reduced-motion/);
  });
});

describe("nextFocusIndex", () => {
  it("boucle dans les deux sens et gère l'absence de focus dans la liste", () => {
    expect(nextFocusIndex(3, 4, false)).toBe(0);
    expect(nextFocusIndex(0, 4, true)).toBe(3);
    expect(nextFocusIndex(1, 4, false)).toBe(2);
    expect(nextFocusIndex(-1, 4, false)).toBe(0);
    expect(nextFocusIndex(-1, 4, true)).toBe(3);
    expect(nextFocusIndex(0, 0, false)).toBe(-1);
  });
});
