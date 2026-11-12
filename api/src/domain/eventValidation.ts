import { hasLineBreak, hasTab, hasUnsafeTextChars } from "./textSafety";
import type { EventCategory, EventParticipantsVisibility, Result } from "./types";
import { fail, ok } from "./types";

/**
 * Tranche 10 : validation PURE des champs d'un événement (service et schéma de route partagent les mêmes bornes).
 * Texte : caractères de contrôle, NUL et surrogates isolés refusés (`textSafety.ts`), longueurs bornées.
 */

export const EVENT_TITLE_MAX = 120;
export const EVENT_DESCRIPTION_MAX = 5000;
export const EVENT_LIEU_MAX = 200;
export const EVENT_MOTIF_MAX = 500;
export const EVENT_PLACES_MAX_LIMIT = 10_000;
export const EVENT_PERSONNES_MAX = 20;
/** Personnes par réponse autorisées par défaut (un seul membre ne peut pas accaparer les places). Réglable jusqu'à 20. */
export const EVENT_PERSONNES_DEFAULT_MAX = 5;

/** Plafond effectif de personnes pour UNE réponse : le réglage de l'organisateur, jamais au-delà des places de l'événement. */
export function effectivePersonnesMax(e: { personnesMax: number; placesMax: number | null }): number {
  return e.placesMax === null ? e.personnesMax : Math.min(e.personnesMax, e.placesMax);
}
/** Un événement ne peut pas être daté à plus de 3 ans, ni durer plus de 31 jours. */
export const EVENT_MAX_AHEAD_DAYS = 3 * 366;
export const EVENT_MAX_DURATION_DAYS = 31;

const DAY_MS = 24 * 60 * 60 * 1000;
export const EVENT_CATEGORIES: readonly EventCategory[] = ["FETE", "REUNION", "CHANTIER", "SORTIE", "AUTRE"];

/** R-1055/4.4 : liste visible par défaut pour Fête, Sortie, Chantier collectif ; nombre seulement pour Réunion (et Autre, par prudence). */
export function defaultVisibility(categorie: EventCategory): EventParticipantsVisibility {
  return categorie === "FETE" || categorie === "SORTIE" || categorie === "CHANTIER" ? "LISTE" : "NOMBRE";
}

export function isValidDate(d: unknown): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

/** Champs d'un événement après fusion (création ou modification). */
export interface EventFields {
  titre: string;
  description: string | null;
  categorie: EventCategory;
  startsAt: Date;
  endsAt: Date | null;
  lieu: string | null;
  inscriptionActive: boolean;
  placesMax: number | null;
  repondreAvant: Date | null;
  listeAttenteActive: boolean;
  visibiliteParticipants: EventParticipantsVisibility;
  /** Personnes maximum par réponse (1 à 20, au plus `placesMax`). */
  personnesMax: number;
}

export interface ValidateOptions {
  now: Date;
  /** Début à venir exigé (création, ou modification de la date de début). */
  requireFutureStart: boolean;
  /** Date limite à venir exigée (création, ou modification de la date limite). */
  requireFutureDeadline: boolean;
}

/** Texte d'une ligne (titre, lieu) : borné, sans saut de ligne ni caractère nul. */
function cleanLine(label: string, value: string, max: number, required: boolean): Result<string | null, "INVALID_INPUT"> {
  const v = value.trim();
  if (hasUnsafeTextChars(v) || hasLineBreak(v) || hasTab(v)) return fail("INVALID_INPUT", `${label} contient un caractère non autorisé (saut de ligne, tabulation, caractère de contrôle).`);
  if (v.length === 0) return required ? fail("INVALID_INPUT", `${label} est obligatoire.`) : ok(null);
  if (v.length > max) return fail("INVALID_INPUT", `${label} est limité à ${max} caractères.`);
  return ok(v);
}

export function cleanTitle(value: string): Result<string, "INVALID_INPUT"> {
  const r = cleanLine("Le titre", value, EVENT_TITLE_MAX, true);
  if (!r.ok) return r;
  return ok(r.value ?? "");
}

export function cleanLieu(value: string | null | undefined): Result<string | null, "INVALID_INPUT"> {
  if (value === null || value === undefined) return ok(null);
  return cleanLine("Le lieu", value, EVENT_LIEU_MAX, false);
}

export function cleanDescription(value: string | null | undefined): Result<string | null, "INVALID_INPUT"> {
  if (value === null || value === undefined) return ok(null);
  const v = value.trim();
  if (hasUnsafeTextChars(v)) return fail("INVALID_INPUT", "La description contient un caractère non autorisé.");
  if (v.length === 0) return ok(null);
  if (v.length > EVENT_DESCRIPTION_MAX) return fail("INVALID_INPUT", `La description est limitée à ${EVENT_DESCRIPTION_MAX} caractères.`);
  return ok(v);
}

/** Motif d'un refus ou d'une annulation (plusieurs lignes permises). */
export function cleanMotif(value: string | null | undefined, required: boolean): Result<string | null, "INVALID_INPUT"> {
  const v = (value ?? "").trim();
  if (hasUnsafeTextChars(v)) return fail("INVALID_INPUT", "Le motif contient un caractère non autorisé.");
  if (v.length === 0) return required ? fail("INVALID_INPUT", "Le motif est obligatoire.") : ok(null);
  if (v.length > EVENT_MOTIF_MAX) return fail("INVALID_INPUT", `Le motif est limité à ${EVENT_MOTIF_MAX} caractères.`);
  return ok(v);
}

/** Cohérence des dates, des places et des options d'inscription. Les textes sont déjà nettoyés par l'appelant. */
export function validateEventFields(f: EventFields, options: ValidateOptions): Result<null, "INVALID_INPUT"> {
  const { now } = options;
  if (!EVENT_CATEGORIES.includes(f.categorie)) return fail("INVALID_INPUT", "Catégorie inconnue.");
  if (f.visibiliteParticipants !== "LISTE" && f.visibiliteParticipants !== "NOMBRE") return fail("INVALID_INPUT", "Visibilité des participants inconnue.");
  if (!isValidDate(f.startsAt)) return fail("INVALID_INPUT", "Date de début invalide.");
  if (options.requireFutureStart && f.startsAt.getTime() <= now.getTime()) return fail("INVALID_INPUT", "La date de début doit être dans le futur.");
  if (f.startsAt.getTime() > now.getTime() + EVENT_MAX_AHEAD_DAYS * DAY_MS) return fail("INVALID_INPUT", "L'événement ne peut pas être daté à plus de trois ans.");
  if (f.endsAt !== null) {
    if (!isValidDate(f.endsAt)) return fail("INVALID_INPUT", "Date de fin invalide.");
    if (f.endsAt.getTime() <= f.startsAt.getTime()) return fail("INVALID_INPUT", "La fin doit être postérieure au début.");
    if (f.endsAt.getTime() - f.startsAt.getTime() > EVENT_MAX_DURATION_DAYS * DAY_MS) {
      return fail("INVALID_INPUT", `Un événement ne peut pas durer plus de ${EVENT_MAX_DURATION_DAYS} jours.`);
    }
  }
  if (f.placesMax !== null && (!Number.isInteger(f.placesMax) || f.placesMax < 1 || f.placesMax > EVENT_PLACES_MAX_LIMIT)) {
    return fail("INVALID_INPUT", `Le nombre de places doit être un entier entre 1 et ${EVENT_PLACES_MAX_LIMIT}.`);
  }
  if (f.repondreAvant !== null) {
    if (!isValidDate(f.repondreAvant)) return fail("INVALID_INPUT", "Date limite de réponse invalide.");
    if (f.repondreAvant.getTime() > f.startsAt.getTime()) return fail("INVALID_INPUT", "La date limite de réponse ne peut pas dépasser le début de l'événement.");
    if (options.requireFutureDeadline && f.repondreAvant.getTime() <= now.getTime()) {
      return fail("INVALID_INPUT", "La date limite de réponse doit être dans le futur.");
    }
  }
  if (!f.inscriptionActive && (f.placesMax !== null || f.repondreAvant !== null || f.listeAttenteActive)) {
    return fail("INVALID_INPUT", "Les places, la date limite et la liste d'attente demandent d'activer l'inscription.");
  }
  if (f.listeAttenteActive && f.placesMax === null) return fail("INVALID_INPUT", "La liste d'attente demande une limite de places.");
  if (!Number.isInteger(f.personnesMax) || f.personnesMax < 1 || f.personnesMax > EVENT_PERSONNES_MAX) {
    return fail("INVALID_INPUT", `Le nombre de personnes par réponse doit être compris entre 1 et ${EVENT_PERSONNES_MAX}.`);
  }
  if (f.placesMax !== null && f.personnesMax > f.placesMax) {
    return fail("INVALID_INPUT", "Le nombre de personnes par réponse ne peut pas dépasser le nombre de places de l'événement.");
  }
  return ok(null);
}

/** Nombre de personnes d'une réponse : entier de 1 à 20. */
export function validatePersonnes(value: number, cap: number = EVENT_PERSONNES_MAX): Result<number, "INVALID_INPUT"> {
  if (!Number.isInteger(value) || value < 1 || value > EVENT_PERSONNES_MAX) {
    return fail("INVALID_INPUT", `Le nombre de personnes doit être compris entre 1 et ${EVENT_PERSONNES_MAX}.`);
  }
  if (value > cap) {
    return fail("INVALID_INPUT", `Cet événement accepte au plus ${cap} personne${cap > 1 ? "s" : ""} par réponse (vous compris).`);
  }
  return ok(value);
}
