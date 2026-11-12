/**
 * Formulaire d'événement (création, proposition, modification) : lecture des champs, validation et corps de requête.
 * Aucune dépendance serveur : utilisable par les actions SvelteKit et par les tests.
 */
import type { CreateEventBody, EventCategoryDto, UpdateEventBody } from "@laccord/api/contract";
import { defaultVisibility, hasLineBreak, hasTab, hasUnsafeTextChars, parisLocalToUtc, parisParts } from "@laccord/api/contract";
import { fromLocalInput, localInputProblem, toLocalInput } from "./announcements";
import { CATEGORY_ORDER } from "./events";

export const EVENT_TITLE_MAX = 120;
export const EVENT_DESCRIPTION_MAX = 5000;
export const EVENT_LIEU_MAX = 200;

/** Personnes par réponse autorisées par défaut (identique à l'API). */
export const DEFAULT_PERSONNES_MAX = "5";

export type Visibility = "LISTE" | "NOMBRE";

export interface EventFormValues {
  titre: string;
  categorie: EventCategoryDto;
  description: string;
  lieu: string;
  startsLocal: string;
  /** « » = pas d'heure de fin. */
  endsLocal: string;
  /** « » = tout le groupe. */
  projectId: string;
  inscriptionActive: boolean;
  /** « » = places illimitées. */
  placesMax: string;
  /** « » = pas de date limite. */
  repondreAvantLocal: string;
  listeAttenteActive: boolean;
  visibilite: Visibility;
  /** Personnes maximum par réponse (« 5 » par défaut). */
  personnesMax: string;
}

// Visibilité proposée par défaut selon la catégorie (doc §4.4) : règle partagée avec l'API (contrat).
export { defaultVisibility };

/** Proposition de départ d'un nouvel événement : « demain 18 h », calculée sur le JOUR CIVIL de Paris (pas « maintenant + 24 h »). */
export function defaultStartLocal(now: Date): string {
  const p = parisParts(now);
  // Date.UTC normalise le jour suivant (fin de mois, fin d'année) avant le calcul de l'heure locale.
  const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return toLocalInput(parisLocalToUtc(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), 18, 0));
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function readEventFormValues(form: FormData): EventFormValues {
  const categorie = CATEGORY_ORDER.find((c) => c === text(form, "categorie")) ?? "AUTRE";
  const visibilite: Visibility = text(form, "visibilite") === "NOMBRE" ? "NOMBRE" : text(form, "visibilite") === "LISTE" ? "LISTE" : defaultVisibility(categorie);
  return {
    titre: text(form, "titre"),
    categorie,
    description: text(form, "description"),
    lieu: text(form, "lieu"),
    // Formulaire à deux champs (date, heure) : recomposés ici ; une saisie partielle reste partielle (le champ fautif est désigné au rendu).
    startsLocal: form.has("startsDate") ? `${text(form, "startsDate")}T${text(form, "startsTime")}` : text(form, "startsLocal"),
    endsLocal: text(form, "endsLocal"),
    projectId: text(form, "projectId"),
    inscriptionActive: form.get("inscriptionActive") === "on",
    placesMax: text(form, "placesMax").trim(),
    repondreAvantLocal: text(form, "repondreAvantLocal"),
    listeAttenteActive: form.get("listeAttenteActive") === "on",
    visibilite,
    personnesMax: text(form, "personnesMax").trim() || DEFAULT_PERSONNES_MAX,
  };
}

/** Saut de printemps : 02:30 n'existe pas le dernier dimanche de mars (on passe de 02:00 à 03:00). */
const MISSING_HOUR_MESSAGE = (which: string) =>
  `L'heure ${which} choisie n'existe pas ce jour-là (passage à l'heure d'été : on passe de 2 h à 3 h). Choisissez une autre heure.`;

export type Built<T> = { ok: true; body: T } | { ok: false; error: string };

/** Validation locale, avant l'API (qui revalide tout) : messages en français, un seul à la fois. */
export function validateEventValues(values: EventFormValues): string | null {
  const titre = values.titre.trim();
  if (titre.length === 0) return "Le titre est obligatoire.";
  if (hasUnsafeTextChars(titre)) return "Le titre contient un caractère non autorisé.";
  if (hasLineBreak(titre) || hasTab(titre)) return "Le titre doit tenir sur une seule ligne.";
  if (titre.length > EVENT_TITLE_MAX) return `Le titre est limité à ${EVENT_TITLE_MAX} caractères.`;
  if (hasUnsafeTextChars(values.description)) return "La description contient un caractère non autorisé.";
  if (values.description.trim().length > EVENT_DESCRIPTION_MAX) return `La description est limitée à ${EVENT_DESCRIPTION_MAX} caractères.`;
  const lieu = values.lieu.trim();
  if (hasUnsafeTextChars(lieu) || hasLineBreak(lieu) || hasTab(lieu)) return "Le lieu contient un caractère non autorisé.";
  if (lieu.length > EVENT_LIEU_MAX) return `Le lieu est limité à ${EVENT_LIEU_MAX} caractères.`;
  if (localInputProblem(values.startsLocal) === "INEXISTANTE") return MISSING_HOUR_MESSAGE("de début");
  if (!fromLocalInput(values.startsLocal)) return "La date et l'heure de début sont obligatoires : choisissez une date et une heure.";
  if (localInputProblem(values.endsLocal) === "INEXISTANTE") return MISSING_HOUR_MESSAGE("de fin");
  if (values.endsLocal.trim() !== "" && !fromLocalInput(values.endsLocal)) return "La date de fin est invalide. Choisissez une date et une heure, ou laissez vide.";
  if (values.placesMax !== "" && !/^[1-9][0-9]{0,4}$/.test(values.placesMax)) return "Le nombre de places doit être un nombre entier d'au moins 1.";
  if (localInputProblem(values.repondreAvantLocal) === "INEXISTANTE") return MISSING_HOUR_MESSAGE("limite de réponse");
  if (values.repondreAvantLocal.trim() !== "" && !fromLocalInput(values.repondreAvantLocal)) return "La date limite de réponse est invalide. Choisissez une date et une heure, ou laissez vide.";
  if (!/^([1-9]|1[0-9]|20)$/.test(values.personnesMax)) return "Le nombre de personnes par réponse doit être un entier de 1 à 20.";
  if (values.placesMax !== "" && Number(values.personnesMax) > Number(values.placesMax)) return "Le nombre de personnes par réponse ne peut pas dépasser le nombre de places.";
  if (values.listeAttenteActive && values.placesMax === "") return "La liste d'attente demande une limite de places.";
  if (!values.inscriptionActive && (values.placesMax !== "" || values.repondreAvantLocal.trim() !== "" || values.listeAttenteActive)) {
    return "La limite de places, la date limite et la liste d'attente demandent d'activer l'inscription.";
  }
  const start = fromLocalInput(values.startsLocal);
  const end = fromLocalInput(values.endsLocal);
  if (start && end && new Date(end).getTime() <= new Date(start).getTime()) return "L'heure de fin doit être postérieure au début.";
  return null;
}

function common(values: EventFormValues) {
  const lieu = values.lieu.trim();
  const description = values.description.trim();
  return {
    titre: values.titre.trim(),
    categorie: values.categorie,
    startsAt: fromLocalInput(values.startsLocal) ?? "",
    endsAt: values.endsLocal.trim() === "" ? null : fromLocalInput(values.endsLocal),
    lieu: lieu === "" ? null : lieu,
    description: description === "" ? null : description,
    projectId: values.projectId === "" ? null : values.projectId,
    inscriptionActive: values.inscriptionActive,
    placesMax: values.placesMax === "" ? null : Number(values.placesMax),
    repondreAvant: values.repondreAvantLocal.trim() === "" ? null : fromLocalInput(values.repondreAvantLocal),
    listeAttenteActive: values.listeAttenteActive,
    visibiliteParticipants: values.visibilite,
    personnesMax: Number(values.personnesMax),
  };
}

export function toCreateBody(values: EventFormValues): Built<CreateEventBody> {
  const invalid = validateEventValues(values);
  if (invalid) return { ok: false, error: invalid };
  return { ok: true, body: common(values) };
}

/** Valeurs de formulaire d'un événement existant (champs date en heure de Paris, à la minute : les secondes sont tronquées). */
export function eventToFormValues(e: {
  titre: string;
  categorie: EventCategoryDto;
  description: string | null;
  lieu: string | null;
  startsAt: string;
  endsAt: string | null;
  projectId: string | null;
  inscriptionActive: boolean;
  placesMax: number | null;
  repondreAvant: string | null;
  listeAttenteActive: boolean;
  visibiliteParticipants: Visibility;
  personnesMax: number;
}): EventFormValues {
  return {
    titre: e.titre,
    categorie: e.categorie,
    description: e.description ?? "",
    lieu: e.lieu ?? "",
    startsLocal: toLocalInput(e.startsAt),
    endsLocal: e.endsAt ? toLocalInput(e.endsAt) : "",
    projectId: e.projectId ?? "",
    inscriptionActive: e.inscriptionActive,
    placesMax: e.placesMax === null ? "" : String(e.placesMax),
    repondreAvantLocal: e.repondreAvant ? toLocalInput(e.repondreAvant) : "",
    listeAttenteActive: e.listeAttenteActive,
    visibilite: e.visibiliteParticipants,
    personnesMax: String(e.personnesMax),
  };
}

/**
 * Corps de modification. Avec les valeurs INITIALES du formulaire, seuls les champs réellement modifiés partent : un début
 * ou une date limite qui a des secondes (le champ n'affiche que la minute) n'est jamais renvoyé tronqué, donc jamais pris
 * pour un changement de date (l'API refuserait « début dans le futur » sur un événement en cours).
 */
export function toUpdateBody(values: EventFormValues, initial?: EventFormValues | null): Built<UpdateEventBody> {
  const invalid = validateEventValues(values);
  if (invalid) return { ok: false, error: invalid };
  const full = common(values);
  if (!initial) return { ok: true, body: full };
  const was = common(initial);
  const body: Record<string, unknown> = {};
  for (const key of Object.keys(full) as Array<keyof typeof full>) {
    if (JSON.stringify(full[key]) !== JSON.stringify(was[key])) body[key] = full[key];
  }
  // Les dates comparées sont celles des champs (minute) : `common` les convertit de la même façon des deux côtés.
  return { ok: true, body: body as UpdateEventBody };
}

/** Instantané des valeurs initiales posté par le formulaire de modification ; `null` s'il manque ou est illisible. */
export function readInitialValues(form: FormData): EventFormValues | null {
  const raw = form.get("initial");
  if (typeof raw !== "string" || raw === "") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isEventFormValues(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Valeurs renvoyées par une action en erreur : contrôle de forme avant de les rendre au formulaire. */
export function isEventFormValues(value: unknown): value is EventFormValues {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.titre === "string" &&
    typeof v.startsLocal === "string" &&
    typeof v.placesMax === "string" &&
    typeof v.personnesMax === "string" &&
    typeof v.inscriptionActive === "boolean" &&
    (v.visibilite === "LISTE" || v.visibilite === "NOMBRE") &&
    CATEGORY_ORDER.some((c) => c === v.categorie)
  );
}
