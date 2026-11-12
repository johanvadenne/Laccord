// @vitest-environment jsdom
//
// EVAL-2 : après « J'ai lu », « Épingler / Désépingler », le focus reste sur le bouton (SvelteKit le remet sinon sur
// <body> après une action réussie). `$app/forms` est remplacé par une imitation fidèle du contrat de `enhance` : la
// fonction de soumission reçoit le formulaire et le bouton, puis `update()` ramène le focus sur <body> (reset_focus).
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import type { SubmitFunction } from "@sveltejs/kit";

vi.mock("$app/forms", () => ({
  enhance(form: HTMLFormElement, submit: SubmitFunction = () => undefined) {
    const onSubmit = async (event: SubmitEvent) => {
      event.preventDefault();
      const callback = await submit({
        action: new URL("http://localhost/x"),
        formData: new FormData(form),
        formElement: form,
        controller: new AbortController(),
        submitter: event.submitter,
        cancel: () => undefined,
      });
      // Ce que fait SvelteKit apres une action reussie (update par defaut) : le focus retourne sur <body>.
      const update = async () => {
        document.body.tabIndex = -1;
        document.body.focus();
      };
      if (typeof callback !== "function") {
        await update();
        return;
      }
      await callback({
        action: new URL("http://localhost/x"),
        formData: new FormData(form),
        formElement: form,
        result: { type: "success", status: 200, data: {} },
        update,
      });
    };
    form.addEventListener("submit", onSubmit);
    return { destroy: () => form.removeEventListener("submit", onSubmit) };
  },
}));

import ReadConfirmation from "../../src/lib/components/ReadConfirmation.svelte";
import { keepFocus } from "../../src/lib/keepFocus";

describe("focus conserve apres une action reussie", () => {
  it("« J'ai lu » : le bouton garde le focus", async () => {
    render(ReadConfirmation, { props: { confirmed: false } });
    const button = screen.getByRole("button", { name: "Confirmer ma lecture" });
    button.focus();
    await fireEvent.submit(button.closest("form")!, { submitter: button });
    await vi.waitFor(() => expect(button).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
    cleanup();
  });

  it("sans keepFocus la meme imitation de SvelteKit perd bien le focus (le test detecte la regression)", async () => {
    document.body.innerHTML = `<form><button type="submit">Epingler</button></form>`;
    const form = document.querySelector("form")!;
    const button = document.querySelector("button")!;
    button.focus();
    const { enhance } = await import("$app/forms");
    enhance(form);
    await fireEvent.submit(form, { submitter: button });
    // enhance par defaut : le focus est perdu (c'est le comportement de SvelteKit que keepFocus corrige).
    await vi.waitFor(() => expect(document.activeElement).toBe(document.body));
  });

  it("keepFocus rend le focus au bouton d'un formulaire de page (epingler)", async () => {
    document.body.innerHTML = `<form><button type="submit">Epingler a la une</button></form>`;
    const form = document.querySelector("form")!;
    const button = document.querySelector("button")!;
    const { enhance } = await import("$app/forms");
    enhance(form, keepFocus);
    button.focus();
    await fireEvent.submit(form, { submitter: button });
    await vi.waitFor(() => expect(button).toHaveFocus());
  });

  it("si le bouton a disparu, le focus va sur l'element de repli [data-focus-fallback] (message de resultat)", async () => {
    document.body.innerHTML = `<p role="status" tabindex="-1" data-focus-fallback>Fait</p><form><button type="submit">Annuler</button></form>`;
    const form = document.querySelector("form")!;
    const button = document.querySelector("button")!;
    const { enhance } = await import("$app/forms");
    enhance(form, keepFocus);
    button.focus();
    const pending = fireEvent.submit(form, { submitter: button });
    button.remove();
    await pending;
    await vi.waitFor(() => expect(document.querySelector("[data-focus-fallback]")).toHaveFocus());
  });

  it("si le bouton a disparu de la page, rien ne plante", async () => {
    document.body.innerHTML = `<form><button type="submit">Retirer</button></form>`;
    const form = document.querySelector("form")!;
    const button = document.querySelector("button")!;
    const { enhance } = await import("$app/forms");
    enhance(form, keepFocus);
    const pending = fireEvent.submit(form, { submitter: button });
    button.remove();
    await pending;
    expect(document.activeElement).toBe(document.body);
  });
});

import DetailPage from "../../src/routes/groupes/[id]/annonces/[announcementId]/+page.svelte";

describe("page d'une annonce : epingler / desepingler gardent le focus", () => {
  it("le bouton « Epingler a la une » est toujours le bouton actif apres l'action", async () => {
    cleanup();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const data = {
      group: { id: "g1", name: "Village" },
      annonce: {
        id: "a1",
        groupId: "g1",
        projectId: null,
        projectName: null,
        createdByUserId: "admin",
        auteurNom: "Alice",
        titre: "Coupure",
        texte: "Texte",
        niveau: "IMPORTANT",
        statut: "EN_COURS",
        epingleeAt: null,
        publishAt: "2026-10-18T08:00:00.000Z",
        endsAt: null,
        readConfirmationRequired: false,
        confirmeParMoi: false,
        retireeAt: null,
        createdAt: "2026-10-18T08:00:00.000Z",
        updatedAt: "2026-10-18T08:00:00.000Z",
        canEdit: true,
        canManage: true,
        canSeeReaders: true,
        isAuthor: true,
        vuPar: 0,
      },
      readers: null,
      userId: "admin",
      justPublished: false,
      breadcrumb: [],
    };
    render(DetailPage, { props: { data: data as never, form: null } });
    const pin = screen.getByRole("button", { name: "Épingler" });
    pin.focus();
    await fireEvent.submit(pin.closest("form")!, { submitter: pin });
    await vi.waitFor(() => expect(pin).toHaveFocus());
    vi.unstubAllGlobals();
  });
});
