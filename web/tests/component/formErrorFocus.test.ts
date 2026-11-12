// @vitest-environment jsdom
//
// Après une erreur de formulaire, le focus va sur le message d'erreur (role="alert"), pas sur <body>.
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import FormErrorFocus from "../../src/lib/components/FormErrorFocus.svelte";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function page(message: string | null) {
  document.body.innerHTML = `<button id="submit">Envoyer</button><main>${message ? `<p class="field-error" role="alert">${message}</p>` : ""}</main>`;
  document.getElementById("submit")!.focus();
}

describe("FormErrorFocus", () => {
  it("déplace le focus sur l'alerte quand l'action renvoie une erreur", async () => {
    page("Le nom est obligatoire.");
    expect(document.activeElement?.id).toBe("submit");
    render(FormErrorFocus, { props: { form: { error: "Le nom est obligatoire." } } });
    await tick();
    await tick();
    const alert = document.querySelector('[role="alert"]')!;
    expect(document.activeElement).toBe(alert);
    expect(alert.getAttribute("tabindex")).toBe("-1");
  });

  it("SvelteKit pose page.form AVANT que la page recoive son propre `form` : l'alerte apparait un peu plus tard et recoit quand meme le focus", async () => {
    page(null); // l'alerte n'existe pas encore au moment ou `form` change
    render(FormErrorFocus, { props: { form: { error: "Le titre est obligatoire." } } });
    await tick();
    await tick();
    expect(document.activeElement?.id).toBe("submit");
    // La page recoit enfin le resultat de l'action et affiche l'erreur.
    document.querySelector("main")!.innerHTML = '<p class="field-error" role="alert">Le titre est obligatoire.</p>';
    await new Promise((resolve) => setTimeout(resolve, 80));
    const alert = document.querySelector('[role="alert"]')!;
    expect(document.activeElement).toBe(alert);
    expect(alert.getAttribute("tabindex")).toBe("-1");
  });

  it("sans alerte du tout, abandonne sans erreur ni focus vole", async () => {
    page(null);
    render(FormErrorFocus, { props: { form: { error: "Erreur sans element." } } });
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(document.activeElement?.id).toBe("submit");
  });

  it("ne touche pas au focus sans erreur (simple message de succès ou formulaire vierge)", async () => {
    page(null);
    render(FormErrorFocus, { props: { form: { message: "Enregistré." } } });
    await tick();
    await tick();
    expect(document.activeElement?.id).toBe("submit");
    cleanup();
    render(FormErrorFocus, { props: { form: null } });
    await tick();
    expect(document.activeElement?.id).toBe("submit");
  });

  it("une seconde erreur identique (nouvel objet) ramène le focus sur l'alerte", async () => {
    page("Le nom est obligatoire.");
    const view = render(FormErrorFocus, { props: { form: { error: "Le nom est obligatoire." } } });
    await tick();
    await tick();
    document.getElementById("submit")!.focus();
    await view.rerender({ form: { error: "Le nom est obligatoire." } });
    await tick();
    await tick();
    expect(document.activeElement).toBe(document.querySelector('[role="alert"]'));
  });
});
