import { fail, type Actions, type RequestEvent } from "@sveltejs/kit";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import {
  argumentReplyTextSchema,
  argumentTextSchema,
  choixOptionLabelSchema,
  choixTitleSchema,
  problemeTitleSchema,
  questionTitleSchema,
  signalementMotifSchema,
  tacheTitreSchema,
} from "@laccord/api/contract";
import type { ContribKind } from "$lib/contribOptions";

/**
 * Logique de création PARTAGÉE (tranche 20) par les actions historiques de `/sujets/<id>` (`?/raisonPour`, `?/poserQuestion`…), par la page de
 * repli `/sujets/<id>/ajouter` et par la boîte (qui poste vers cette même page) : une seule validation, un seul jeu de messages, aucune logique
 * de droit côté web (l'API refuse avec 403 / 409). Les messages de validation font 20 mots au plus et disent quoi corriger.
 */
export type ContribFailure = {
  ok: false;
  status: 400 | 403 | 404 | 409;
  error: string;
  /** Champ réellement fautif (le seul à porter `aria-invalid`). */
  field?: string;
  /** Saisie à conserver (jamais un secret : texte de la contribution). */
  values: Record<string, string>;
};
export type ContribOutcome = { ok: true; id: string | null } | ContribFailure;

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

function refused(err: unknown, values: Record<string, string>): ContribFailure {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
    return { ok: false, status, error: err.message, values };
  }
  throw err;
}

function invalid(error: string, field: string, values: Record<string, string>): ContribFailure {
  return { ok: false, status: 400, error, field, values };
}

export async function submitContribution(event: RequestEvent, sujetId: string, kind: ContribKind, form: FormData): Promise<ContribOutcome> {
  switch (kind) {
    case "pour":
    case "contre": {
      const values = { text: text(form, "text"), detail: text(form, "detail").trim(), ...(form.get("estAnonyme") === "on" ? { estAnonyme: "on" } : {}) };
      const parsed = argumentTextSchema.safeParse(values.text);
      if (!parsed.success) {
        const tooLong = parsed.error.issues[0]?.code === "too_big";
        return invalid(tooLong ? "Votre raison est trop longue : 200 caractères au plus." : "Il manque votre raison. Écrivez une phrase.", "text", values);
      }
      try {
        const created = await api.createArgument(event, sujetId, {
          orientation: kind === "pour" ? "POUR" : "CONTRE",
          text: parsed.data,
          detail: values.detail || undefined,
          estAnonyme: values.estAnonyme === "on",
        });
        return { ok: true, id: created.id };
      } catch (err) {
        return refused(err, values);
      }
    }
    case "question": {
      const values = { title: text(form, "title"), detail: text(form, "detail").trim() };
      const parsed = questionTitleSchema.safeParse(values.title);
      if (!parsed.success) {
        const tooLong = parsed.error.issues[0]?.code === "too_big";
        return invalid(tooLong ? "Votre question est trop longue : 300 caractères au plus." : "Il manque votre question. Écrivez une phrase.", "title", values);
      }
      try {
        const created = await api.createQuestion(event, sujetId, { title: parsed.data, detail: values.detail || undefined });
        return { ok: true, id: created.id };
      } catch (err) {
        return refused(err, values);
      }
    }
    case "probleme": {
      const values = { title: text(form, "title"), detail: text(form, "detail").trim() };
      const parsed = problemeTitleSchema.safeParse(values.title);
      if (!parsed.success) {
        const tooLong = parsed.error.issues[0]?.code === "too_big";
        return invalid(tooLong ? "Le problème est trop long : 200 caractères au plus." : "Il manque le problème. Décrivez-le en une phrase.", "title", values);
      }
      try {
        const created = await api.createProbleme(event, sujetId, { title: parsed.data, detail: values.detail || undefined });
        return { ok: true, id: created.id };
      } catch (err) {
        return refused(err, values);
      }
    }
    case "choix": {
      const values = {
        title: text(form, "title"),
        detail: text(form, "detail").trim(),
        option1: text(form, "option1"),
        option2: text(form, "option2"),
        option3: text(form, "option3"),
        option4: text(form, "option4"),
      };
      const parsedTitle = choixTitleSchema.safeParse(values.title);
      if (!parsedTitle.success) {
        const tooLong = parsedTitle.error.issues[0]?.code === "too_big";
        return invalid(tooLong ? "Le choix est trop long : 200 caractères au plus." : "Il manque le choix à faire. Écrivez-le en une phrase.", "title", values);
      }
      const names = ["option1", "option2", "option3", "option4"] as const;
      const filled = names.map((name) => ({ name, value: values[name].trim() })).filter((o) => o.value.length > 0);
      if (filled.length < 2) {
        const missing = values.option1.trim() ? "option2" : "option1";
        return invalid("Il faut au moins deux options. Écrivez-les chacune sur sa ligne.", missing, values);
      }
      for (const option of filled) {
        const parsedOption = choixOptionLabelSchema.safeParse(option.value);
        if (!parsedOption.success) return invalid("Une option est trop longue : 100 caractères au plus.", option.name, values);
      }
      try {
        const created = await api.createChoix(event, sujetId, { title: parsedTitle.data, detail: values.detail || undefined, options: filled.map((o) => o.value) });
        return { ok: true, id: created.choix.id };
      } catch (err) {
        return refused(err, values);
      }
    }
    case "tache": {
      const values = { titre: text(form, "titre"), type: text(form, "type") || "SIMPLE", description: text(form, "description").trim(), ...(form.get("chercheDeLAide") === "on" ? { chercheDeLAide: "on" } : {}) };
      const parsed = tacheTitreSchema.safeParse(values.titre);
      if (!parsed.success) {
        const tooLong = parsed.error.issues[0]?.code === "too_big";
        return invalid(tooLong ? "Le titre est trop long : 200 caractères au plus." : "Il manque le titre de la tâche. Écrivez quelques mots.", "titre", values);
      }
      const type = values.type === "LIEU" || values.type === "BENEVOLES" ? values.type : "SIMPLE";
      try {
        const created = await api.createTache(event, sujetId, { titre: parsed.data, type, description: values.description || undefined, chercheDeLAide: values.chercheDeLAide === "on" });
        return { ok: true, id: created.id };
      } catch (err) {
        return refused(err, values);
      }
    }
    case "responsable": {
      const values = { userId: text(form, "userId").trim() };
      if (values.userId.length === 0) return invalid("Choisissez un membre à désigner.", "userId", values);
      try {
        const created = await api.designateResponsable(event, sujetId, { userId: values.userId });
        return { ok: true, id: created.id };
      } catch (err) {
        return refused(err, values);
      }
    }
  }
}

/** Forme historique des échecs d'action de `/sujets/<id>` : `{ error, context }`. */
export function historicFailure(failure: ContribFailure, context: string) {
  return fail(failure.status, { error: failure.error, context });
}

/**
 * Actions d'une raison (répondre, signaler, modifier, retirer, préciser) : le MÊME code sert `/sujets/<id>?/repondreArgument` (historique) et
 * `/sujets/<id>/raisons/<argumentId>?/repondreArgument`. Chaque action lit `argumentId` dans le formulaire ; l'API refuse tout tiers.
 */
function apiFail(err: unknown, context: string) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
    return fail(status, { error: err.message, context });
  }
  throw err;
}

export const argumentActions: Actions = {
  reagir: async (event) => {
    const form = await event.request.formData();
    const argumentId = text(form, "argumentId");
    const type = text(form, "type") === "PAS_D_ACCORD" ? "PAS_D_ACCORD" : "D_ACCORD";
    try {
      await api.reactToArgument(event, argumentId, type);
    } catch (err) {
      return apiFail(err, `reagir-${argumentId}`);
    }
    return { reacted: argumentId };
  },

  signalerArgument: async (event) => {
    const form = await event.request.formData();
    const argumentId = text(form, "argumentId");
    const parsedMotif = signalementMotifSchema.safeParse(form.get("motif"));
    const commentaire = text(form, "commentaire").trim();
    if (!parsedMotif.success) return fail(400, { error: "Choisissez le motif du signalement.", context: `report-${argumentId}` });
    try {
      await api.reportArgument(event, argumentId, { motif: parsedMotif.data, commentaire: commentaire || undefined });
    } catch (err) {
      return apiFail(err, `report-${argumentId}`);
    }
    return { reported: argumentId };
  },

  repondreArgument: async (event) => {
    const form = await event.request.formData();
    const argumentId = text(form, "argumentId");
    const parsed = argumentReplyTextSchema.safeParse(text(form, "text"));
    if (!parsed.success) {
      const tooLong = parsed.error.issues[0]?.code === "too_big";
      return fail(400, { error: tooLong ? "Votre réponse est trop longue : 300 caractères au plus." : "Il manque votre réponse. Écrivez une phrase.", context: `reply-${argumentId}`, field: "text" });
    }
    try {
      await api.replyToArgument(event, argumentId, parsed.data);
    } catch (err) {
      return apiFail(err, `reply-${argumentId}`);
    }
    return { replied: argumentId };
  },

  modifierArgument: async (event) => {
    const form = await event.request.formData();
    const argumentId = text(form, "argumentId");
    const detail = text(form, "detail").trim();
    const parsed = argumentTextSchema.safeParse(text(form, "text"));
    if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? "Texte invalide.", context: `edit-${argumentId}`, field: "text" });
    try {
      await api.editArgument(event, argumentId, { text: parsed.data, detail: detail || undefined });
    } catch (err) {
      return apiFail(err, `edit-${argumentId}`);
    }
    return { edited: argumentId };
  },

  retirerArgument: async (event) => {
    const form = await event.request.formData();
    const argumentId = text(form, "argumentId");
    try {
      await api.withdrawArgument(event, argumentId);
    } catch (err) {
      return apiFail(err, `withdraw-${argumentId}`);
    }
    return { withdrawn: argumentId };
  },

  preciserArgument: async (event) => {
    const form = await event.request.formData();
    const argumentId = text(form, "argumentId");
    const parsed = argumentTextSchema.safeParse(text(form, "text"));
    if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? "Texte invalide.", context: `precise-${argumentId}`, field: "text" });
    try {
      await api.preciseArgument(event, argumentId, parsed.data);
    } catch (err) {
      return apiFail(err, `precise-${argumentId}`);
    }
    return { precised: argumentId };
  },
};

// ---------------------------------------------------------------------------
// Actions de création : historiques (`/sujets/<id>?/raisonPour`…) et de la page de repli (`/sujets/<id>/ajouter?/raisonPour`…).
// ---------------------------------------------------------------------------
import { redirect, type Action } from "@sveltejs/kit";
import { tabOfKind } from "$lib/contribOptions";
import { isValidId } from "$lib/server/apiPath";

const HISTORIC_NAMES = { pour: "raisonPour", contre: "raisonContre", question: "poserQuestion", probleme: "signalerProbleme", choix: "poserChoix" } as const;
type CreationKind = keyof typeof HISTORIC_NAMES;

const HISTORIC_SUCCESS: Record<CreationKind, Record<string, unknown>> = {
  pour: { raisonCreated: "pour" },
  contre: { raisonCreated: "contre" },
  question: { questionCreated: true },
  probleme: { problemeCreated: true },
  choix: { choixCreated: true },
};

/** Action historique : mêmes clés de retour qu'avant la tranche 20 (`{ error, context }` en échec). */
export function historicCreation(kind: CreationKind): Action {
  return async (event) => {
    const outcome = await submitContribution(event, event.params.sujetId ?? "", kind, await event.request.formData());
    return outcome.ok ? HISTORIC_SUCCESS[kind] : historicFailure(outcome, kind === "probleme" ? "probleme" : kind);
  };
}

/** Action de la page de repli et de la boîte : succès = redirection vers l'onglet qui montre la contribution (jamais de valeur secrète dans l'adresse). */
export function pageCreation(kind: CreationKind): Action {
  return async (event) => {
    const sujetId = event.params.sujetId ?? "";
    const outcome = await submitContribution(event, sujetId, kind, await event.request.formData());
    if (!outcome.ok) return fail(outcome.status, { error: outcome.error, field: outcome.field ?? null, values: outcome.values, kind });
    const query = new URLSearchParams({ onglet: tabOfKind(kind), publie: kind });
    if (outcome.id && isValidId(outcome.id)) query.set("nouvelle", outcome.id);
    throw redirect(303, `/sujets/${encodeURIComponent(sujetId)}?${query.toString()}`);
  };
}

export const creationNames = HISTORIC_NAMES;

/** Réponse à une désignation de responsable (« Accepter » / « Refuser ») : appelable depuis `/sujets/<id>` ET `/sujets/<id>/realisation`. */
export const responsableActions: Actions = {
  repondreResponsable: async (event) => {
    const form = await event.request.formData();
    const responsableId = text(form, "responsableId");
    const accept = text(form, "accept") === "true";
    try {
      await api.respondToResponsable(event, responsableId, { accept });
    } catch (err) {
      return apiFail(err, "responsable");
    }
    return { responded: responsableId };
  },
};
