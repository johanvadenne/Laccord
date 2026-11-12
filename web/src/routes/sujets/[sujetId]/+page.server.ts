import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { anonymatModeSchema, avisValeurSchema, voteInteretValeurSchema, type ResponsableDto, type TacheDto } from "@laccord/api/contract";
import { allowedKinds, parseContribType, PUBLISHED_MESSAGES } from "$lib/contribOptions";
import { effectiveAnonymatMode, readViewer } from "$lib/server/sujetContext";
import { argumentActions, creationNames, historicCreation, responsableActions } from "$lib/server/sujetContrib";
import { parseSujetTab, parseVoir, tabAccessibleName, tabsFor, TAB_LABELS, type SujetTab } from "$lib/sujetTabs";
import { stepLine } from "$lib/sujetView";

/** Statuts où les lectures du débat (balance, points d'accord…) existent : le débat reste consultable en lecture seule (H11, vérifié sur l'API). */
const FROM_DEBAT = new Set(["DEBAT", "RELECTURE", "VOTE_FINAL", "VALIDE", "REFUSE_AU_VOTE", "REALISATION", "TERMINE"]);
const REALISATION_STATUSES = new Set(["VALIDE", "REALISATION", "TERMINE"]);
const NO_TASKS: { responsables: ResponsableDto[]; taches: TacheDto[] } = { responsables: [], taches: [] };

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const sujetId = event.params.sujetId;

  const viewer = await readViewer(event, user, sujetId);
  if (!viewer) return { forbidden: true, sujet: null, userId: user.id, hideBreadcrumb: true } as const;
  const { sujet } = viewer;

  const voir = parseVoir(event.url.searchParams.get("voir"));
  const tab = parseSujetTab(event.url.searchParams.get("onglet"), sujet.status, voir);
  const wantsAll = event.url.searchParams.get("tout") === "1";

  // R-25 : les noms des membres ne servent qu'aux contributions nominatives ; les contributions anonymes affichent « Membre N » (rédigé par l'API).
  const memberNames = await api.listGroupMemberNames(event, sujet.groupId).catch(() => []);
  const canEditSujetAnonymatMode = viewer.isAdmin && (sujet.status === "EN_ATTENTE_VALIDATION" || sujet.status === "PROPOSE");
  const effectiveMode = canEditSujetAnonymatMode ? await effectiveAnonymatMode(event, sujet) : "NOMINATIF";

  const voteSummary =
    sujet.status === "VOTE_INTERET" || sujet.status === "DEBAT" || sujet.status === "PAS_RETENU"
      ? await api.getVoteInteretSummary(event, sujetId).catch((err: unknown) => {
          if (sujet.status === "DEBAT") return null;
          throw err;
        })
      : null;

  const inDebat = sujet.status === "DEBAT";
  const hasDebatReads = FROM_DEBAT.has(sujet.status);
  const [avisSummary, balance, questions, problemes, choixList, pointsAccord] = hasDebatReads
    ? await Promise.all([
        inDebat ? api.getAvisSummary(event, sujetId) : Promise.resolve(null),
        api.getBalance(event, sujetId),
        inDebat ? api.listQuestions(event, sujetId) : Promise.resolve(null),
        inDebat ? api.listProblemes(event, sujetId) : Promise.resolve(null),
        inDebat ? api.listChoix(event, sujetId) : Promise.resolve(null),
        api.listTopPointsAccord(event, sujetId),
      ])
    : [null, null, null, null, null, null];

  // Vue complète d'un camp (`?voir=pour|contre`, ancien lien conservé) : toutes les raisons du camp.
  const extra = tab === "debat" && voir && hasDebatReads ? await api.listArgumentsBySide(event, sujetId, voir === "pour" ? "POUR" : "CONTRE") : null;

  const { responsables, taches } = REALISATION_STATUSES.has(sujet.status)
    ? {
        responsables: await api.listResponsables(event, sujetId).catch(() => []),
        taches: await api.listTaches(event, sujetId).catch(() => []),
      }
    : NO_TASKS;

  const addKinds = allowedKinds({
    status: sujet.status,
    active: viewer.active,
    role: viewer.role,
    isResponsable: responsables.some((r) => r.userId === user.id && r.statut === "ACCEPTE"),
    projectClosed: viewer.projectClosed,
  });
  const debatCount = balance ? balance.pour.totalCount + balance.contre.totalCount : 0;
  const counts: Partial<Record<SujetTab, number>> = {
    debat: debatCount,
    questions: questions?.length ?? 0,
    problemes: problemes?.length ?? 0,
    choix: choixList?.length ?? 0,
    taches: taches.length,
  };
  const tabs = tabsFor(sujet.status).map((key) => {
    const count = key === "resume" ? null : (counts[key] ?? 0);
    return { key, label: TAB_LABELS[key], count, name: tabAccessibleName(key, count) };
  });

  const published = parseContribType(event.url.searchParams.get("publie"));
  const highlight = event.url.searchParams.get("nouvelle");

  return {
    forbidden: false as const,
    sujet,
    userId: user.id,
    isActive: viewer.active,
    isAdmin: viewer.isAdmin,
    isAdminOrModo: viewer.isAdminOrModo,
    isAuthor: viewer.isAuthor,
    projectClosed: viewer.projectClosed,
    memberNames,
    effectiveAnonymatMode: effectiveMode,
    canEditSujetAnonymatMode,
    hideBreadcrumb: true,
    tab,
    tabs,
    voir,
    wantsAll,
    stepLine: stepLine(sujet, new Date()),
    addKinds,
    voteSummary,
    avisSummary,
    balance,
    extra,
    questions,
    problemes,
    choixList,
    pointsAccord,
    responsables,
    taches,
    publishedMessage: published ? PUBLISHED_MESSAGES[published] : null,
    highlightId: highlight && isValidId(highlight) ? highlight : null,
  };
};

function apiFail(err: unknown, context?: string, fallbackStatus = 400) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : fallbackStatus;
    return fail(status, { error: err.message, context });
  }
  throw err;
}

export const actions: Actions = {
  validate: async (event) => {
    try {
      await api.validateSujet(event, event.params.sujetId);
    } catch (err) {
      return apiFail(err, "validate");
    }
    return { validated: true };
  },

  refuse: async (event) => {
    const form = await event.request.formData();
    const motif = String(form.get("motif") ?? "").trim();
    if (motif.length === 0) {
      return fail(400, { error: "Indiquez le motif du refus. Il sera transmis à l'auteur.", context: "refuse", field: "motif" });
    }
    try {
      await api.refuseSujet(event, event.params.sujetId, motif);
    } catch (err) {
      return apiFail(err, "refuse");
    }
    return { refused: true };
  },

  openVoteInteret: async (event) => {
    try {
      await api.openVoteInteret(event, event.params.sujetId);
    } catch (err) {
      return apiFail(err, "open-vote-interet");
    }
    return { opened: true };
  },

  openDebat: async (event) => {
    try {
      await api.openDebatDirectly(event, event.params.sujetId);
    } catch (err) {
      return apiFail(err, "open-debat");
    }
    return { opened: true };
  },

  // Vote d'intérêt SECRET (R-80) : le retour d'action ne répète pas la valeur choisie.
  voteInteret: async (event) => {
    const form = await event.request.formData();
    const parsed = voteInteretValeurSchema.safeParse(form.get("valeur"));
    if (!parsed.success) return fail(400, { error: "Choisissez Oui ou Non.", context: "vote-interet" });
    try {
      await api.voteInteret(event, event.params.sujetId, parsed.data);
    } catch (err) {
      return apiFail(err, "vote-interet");
    }
    return { voted: true };
  },

  avis: async (event) => {
    const form = await event.request.formData();
    const parsed = avisValeurSchema.safeParse(form.get("valeur"));
    if (!parsed.success) return fail(400, { error: "Choisissez Pour, Contre ou Sans avis.", context: "avis" });
    try {
      await api.giveAvis(event, event.params.sujetId, parsed.data);
    } catch (err) {
      return apiFail(err, "avis");
    }
    return { avisGiven: true };
  },

  // R-670 : le mot « Argument » n'apparaît jamais ici. Mêmes fonctions que la page de repli `/sujets/<id>/ajouter`.
  [creationNames.pour]: historicCreation("pour"),
  [creationNames.contre]: historicCreation("contre"),
  [creationNames.question]: historicCreation("question"),
  [creationNames.probleme]: historicCreation("probleme"),
  [creationNames.choix]: historicCreation("choix"),

  // Réagir, répondre, signaler, modifier, retirer, préciser : le MÊME code sert la page de raison.
  ...argumentActions,
  ...responsableActions,

  changerAnonymatSujet: async (event) => {
    const form = await event.request.formData();
    const parsed = anonymatModeSchema.safeParse(form.get("mode"));
    if (!parsed.success) return fail(400, { error: "Choisissez un mode de confidentialité.", context: "sujet-anonymat-mode" });
    try {
      await api.updateSujetAnonymatMode(event, event.params.sujetId, parsed.data);
    } catch (err) {
      return apiFail(err, "sujet-anonymat-mode");
    }
    return { sujetAnonymatModeUpdated: true };
  },

  validerPointAccord: async (event) => {
    const form = await event.request.formData();
    const argumentId = String(form.get("argumentId") ?? "");
    try {
      await api.validatePointAccord(event, argumentId);
    } catch (err) {
      return apiFail(err, `point-accord-${argumentId}`);
    }
    return { pointAccordValidated: argumentId };
  },

  // Action grave : la page de confirmation `/cloturer-debat` poste ici ; l'ancienne adresse reste appelable.
  clotureDebat: async (event) => {
    try {
      await api.closeDebat(event, event.params.sujetId);
    } catch (err) {
      return apiFail(err, "cloture-debat");
    }
    return { debatCloture: true };
  },
};
