// @vitest-environment jsdom
//
// Tranche 17 : section « Rôle dans le groupe », liste de choix du transfert, pages de confirmation, liens des pages « quitter » et
// « suppression de compte ». Structure accessible : un seul h1, fieldset/legend, descriptions liées, erreurs en role="alert",
// confirmations en role="status", libellés de liens complets, rôle toujours en texte.
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/svelte";

import RoleForm from "../../src/lib/components/RoleForm.svelte";
import MemberChoiceList from "../../src/lib/components/MemberChoiceList.svelte";
import FichePage from "../../src/routes/groupes/[id]/membres/[userId]/+page.svelte";
import RolePage from "../../src/routes/groupes/[id]/membres/[userId]/role/+page.svelte";
import TransfertPage from "../../src/routes/groupes/[id]/parametres/transfert/+page.svelte";
import ConfirmerPage from "../../src/routes/groupes/[id]/parametres/transfert/confirmer/+page.svelte";
import QuitterPage from "../../src/routes/groupes/[id]/quitter/+page.svelte";
import SuppressionPage from "../../src/routes/parametres/donnees/suppression/+page.svelte";
import ParametresPage from "../../src/routes/groupes/[id]/parametres/+page.svelte";

afterEach(() => cleanup());
const one = <T,>(x: T) => x as never;
const h1Count = (c: HTMLElement) => c.querySelectorAll("h1").length;

describe("RoleForm (section Rôle dans le groupe)", () => {
  const props = { groupId: "g1", userId: "u2", name: "Marie", currentRole: "MEMBRE" as const, transferHref: "/groupes/g1/parametres/transfert" };

  it("fieldset + legend, trois rôles en boutons radio, chacun avec sa description liée par aria-describedby", () => {
    const { container } = render(RoleForm, props);
    const group = screen.getByRole("group", { name: "Nouveau rôle de Marie" });
    expect(group.tagName).toBe("FIELDSET");
    const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]);
    for (const radio of radios) {
      const described = radio.getAttribute("aria-describedby");
      expect(described).toBeTruthy();
      expect(container.querySelector(`#${described}`)?.textContent?.length).toBeGreaterThan(20);
      expect(screen.getByLabelText(new RegExp(radio.value === "MEMBRE" ? "^Membre" : radio.value === "MODERATEUR" ? "^Modérateur" : "^Administrateur"))).toBeTruthy();
    }
    expect(radios.find((r) => r.checked)?.value).toBe("MEMBRE");
    expect(radios.every((r) => !r.disabled)).toBe(true);
  });

  it("le rôle actuel est dit en TEXTE, deux fois (rôle actuel et étiquette de l'option)", () => {
    render(RoleForm, props);
    expect(screen.getByText(/Rôle actuel de Marie/).textContent).toContain("Membre");
    expect(screen.getByText("(rôle actuel)")).toBeTruthy();
  });

  it("formulaire GET vers la page de confirmation, sans JavaScript requis ; bouton au libellé complet", () => {
    const { container } = render(RoleForm, props);
    const form = container.querySelector("form")!;
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/groupes/g1/membres/u2/role");
    expect(screen.getByRole("button", { name: /Continuer vers la confirmation du rôle de Marie/ })).toBeTruthy();
  });

  it("le seul administrateur qui se regarde : message clair, lien vers le transfert, autres rôles et bouton désactivés", () => {
    render(RoleForm, { ...props, name: "Alice", currentRole: "ADMINISTRATEUR", self: true, onlyAdmin: true });
    expect(screen.getByTestId("last-admin-notice").textContent).toContain("Vous êtes le seul administrateur : désignez-en un autre avant de changer votre rôle.");
    expect(screen.getByRole("link", { name: "Transférer l'administration" }).getAttribute("href")).toBe("/groupes/g1/parametres/transfert");
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.filter((r) => r.disabled).map((r) => r.value)).toEqual(["MODERATEUR", "MEMBRE"]);
    expect((screen.getByRole("button", { name: /Continuer/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("un administrateur qui n'est pas seul peut se rétrograder (rien de désactivé)", () => {
    render(RoleForm, { ...props, name: "Alice", currentRole: "ADMINISTRATEUR", self: true, onlyAdmin: false });
    expect(screen.queryByTestId("last-admin-notice")).toBeNull();
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).every((r) => !r.disabled)).toBe(true);
  });
});

describe("Fiche d'un membre", () => {
  const card = { userId: "u2", name: "Marie", principalName: null, role: "MODERATEUR", membreDepuis: "2026-01-01T00:00:00.000Z", self: false, sanctionsEnCours: null, actions: { canModerate: true, canSuspendOrExclude: true } };
  const base = { card, groupId: "g1", canManageRole: true, suspendedTarget: false, onlyAdmin: false, roleMessage: null };

  it("administrateur : un seul h1, section Rôle dans le groupe", () => {
    const { container } = render(FichePage, { data: one(base) });
    expect(h1Count(container)).toBe(1);
    expect(screen.getByRole("heading", { level: 2, name: "Rôle dans le groupe" })).toBeTruthy();
  });

  it("non-administrateur : pas de section, le rôle reste affiché en texte discret", () => {
    const { container } = render(FichePage, { data: one({ ...base, canManageRole: false }) });
    expect(screen.queryByRole("heading", { name: "Rôle dans le groupe" })).toBeNull();
    expect(container.querySelector("form[method=get]")).toBeNull();
    expect(container.querySelector(".role")?.textContent).toBe("Modérateur");
  });

  it("personne suspendue : explication à la place du formulaire", () => {
    const { container } = render(FichePage, { data: one({ ...base, canManageRole: false, suspendedTarget: true, card: { ...card, role: "ADMINISTRATEUR" } }) });
    expect(container.querySelector("form[method=get]")).toBeNull();
    expect(container.textContent).toContain("suspendu pour le moment");
    expect(container.textContent).toContain("n'est pas compté comme administrateur actif");
  });

  it("retour de confirmation : role=status", () => {
    render(FichePage, { data: one({ ...base, roleMessage: "modifie" }) });
    expect(screen.getByRole("status").textContent).toContain("Le rôle a été modifié");
    cleanup();
    render(FichePage, { data: one({ ...base, roleMessage: "inchange" }) });
    expect(screen.getByRole("status").textContent).toContain("rien n'a changé");
  });
});

describe("Page de confirmation du rôle", () => {
  const data = { groupId: "g1", userId: "u2", groupName: "Village du Lac", name: "Marie", self: false, currentRole: "MEMBRE", requestedRole: "MODERATEUR" };

  it("dit ce qui change, sans saisie piégeante : un seul h1, un bouton de confirmation au libellé complet, un lien d'annulation", () => {
    const { container } = render(RolePage, { data: one(data), form: null });
    expect(h1Count(container)).toBe(1);
    expect(container.textContent).toContain("Marie passerait du rôle Membre au rôle Modérateur");
    expect(container.querySelector("input[type=text], textarea")).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmer : rôle Modérateur pour Marie" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Annuler, ne rien changer" }).getAttribute("href")).toBe("/groupes/g1/membres/u2#role");
    expect((container.querySelector("input[name=role]") as HTMLInputElement).value).toBe("MODERATEUR");
  });

  it("se retirer l'administration : avertissement neutre", () => {
    render(RolePage, { data: one({ ...data, self: true, currentRole: "ADMINISTRATEUR", requestedRole: "MEMBRE" }), form: null });
    expect(screen.getByText(/Vous ne pourrez plus changer les rôles ni les paramètres du groupe/)).toBeTruthy();
  });

  it("même rôle : aucune action proposée", () => {
    render(RolePage, { data: one({ ...data, currentRole: "MODERATEUR" }), form: null });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/rien ne changerait/)).toBeTruthy();
  });

  it("refus relayé en role=alert, avec un lien vers le transfert si c'est le dernier administrateur", () => {
    render(RolePage, { data: one(data), form: one({ error: "Vous êtes le seul administrateur : désignez-en un autre avant de changer votre rôle.", lastAdmin: true }) });
    expect(screen.getByRole("alert").textContent).toContain("seul administrateur");
    expect(within(screen.getByRole("alert")).getByRole("link", { name: "Transférer l'administration" })).toBeTruthy();
    cleanup();
    render(RolePage, { data: one(data), form: one({ error: "Le rôle ne peut être changé que pour un membre actif du groupe.", lastAdmin: false }) });
    expect(within(screen.getByRole("alert")).queryByRole("link")).toBeNull();
  });
});

describe("MemberChoiceList (transfert)", () => {
  const members = [
    { userId: "u2", name: "Marie", role: "MEMBRE" as const },
    { userId: "u3", name: "Paul", role: "MODERATEUR" as const },
    { userId: "u4", name: null, role: "ADMINISTRATEUR" as const },
  ];

  it("liste étiquetée par le nom du groupe, un radio par membre actif avec son rôle en texte", () => {
    render(MemberChoiceList, { groupId: "g1", groupName: "Village du Lac", members });
    const group = screen.getByRole("group", { name: "Nouvel administrateur de Village du Lac" });
    const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(3);
    expect(screen.getByLabelText(/Marie/).getAttribute("value")).toBe("u2");
    expect(screen.getByLabelText(/Paul/).closest(".option")?.textContent).toContain("Modérateur");
    expect(screen.getByLabelText(/\(nom non renseigné\)/)).toBeTruthy();
    expect(radios[0]!.required).toBe(true);
    expect(radios.some((r) => r.checked)).toBe(false);
  });

  it("formulaire GET vers la confirmation, sans JavaScript", () => {
    const { container } = render(MemberChoiceList, { groupId: "g1", groupName: "Village du Lac", members });
    const form = container.querySelector("form")!;
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/groupes/g1/parametres/transfert/confirmer");
  });

  it("état vide honnête : personne à qui transférer, lien pour inviter, aucun formulaire", () => {
    const { container } = render(MemberChoiceList, { groupId: "g1", groupName: "Village du Lac", members: [] });
    expect(screen.getByTestId("no-candidates").textContent).toContain("Personne d'autre");
    expect(container.querySelector("form")).toBeNull();
    expect(screen.getByRole("link", { name: "Inviter des membres" }).getAttribute("href")).toBe("/groupes/g1/inviter");
  });

  it("erreur rendue au chargement : reliée au groupe de choix et reçoit le focus (une région alert déjà présente n'est pas annoncée)", async () => {
    const { container } = render(MemberChoiceList, { groupId: "g1", groupName: "Village du Lac", members, error: "Choisissez la personne à qui transférer l'administration." });
    const message = container.querySelector("#transfert-erreur") as HTMLElement;
    expect(message.textContent).toContain("Choisissez la personne");
    expect(container.querySelector("fieldset")?.getAttribute("aria-describedby")).toBe("transfert-erreur");
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(message);
  });

  it("une personne suspendue est dite suspendue en texte et son choix est désactivé", () => {
    render(MemberChoiceList, { groupId: "g1", groupName: "Village du Lac", members: [...members, { userId: "u9", name: "Suzanne", role: "ADMINISTRATEUR" as const, suspended: true }] });
    const radio = screen.getByLabelText(/Suzanne/) as HTMLInputElement;
    expect(radio.disabled).toBe(true);
    expect(radio.closest(".option")?.textContent).toContain("suspendu : ne peut pas devenir administrateur et n'est pas compté comme administrateur");
    expect((screen.getByLabelText(/Marie/) as HTMLInputElement).required).toBe(true);
  });

  it("la personne choisie reste cochée", () => {
    render(MemberChoiceList, { groupId: "g1", groupName: "Village du Lac", members, selected: "u3" });
    expect((screen.getByLabelText(/Paul/) as HTMLInputElement).checked).toBe(true);
  });
});

describe("Pages de transfert", () => {
  it("choix : un seul h1, liste des candidats", () => {
    const { container } = render(TransfertPage, { data: one({ groupId: "g1", groupName: "Village du Lac", candidates: [{ userId: "u2", name: "Marie", role: "MEMBRE" }], error: null }) });
    expect(h1Count(container)).toBe(1);
    expect(screen.getAllByRole("radio")).toHaveLength(1);
  });

  it("confirmation : les conséquences sont dites en toutes lettres, bouton au libellé complet, annulation", () => {
    const { container } = render(ConfirmerPage, { data: one({ groupId: "g1", groupName: "Village du Lac", targetUserId: "u2", targetName: "Marie", targetRole: "MEMBRE" }), form: null });
    expect(h1Count(container)).toBe(1);
    expect(container.textContent).toContain("Vous deviendrez modérateur.");
    expect(container.textContent).toContain("Marie sera administrateur.");
    expect(container.textContent).toContain("Vous ne pourrez plus changer les rôles ni les paramètres du groupe.");
    expect(container.querySelector("input[type=text], textarea")).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmer : transférer l'administration à Marie" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Annuler/ }).getAttribute("href")).toBe("/groupes/g1/parametres/transfert");
    expect((container.querySelector("input[name=userId]") as HTMLInputElement).value).toBe("u2");
  });

  it("confirmation : refus de l'API en role=alert", () => {
    render(ConfirmerPage, { data: one({ groupId: "g1", groupName: "Village du Lac", targetUserId: "u2", targetName: "Marie", targetRole: "MEMBRE" }), form: one({ error: "Le rôle ne peut être changé que pour un membre actif du groupe." }) });
    expect(screen.getByRole("alert").textContent).toContain("membre actif");
  });
});

describe("Paramètres du groupe : zone sensible", () => {
  const baseData = { groupId: "g1", groupName: "Village du Lac", isMember: true, isAdminOrModo: true, group: null, annonces: null, sondages: null, transferred: false };

  it("administrateur : section Zone sensible avec le lien « Transférer l'administration »", () => {
    render(ParametresPage, { data: one({ ...baseData, isAdmin: true }), form: null });
    expect(screen.getByRole("heading", { level: 2, name: "Zone sensible" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Transférer l'administration de Village du Lac/ }).getAttribute("href")).toBe("/groupes/g1/parametres/transfert");
    // Aucune action qui n'existe pas encore : pas de faux bouton.
    expect(screen.queryByText(/archiver|exporter le groupe|supprimer le groupe|bientôt/i)).toBeNull();
  });

  it("modérateur : aucune zone sensible", () => {
    render(ParametresPage, { data: one({ ...baseData, isAdmin: false }), form: null });
    expect(screen.queryByRole("heading", { name: "Zone sensible" })).toBeNull();
  });

  it("après un transfert : confirmation en role=status", () => {
    render(ParametresPage, { data: one({ ...baseData, isAdmin: false, transferred: true }), form: null });
    expect(screen.getByRole("status").textContent).toContain("L'administration a été transférée");
  });
});

describe("Issues du dernier administrateur", () => {
  it("quitter : le refus LAST_ADMIN contient le lien « Désigner un autre administrateur »", () => {
    render(QuitterPage, { data: one({ groupId: "g1", groupName: "Village du Lac", isMember: true, isAdmin: true }), form: one({ error: "Vous êtes le dernier administrateur de ce groupe.", lastAdmin: true }) });
    const alert = screen.getByRole("alert");
    expect(within(alert).getByRole("link", { name: "Désigner un autre administrateur" }).getAttribute("href")).toBe("/groupes/g1/parametres/transfert");
  });

  it("quitter : une autre erreur n'affiche pas ce lien", () => {
    render(QuitterPage, { data: one({ groupId: "g1", groupName: "Village du Lac", isMember: true, isAdmin: false }), form: one({ error: "Vous ne faites pas partie de ce groupe.", lastAdmin: false }) });
    expect(screen.queryByRole("link", { name: /Désigner un autre administrateur/ })).toBeNull();
  });

  it("suppression de compte : un lien par groupe bloquant, nommé par le groupe", () => {
    render(SuppressionPage, {
      data: one({}),
      form: one({ error: "Vous êtes le seul administrateur de « A », « B ».", groups: [{ id: "g1", name: "A" }, { id: "g2", name: "B" }] }),
    });
    const alert = screen.getByRole("alert");
    const links = within(alert).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/groupes/g1/parametres/transfert", "/groupes/g2/parametres/transfert"]);
    expect(links.map((l) => l.textContent)).toEqual(["Désigner un autre administrateur pour « A »", "Désigner un autre administrateur pour « B »"]);
  });

  it("suppression de compte : sans groupe bloquant, aucun lien", () => {
    render(SuppressionPage, { data: one({}), form: one({ error: "Pour confirmer, retapez votre adresse e-mail ou le mot SUPPRIMER.", groups: [] }) });
    expect(within(screen.getByRole("alert")).queryByRole("link")).toBeNull();
  });
});
