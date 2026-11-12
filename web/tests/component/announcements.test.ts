// @vitest-environment jsdom
//
// Tranche 9 : composants des annonces (bloc « À la une », formulaire avec confirmation d'annonce urgente, liste avec
// archives et filtres, « J'ai lu », page d'une annonce).
import "@testing-library/svelte/vitest";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import type { AnnouncementResponse } from "@laccord/api/contract";

import HighlightsBlock from "../../src/lib/components/HighlightsBlock.svelte";
import AnnouncementForm from "../../src/lib/components/AnnouncementForm.svelte";
import ReadConfirmation from "../../src/lib/components/ReadConfirmation.svelte";
import ListPage from "../../src/routes/groupes/[id]/annonces/+page.svelte";
import DetailPage from "../../src/routes/groupes/[id]/annonces/[announcementId]/+page.svelte";
import type { AnnouncementFormValues } from "../../src/lib/announcementForm";

function annonce(over: Partial<AnnouncementResponse> = {}): AnnouncementResponse {
  return {
    id: "a1",
    groupId: "g1",
    projectId: null,
    projectName: null,
    createdByUserId: "admin",
    auteurNom: "Alice",
    titre: "Coupure d'eau jeudi",
    texte: "De 8 h à 12 h.",
    niveau: "INFORMATION",
    statut: "EN_COURS",
    epingleeAt: null,
    publishAt: "2026-10-18T08:00:00.000Z",
    endsAt: "2026-11-01T08:00:00.000Z",
    readConfirmationRequired: false,
    confirmeParMoi: false,
    retireeAt: null,
    createdAt: "2026-10-18T08:00:00.000Z",
    updatedAt: "2026-10-18T08:00:00.000Z",
    ...over,
  };
}

function formValues(over: Partial<AnnouncementFormValues> = {}): AnnouncementFormValues {
  return {
    titre: "",
    texte: "",
    niveau: "INFORMATION",
    projectId: "",
    publish: "now",
    publishAtLocal: "2026-10-19T09:00",
    endMode: "date",
    endsAtLocal: "2026-11-01T09:00",
    readConfirmationRequired: false,
    ...over,
  };
}

const READ_DEFAULTS = { INFORMATION: false, IMPORTANT: true, URGENT: true };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bloc « À la une »", () => {
  it("vide : pas de liste, mais les liens « Toutes les annonces » et « Agenda » restent affiches", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [] } });
    const region = screen.getByRole("region", { name: "À la une" });
    expect(within(region).queryByRole("list")).toBeNull();
    expect(within(region).getByRole("link", { name: "Toutes les annonces" })).toHaveAttribute("href", "/groupes/g1/annonces");
    expect(within(region).getByRole("link", { name: "Agenda" })).toHaveAttribute("href", "/groupes/g1/agenda");
  });

  it("region nommee, elements dans une liste, dans l'ordre fourni par l'API (urgente d'abord)", () => {
    render(HighlightsBlock, {
      props: {
        groupId: "g1",
        annonces: [
          annonce({ id: "u", titre: "Alerte orages", niveau: "URGENT" }),
          annonce({ id: "e", titre: "Repas des anciens", epingleeAt: "2026-10-18T09:00:00.000Z" }),
          annonce({ id: "i", titre: "Reunion publique", niveau: "IMPORTANT" }),
        ],
      },
    });
    const region = screen.getByRole("region", { name: "À la une" });
    const items = within(region).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Alerte orages");
    expect(items[1]).toHaveTextContent("Repas des anciens");
    expect(items[2]).toHaveTextContent("Reunion publique");
  });

  it("le niveau est dit en premier par le texte (« Annonce urgente : ... ») avec icone et libelle, pas par la couleur seule", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [annonce({ niveau: "URGENT", titre: "Alerte orages" })] } });
    const link = screen.getByRole("link", { name: /Annonce urgente : Alerte orages/ });
    expect(link).toBeInTheDocument();
    // Le badge visuel (icone + mot « Urgent ») est present mais masque aux lecteurs d'ecran : le niveau n'est pas dit deux fois.
    const badge = link.querySelector('[data-level="URGENT"]');
    expect(badge).toHaveTextContent("Urgent");
    expect(badge?.querySelector("svg")).not.toBeNull();
    expect(badge).toHaveAttribute("aria-hidden", "true");
  });

  it("le texte de l'annonce n'est jamais interprete comme du HTML", () => {
    render(HighlightsBlock, { props: { groupId: "g1", annonces: [annonce({ titre: "<img src=x onerror=alert(1)>" })] } });
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("region", { name: "À la une" })).toHaveTextContent("<img src=x onerror=alert(1)>");
  });

  it("annonce programmee : mention « Programmée pour le ... » ; a confirmer : repere visible", () => {
    render(HighlightsBlock, {
      props: {
        groupId: "g1",
        annonces: [
          annonce({ id: "p", statut: "PROGRAMMEE", publishAt: "2026-10-20T07:00:00.000Z" }),
          annonce({ id: "c", niveau: "IMPORTANT", readConfirmationRequired: true }),
        ],
      },
    });
    expect(screen.getByText("Programmée pour le 20 octobre 2026 à 09 h 00")).toBeInTheDocument();
    expect(screen.getByText("À confirmer")).toBeInTheDocument();
  });
});

describe("formulaire d'annonce", () => {
  function renderForm(over: Record<string, unknown> = {}) {
    return render(AnnouncementForm, {
      props: {
        values: formValues(),
        projects: [{ id: "p1", name: "Aménagement du lac" }],
        canUrgent: true,
        readDefaults: READ_DEFAULTS,
        submitAction: "?/publier",
        submitLabel: "Publier l'annonce",
        cancelHref: "/groupes/g1/annonces",
        ...over,
      },
    });
  }

  it("DEUX champs visibles (titre, message), le reste sous « Plus d'options » avec les valeurs par defaut ecrites", () => {
    const view = renderForm();
    expect(screen.getByLabelText("Titre")).toBeRequired();
    expect(screen.getByLabelText("Message")).toBeRequired();
    // Aucune mention « (obligatoire) » : le champ est requis, point.
    expect(view.container.textContent).not.toMatch(/obligatoire/);
    // Hors du repli : seulement titre et message.
    const outside = Array.from(view.container.querySelectorAll("input:not([type=hidden]), textarea, select")).filter((el) => !el.closest("details"));
    expect(outside.map((el) => el.getAttribute("name"))).toEqual(["titre", "texte"]);
    // Valeurs par defaut REELLES (niveau, fin calculee depuis la date de fin du formulaire), pas ecrites en dur.
    const summary = view.container.querySelector("details.more > summary");
    expect(summary?.textContent).toContain("Plus d'options");
    expect(summary?.textContent).toContain("Information");
    expect(summary?.textContent).toContain("fin le 1 novembre");
    expect(screen.getByRole("group", { name: "Niveau" })).toBeInTheDocument();
    const select = screen.getByLabelText("Projet");
    expect(within(select).getByRole("option", { name: "Tout le groupe" })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "Aménagement du lac" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publier l'annonce" })).toBeInTheDocument();
  });

  it("Information par defaut ; la confirmation de lecture suit le niveau choisi tant qu'on n'y touche pas", async () => {
    renderForm();
    expect(screen.getByRole("radio", { name: /Information/ })).toBeChecked();
    const check = screen.getByRole("checkbox", { name: "Confirmation de lecture" });
    expect(check).not.toBeChecked();
    await fireEvent.click(screen.getByRole("radio", { name: /Important/ }));
    expect(check).toBeChecked();
    await fireEvent.click(check); // l'utilisateur decide : le niveau ne change plus son choix
    await fireEvent.click(screen.getByRole("radio", { name: /Information/ }));
    expect(check).not.toBeChecked();
    await fireEvent.click(check);
    await fireEvent.click(screen.getByRole("radio", { name: /Important/ }));
    expect(check).toBeChecked();
  });

  it("Urgent ABSENT (jamais grise) pour qui n'y a pas droit ; present pour qui peut", () => {
    renderForm({ canUrgent: false });
    expect(screen.queryByRole("radio", { name: /Urgent/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /Important/ })).toBeInTheDocument();
    cleanup();
    renderForm({ canUrgent: true });
    expect(screen.getByRole("radio", { name: /Urgent/ })).toBeInTheDocument();
  });

  it("erreur : role=alert", () => {
    renderForm({ error: "Le titre est obligatoire." });
    expect(screen.getByRole("alert")).toHaveTextContent("Le titre est obligatoire.");
  });

  it("champs de date desactives quand ils ne s'appliquent pas", async () => {
    renderForm();
    const publishAt = screen.getByLabelText("Publier le");
    expect(publishAt).toBeDisabled();
    await fireEvent.click(screen.getByRole("radio", { name: "Plus tard" }));
    expect(publishAt).toBeEnabled();
    const endsAt = screen.getByLabelText("Fin le");
    expect(endsAt).toBeEnabled();
    await fireEvent.click(screen.getByRole("radio", { name: "Sans date de fin" }));
    expect(endsAt).toBeDisabled();
  });

  it("annonce deja publiee : pas de choix de publication, la note le dit", () => {
    renderForm({ allowSchedule: false, publishedNote: "Cette annonce est déjà publiée." });
    expect(screen.queryByLabelText("Publier le")).toBeNull();
    expect(screen.getByText("Cette annonce est déjà publiée.")).toBeInTheDocument();
  });

  describe("confirmation d'une annonce urgente (R-1021)", () => {
    const urgent = { values: formValues({ titre: "Alerte orages", texte: "Ne pas circuler.", niveau: "URGENT", readConfirmationRequired: true }), confirmUrgent: true };

    it("affiche le message exact, un titre, et reposte toutes les valeurs avec confirmeUrgent", () => {
      const view = renderForm(urgent);
      expect(screen.getByRole("heading", { name: /Confirmer l'envoi d'une annonce urgente/ })).toBeInTheDocument();
      expect(screen.getByText("Cette annonce sera envoyée à tous, même à ceux qui ont réduit leurs notifications.")).toBeInTheDocument();
      const hidden = (name: string) => view.container.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`)?.value;
      expect(hidden("titre")).toBe("Alerte orages");
      expect(hidden("niveau")).toBe("URGENT");
      expect(hidden("confirmeUrgent")).toBe("1");
      expect(hidden("readConfirmationRequired")).toBe("on");
      expect(screen.getByRole("button", { name: "Envoyer l'annonce urgente à tous" })).toHaveAttribute("type", "submit");
      expect(screen.getByRole("button", { name: "Revenir au formulaire" })).toHaveAttribute("formaction", "?/revenir");
      // Les champs de saisie ne sont plus la : une seule decision a prendre.
      expect(screen.queryByLabelText("Titre")).toBeNull();
    });

    it("le focus passe sur le titre de la confirmation (clavier et lecteur d'ecran)", async () => {
      renderForm(urgent);
      const heading = screen.getByRole("heading", { name: /Confirmer l'envoi/ });
      await waitFor(() => expect(heading).toHaveFocus());
    });

    it("Echap revient au formulaire (declenche « Revenir au formulaire »)", async () => {
      renderForm(urgent);
      const back = screen.getByRole("button", { name: "Revenir au formulaire" });
      const onClick = vi.fn((event: Event) => event.preventDefault());
      back.addEventListener("click", onClick);
      await fireEvent.keyDown(screen.getByRole("heading", { name: /Confirmer l'envoi/ }), { key: "Escape" });
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("les deux boutons sont atteignables au clavier (ordre de tabulation naturel, pas de piege)", () => {
      renderForm(urgent);
      for (const name of ["Envoyer l'annonce urgente à tous", "Revenir au formulaire"]) {
        expect(screen.getByRole("button", { name })).not.toHaveAttribute("tabindex", "-1");
      }
    });
  });
});

describe("bouton « J'ai lu »", () => {
  it("libelle explicite, region de statut presente des le depart", () => {
    render(ReadConfirmation, { props: { confirmed: false } });
    const button = screen.getByRole("button", { name: "Confirmer ma lecture" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).not.toHaveAttribute("aria-disabled");
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("apres confirmation : MEME bouton, aria-disabled, focus conserve, resultat annonce dans le statut", async () => {
    const view = render(ReadConfirmation, { props: { confirmed: false } });
    const button = screen.getByRole("button", { name: "Confirmer ma lecture" });
    button.focus();
    expect(button).toHaveFocus();
    await view.rerender({ confirmed: true, message: "Merci, votre lecture est confirmée." });
    const after = screen.getByRole("button", { name: "Lecture confirmée" });
    expect(after).toBe(button);
    expect(after).toHaveAttribute("aria-disabled", "true");
    expect(after).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Merci, votre lecture est confirmée.");
  });

  it("une fois confirmee, un nouvel appui n'envoie rien", async () => {
    render(ReadConfirmation, { props: { confirmed: true } });
    const button = screen.getByRole("button", { name: "Lecture confirmée" });
    expect(button).toHaveAttribute("type", "button");
    const submit = vi.fn();
    button.closest("form")!.addEventListener("submit", submit);
    await fireEvent.click(button);
    expect(submit).not.toHaveBeenCalled();
  });

  it("erreur : role=alert", () => {
    render(ReadConfirmation, { props: { confirmed: false, error: "Cette annonce n'est plus en cours." } });
    expect(screen.getByRole("alert")).toHaveTextContent("Cette annonce n'est plus en cours.");
  });
});

describe("liste « Toutes les annonces »", () => {
  function listData(over: Record<string, unknown> = {}) {
    return {
      group: { id: "g1", name: "Village du Lac" },
      canPublish: true,
      onglet: "en-cours" as const,
      q: "",
      projectId: "",
      niveau: "",
      offset: 0,
      pageSize: 20,
      projects: [{ id: "p1", name: "Aménagement du lac", status: "EN_COURS" }],
      items: [annonce({ id: "a1", titre: "Repas des anciens" }), annonce({ id: "a2", titre: "Alerte", niveau: "URGENT" })],
      total: 2,
      scheduled: [],
      filtered: false,
      justRetired: false,
      qError: null,
      canSeeRetired: false,
      ...over,
    };
  }

  it("un seul h1, onglets En cours / Archives avec aria-current, bouton de publication pour qui peut publier", () => {
    render(ListPage, { props: { data: listData() as never } });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const tabs = screen.getByRole("navigation", { name: "Annonces en cours ou archives" });
    expect(within(tabs).getByRole("link", { name: "En cours" })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "Archives" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: /Publier une annonce/ })).toHaveAttribute("href", "/groupes/g1/annonces/nouvelle");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("retrait reussi : region de statut presente des le depart, message seulement apres un retrait", () => {
    const { unmount } = render(ListPage, { props: { data: listData() as never } });
    expect(screen.getByRole("status")).toHaveTextContent("");
    unmount();
    render(ListPage, { props: { data: listData({ justRetired: true }) as never } });
    expect(screen.getByRole("status")).toHaveTextContent("L'annonce est retirée");
  });

  it("apres la redirection d'un retrait, le focus va sur le message de statut (pas sur <body>)", async () => {
    const { unmount } = render(ListPage, { props: { data: listData() as never } });
    expect(screen.getByRole("status")).not.toHaveFocus();
    unmount();
    render(ListPage, { props: { data: listData({ justRetired: true }) as never } });
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    expect(screen.getByRole("status")).toHaveAttribute("tabindex", "-1");
  });

  it("membre simple : pas de bouton de publication", () => {
    render(ListPage, { props: { data: listData({ canPublish: false }) as never } });
    expect(screen.queryByRole("link", { name: /Publier une annonce/ })).toBeNull();
  });

  it("archives : onglet courant, annonces archivees marquees, liens de filtre conservent l'onglet", () => {
    render(ListPage, {
      props: {
        data: listData({
          onglet: "archives",
          items: [annonce({ id: "old", titre: "Vieille annonce", statut: "ARCHIVEE", endsAt: "2026-10-05T08:00:00.000Z" })],
          total: 1,
        }) as never,
      },
    });
    const tabs = screen.getByRole("navigation", { name: "Annonces en cours ou archives" });
    expect(within(tabs).getByRole("link", { name: "Archives" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Archivée depuis le 5 octobre 2026")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Archives (1)" })).toBeInTheDocument();
    expect(document.querySelector('input[type="hidden"][name="onglet"]')).toHaveAttribute("value", "archives");
  });

  it("filtres : recherche, projet et niveau etiquetes, valeurs conservees, lien pour les effacer", () => {
    render(ListPage, { props: { data: listData({ q: "orage", projectId: "p1", niveau: "URGENT", filtered: true }) as never } });
    expect(screen.getByRole("search", { name: "Filtrer et rechercher les annonces" })).toBeInTheDocument();
    expect(screen.getByLabelText("Mot-clé")).toHaveValue("orage");
    expect(screen.getByLabelText("Projet")).toHaveValue("p1");
    expect(screen.getByLabelText("Niveau")).toHaveValue("URGENT");
    expect(screen.getByRole("link", { name: "Effacer les filtres" })).toBeInTheDocument();
  });

  it("etats vides avec un message utile, selon le contexte", () => {
    const { unmount } = render(ListPage, { props: { data: listData({ items: [], total: 0 }) as never } });
    expect(screen.getByText("Rien à signaler pour le moment.")).toBeInTheDocument();
    unmount();
    const second = render(ListPage, { props: { data: listData({ items: [], total: 0, filtered: true, q: "zzz" }) as never } });
    expect(screen.getByText("Aucune annonce ne correspond à ces filtres.")).toBeInTheDocument();
    second.unmount();
    render(ListPage, { props: { data: listData({ items: [], total: 0, onglet: "archives" }) as never } });
    expect(screen.getByText("Aucune annonce archivée.")).toBeInTheDocument();
  });

  it("onglet Retirées : visible seulement pour qui peut les voir, avec explication et etat vide", () => {
    const first = render(ListPage, { props: { data: listData() as never } });
    expect(screen.queryByRole("link", { name: "Retirées" })).toBeNull();
    first.unmount();
    const second = render(ListPage, { props: { data: listData({ canSeeRetired: true }) as never } });
    const tabs = screen.getByRole("navigation", { name: "Annonces en cours, archives ou retirées" });
    expect(within(tabs).getByRole("link", { name: "Retirées" })).toHaveAttribute("href", "?onglet=retirees");
    second.unmount();
    render(ListPage, { props: { data: listData({ canSeeRetired: true, onglet: "retirees", items: [], total: 0 }) as never } });
    expect(screen.getByRole("link", { name: "Retirées" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Aucune annonce retirée.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Retirées (0)" })).toBeInTheDocument();
  });

  it("recherche invalide : message role=alert relie au champ", () => {
    render(ListPage, { props: { data: listData({ qError: "La recherche contient un caractère non autorisé." }) as never } });
    expect(screen.getByRole("alert")).toHaveTextContent("caractère non autorisé");
    expect(screen.getByLabelText("Mot-clé")).toHaveAttribute("aria-invalid", "true");
  });

  it("pagination : plus anciennes / plus recentes selon la position", () => {
    render(ListPage, { props: { data: listData({ offset: 20, pageSize: 20, total: 45, items: [annonce()] }) as never } });
    expect(screen.getByRole("link", { name: "Plus récentes" })).toHaveAttribute("href", "?debut=0".replace("?debut=0", "?"));
    expect(screen.getByRole("link", { name: "Plus anciennes" })).toHaveAttribute("href", "?debut=40");
  });

  it("annonces programmees : section dediee pour qui les voit", () => {
    render(ListPage, {
      props: { data: listData({ scheduled: [annonce({ id: "s", titre: "Plus tard", statut: "PROGRAMMEE", publishAt: "2026-10-20T07:00:00.000Z" })] }) as never },
    });
    expect(screen.getByRole("heading", { level: 2, name: "Programmées" })).toBeInTheDocument();
    expect(screen.getByText("Programmée pour le 20 octobre 2026 à 09 h 00")).toBeInTheDocument();
  });
});

describe("page d'une annonce", () => {
  function detailData(over: Record<string, unknown> = {}, annonceOver: Record<string, unknown> = {}) {
    return {
      group: { id: "g1", name: "Village du Lac" },
      annonce: {
        ...annonce({ niveau: "URGENT", titre: "Coupure d'eau", readConfirmationRequired: true }),
        canEdit: false,
        canManage: false,
        canSeeReaders: false,
        isAuthor: false,
        vuPar: null,
        ...annonceOver,
      },
      readers: null,
      userId: "member",
      justPublished: false,
      breadcrumb: [],
      ...over,
    };
  }

  it("un seul h1 qui annonce le niveau en premier ; le texte est affiche sans etre interprete", () => {
    render(DetailPage, {
      props: { data: detailData({}, { texte: "<b>gras</b>\nSeconde ligne" }) as never, form: null },
    });
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    // Le niveau est dit par la puce (icone + mot) sous le titre ; le titre de la page (onglet du navigateur) porte « Annonce urgente : ».
    expect(headings[0]).toHaveTextContent("Coupure d'eau");
    expect(screen.getByText("Urgent")).toBeInTheDocument();
    expect(document.title).toContain("Annonce urgente : Coupure d'eau");
    expect(document.querySelector("b")).toBeNull();
    expect(screen.getByText(/<b>gras<\/b>/)).toBeInTheDocument();
  });

  it("apres la redirection d'une publication, le focus va sur le message de confirmation", async () => {
    render(DetailPage, { props: { data: detailData({ justPublished: true }, { isAuthor: true }) as never, form: null } });
    const notice = screen.getByText(/L'annonce est publiée/);
    await waitFor(() => expect(notice).toHaveFocus());
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveAttribute("tabindex", "-1");
  });

  it("« Retirer » est une entree du menu ⋯ qui MENE a la confirmation (lien), jamais un bouton qui retire d'un clic ; menu absent sans droit", () => {
    render(DetailPage, { props: { data: detailData({}, { canManage: true, canEdit: true, isAuthor: true }) as never, form: null } });
    expect(document.querySelector('summary[aria-label="Plus d'actions pour l'annonce"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Retirer" })).toHaveAttribute("href", "?retirer=1");
    expect(screen.queryByRole("button", { name: "Confirmer le retrait de l'annonce" })).toBeNull();
    cleanup();
    render(DetailPage, { props: { data: detailData() as never, form: null } });
    expect(document.querySelector('summary[aria-label="Plus d'actions pour l'annonce"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "Retirer" })).toBeNull();
  });

  it("membre : bouton « J'ai lu » ; la vue est enregistree une fois a l'ouverture", async () => {
    render(DetailPage, { props: { data: detailData() as never, form: null } });
    expect(screen.getByRole("button", { name: "Confirmer ma lecture" })).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("/groupes/g1/annonces/a1/vue");
    expect(vi.mocked(fetch).mock.calls[0]![1]).toMatchObject({ method: "POST" });
  });

  it("l'auteur : pas de « J'ai lu », pas de vue enregistree, « Vu par X personnes » et non-confirmes", async () => {
    render(DetailPage, {
      props: {
        data: detailData(
          {
            readers: {
              vuPar: 3,
              destinataires: 5,
              confirmes: 2,
              nonConfirmes: [
                { userId: "u1", nom: "Bruno" },
                { userId: "u2", nom: "Chloé" },
                { userId: "u3", nom: "David" },
              ],
            },
          },
          { isAuthor: true, canSeeReaders: true, canEdit: true, canManage: true, vuPar: 3 },
        ) as never,
        form: null,
      },
    });
    expect(screen.queryByRole("button", { name: /J'ai lu/ })).toBeNull();
    expect(screen.getByText("Vu par 3 personnes")).toBeInTheDocument();
    expect(screen.getByText("2 sur 5 personnes ont confirmé la lecture.")).toBeInTheDocument();
    const pending = screen.getByRole("heading", { name: "N'ont pas encore confirmé (3)" });
    expect(pending).toBeInTheDocument();
    expect(screen.getByText("Chloé")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Modifier" })).toHaveAttribute("href", "/groupes/g1/annonces/a1/modifier");
    expect(screen.getByRole("button", { name: "Épingler" })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("« Vu par 1 personne » au singulier", () => {
    render(DetailPage, {
      props: { data: detailData({}, { canSeeReaders: true, vuPar: 1, readConfirmationRequired: false }) as never, form: null },
    });
    expect(screen.getByText("Vu par 1 personne")).toBeInTheDocument();
  });

  it("annonce programmee : mention « Programmée pour le ... », aucune vue enregistree", async () => {
    render(DetailPage, {
      props: {
        data: detailData({}, { statut: "PROGRAMMEE", publishAt: "2026-10-20T07:00:00.000Z", isAuthor: true, canEdit: true, readConfirmationRequired: false }) as never,
        form: null,
      },
    });
    expect(screen.getByText("Programmée pour le 20 octobre 2026 à 09 h 00")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("annonce archivee : pas de « J'ai lu », mention de l'archivage", () => {
    render(DetailPage, {
      props: { data: detailData({}, { statut: "ARCHIVEE", endsAt: "2026-10-05T08:00:00.000Z" }) as never, form: null },
    });
    expect(screen.queryByRole("button", { name: /J'ai lu/ })).toBeNull();
    expect(screen.getByText("Archivée depuis le 5 octobre 2026")).toBeInTheDocument();
  });

  it("rattachee a un projet : lien vers le projet et « J'ai une question »", () => {
    render(DetailPage, {
      props: { data: detailData({}, { projectId: "p1", projectName: "Aménagement du lac", readConfirmationRequired: false }) as never, form: null },
    });
    expect(screen.getByRole("link", { name: "Projet Aménagement du lac" })).toHaveAttribute("href", "/projets/p1");
    expect(screen.getByRole("link", { name: "J'ai une question sur ce projet" })).toHaveAttribute("href", "/projets/p1/sujets/nouveau");
  });

  it("retirer demande une confirmation explicite : vue de confirmation, texte d'action grave conserve, bouton de confirmation vers ?/retirer", () => {
    render(DetailPage, {
      props: { data: detailData({ confirmRetire: true }, { canManage: true, canEdit: true, readConfirmationRequired: false }) as never, form: null },
    });
    expect(screen.getByText(/Une annonce retirée disparaît pour les membres/)).toBeInTheDocument();
    expect(screen.getByText(/Cette action est définitive./)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirmer le retrait de l'annonce" });
    expect(confirm.closest("form")).toHaveAttribute("action", "?/retirer");
    expect(screen.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", "/groupes/g1/annonces/a1");
  });

  it("messages des actions de gestion dans une region de statut dediee", () => {
    render(DetailPage, {
      props: {
        data: detailData({}, { canManage: true, readConfirmationRequired: false }) as never,
        form: { scope: "gestion", message: "L'annonce est épinglée : elle reste à la une jusqu'à sa date de fin." } as never,
      },
    });
    expect(screen.getByRole("status")).toHaveTextContent("L'annonce est épinglée");
  });
});
