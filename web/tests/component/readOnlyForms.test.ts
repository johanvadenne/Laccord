// @vitest-environment jsdom
//
// Projet clos : seuls les formulaires de contribution et de vote sont désactivés ; signaler / masquer
// (autorisés par l'API) et les formulaires de lecture (GET) restent utilisables.
import { afterEach, describe, expect, it } from "vitest";
import { disableContributionForms, isAllowedWhenClosed, readOnlyForms } from "../../src/lib/readOnlyForms";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

const PAGE = `
  <form method="post" action="?/voter"><input name="valeur" /><button type="submit" id="vote">Voter</button></form>
  <form method="post" action="?/repondre"><textarea name="texte"></textarea><button id="reply">Répondre</button></form>
  <form method="post" action="?/signalerArgument"><select name="motif"><option>x</option></select><button id="report">Signaler</button></form>
  <form method="post" action="?/signalerProbleme"><button id="reportP">Signaler</button></form>
  <form method="post" action="?/masquerCommentaire"><button id="mask">Masquer</button></form>
  <form method="get" role="search"><input name="q" id="q" /><button id="search">Rechercher</button></form>
`;

describe("disableContributionForms", () => {
  it("désactive contributions et votes, laisse signaler / masquer / recherche", () => {
    const root = mount(PAGE);
    disableContributionForms(root);
    const disabled = (id: string) => (root.querySelector(`#${id}`) as HTMLButtonElement).disabled;
    expect(disabled("vote")).toBe(true);
    expect(disabled("reply")).toBe(true);
    expect((root.querySelector("textarea") as HTMLTextAreaElement).disabled).toBe(true);
    expect((root.querySelector("input[name=valeur]") as HTMLInputElement).disabled).toBe(true);
    expect(disabled("report")).toBe(false);
    expect((root.querySelector("select") as HTMLSelectElement).disabled).toBe(false);
    expect(disabled("reportP")).toBe(false);
    expect(disabled("mask")).toBe(false);
    expect(disabled("search")).toBe(false);
    expect((root.querySelector("#q") as HTMLInputElement).disabled).toBe(false);
  });

  it("un formulaire POST sans action reconnue est considéré comme une écriture (désactivé par défaut)", () => {
    const root = mount(`<form method="post"><button id="b">Ok</button></form><form method="post" action="/autre"><button id="c">Ok</button></form>`);
    disableContributionForms(root);
    expect((root.querySelector("#b") as HTMLButtonElement).disabled).toBe(true);
    expect((root.querySelector("#c") as HTMLButtonElement).disabled).toBe(true);
  });

  it("isAllowedWhenClosed lit le nom de l'action après ?/", () => {
    const f = document.createElement("form");
    f.setAttribute("method", "POST");
    f.setAttribute("action", "?/signalerArgument");
    expect(isAllowedWhenClosed(f)).toBe(true);
    f.setAttribute("action", "?/signalerArgumentEtPlus");
    expect(isAllowedWhenClosed(f)).toBe(false);
  });
});

describe("readOnlyForms (action Svelte)", () => {
  it("désactive aussi les formulaires ajoutés plus tard (rendu conditionnel, mise à jour en direct)", async () => {
    const root = mount("");
    const action = readOnlyForms(root);
    root.insertAdjacentHTML("beforeend", `<form method="post" action="?/voter"><button id="late">Voter</button></form>`);
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((root.querySelector("#late") as HTMLButtonElement).disabled).toBe(true);
    action.destroy();
  });
});
