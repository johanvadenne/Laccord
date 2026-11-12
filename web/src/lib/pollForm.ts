/**
 * Formulaire de création d'un sondage (tranche 11) : lecture des champs, validation locale et corps de requête.
 * Aucune dépendance serveur : utilisable par les actions SvelteKit, les composants et les tests. Les mêmes règles que
 * l'API (qui revalide tout) avec des messages lisibles, un seul à la fois.
 */
import type { CreatePollBody, PollFormatDto } from "@laccord/api/contract";
import {
  hasLineBreak,
  hasTab,
  hasUnsafeTextChars,
  POLL_MAX_DURATION_DAYS,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX_LENGTH as POLL_OPTION_MAX,
  POLL_QUESTION_MAX_LENGTH as POLL_QUESTION_MAX,
} from "@laccord/api/contract";
import { fromLocalInput, localInputProblem } from "./announcements";

// Bornes définies UNE fois, dans le contrat de l'API.
export {
  POLL_MAX_DURATION_DAYS,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX_LENGTH as POLL_OPTION_MAX,
  POLL_QUESTION_MAX_LENGTH as POLL_QUESTION_MAX,
} from "@laccord/api/contract";
/** Nombre de champs proposés au départ (le JavaScript permet d'en ajouter jusqu'à 10 ; sans lui, ces champs suffisent). */
export const INITIAL_FIELDS = 4;

export interface PollDateValue {
  /** Valeur d'un champ `datetime-local` (heure de Paris). */
  debut: string;
  /** « » = pas d'heure de fin. */
  fin: string;
}

export interface PollFormValues {
  question: string;
  format: PollFormatDto;
  /** Réponses d'une question à choix, champs vides compris (ils sont ignorés). */
  options: string[];
  dates: PollDateValue[];
  multiple: boolean;
  anonyme: boolean;
  resultatsApresReponse: boolean;
  /** « » = durée par défaut du groupe. */
  dureeJours: string;
  /** « » = tout le groupe. */
  projectId: string;
}

/** §5.3 : anonyme pour une question à choix, nominatif pour des dates ; résultats « après réponse » sauf anonyme (à la fin). */
export function defaultPollValues(format: PollFormatDto): PollFormValues {
  const anonyme = format === "CHOIX";
  return {
    question: "",
    format,
    options: Array.from({ length: INITIAL_FIELDS }, () => ""),
    dates: Array.from({ length: INITIAL_FIELDS }, () => ({ debut: "", fin: "" })),
    multiple: false,
    anonyme,
    resultatsApresReponse: !anonyme,
    dureeJours: "",
    projectId: "",
  };
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function texts(form: FormData, name: string): string[] {
  return form.getAll(name).filter((v): v is string => typeof v === "string");
}

export function readPollFormValues(form: FormData): PollFormValues {
  const format: PollFormatDto = text(form, "format") === "DATES" ? "DATES" : "CHOIX";
  const defaults = defaultPollValues(format);
  const anonymat = text(form, "anonymat");
  const anonyme = anonymat === "ANONYME" ? true : anonymat === "NOMINATIF" ? false : defaults.anonyme;
  const visibilite = text(form, "visibilite");
  const starts = texts(form, "dateDebut");
  const ends = texts(form, "dateFin");
  return {
    question: text(form, "question"),
    format,
    options: texts(form, "option"),
    dates: starts.map((debut, i) => ({ debut, fin: ends[i] ?? "" })),
    multiple: form.get("multiple") === "on",
    anonyme,
    resultatsApresReponse: visibilite === "APRES" ? true : visibilite === "FIN" ? false : !anonyme,
    dureeJours: text(form, "dureeJours").trim(),
    projectId: text(form, "projectId"),
  };
}

const MISSING_HOUR = (n: number) =>
  `L'heure de la date ${n} n'existe pas ce jour-là (passage à l'heure d'été : on passe de 2 h à 3 h). Choisissez une autre heure.`;

/** Message de la première règle violée, ou `null`. */
export function validatePollValues(values: PollFormValues): string | null {
  const question = values.question.trim();
  if (question.length === 0) return "La question est obligatoire.";
  if (hasUnsafeTextChars(question)) return "La question contient un caractère non autorisé.";
  if (hasLineBreak(question) || hasTab(question)) return "La question doit tenir sur une seule ligne.";
  if (question.length > POLL_QUESTION_MAX) return `La question est limitée à ${POLL_QUESTION_MAX} caractères.`;

  if (values.dureeJours !== "") {
    const days = /^[0-9]{1,3}$/.test(values.dureeJours) ? Number(values.dureeJours) : Number.NaN;
    if (!Number.isInteger(days) || days < 1 || days > POLL_MAX_DURATION_DAYS) return `La durée doit être un nombre entier de jours entre 1 et ${POLL_MAX_DURATION_DAYS}.`;
  }
  if (values.anonyme && values.resultatsApresReponse) return "Un sondage anonyme n'affiche ses résultats qu'à la fin.";

  if (values.format === "CHOIX") {
    const labels = values.options.map((o) => o.trim()).filter((o) => o !== "");
    if (labels.length < POLL_MIN_OPTIONS) return `Proposez au moins ${POLL_MIN_OPTIONS} réponses.`;
    if (labels.length > POLL_MAX_OPTIONS) return `Un sondage propose ${POLL_MAX_OPTIONS} réponses au plus.`;
    const seen = new Set<string>();
    for (const label of labels) {
      if (hasUnsafeTextChars(label) || hasLineBreak(label) || hasTab(label)) return "Une réponse contient un caractère non autorisé.";
      if (label.length > POLL_OPTION_MAX) return `Une réponse est limitée à ${POLL_OPTION_MAX} caractères.`;
      const key = label.normalize("NFC").toLowerCase();
      if (seen.has(key)) return `La réponse « ${label} » est proposée plusieurs fois.`;
      seen.add(key);
    }
    return null;
  }

  if (values.multiple) return "Un sondage de dates n'a pas de réponses multiples.";
  const rows = values.dates.map((d, index) => ({ ...d, number: index + 1 })).filter((d) => d.debut.trim() !== "" || d.fin.trim() !== "");
  if (rows.length < POLL_MIN_OPTIONS) return `Proposez au moins ${POLL_MIN_OPTIONS} dates.`;
  if (rows.length > POLL_MAX_OPTIONS) return `Un sondage propose ${POLL_MAX_OPTIONS} dates au plus.`;
  const seen = new Set<string>();
  for (const row of rows) {
    if (localInputProblem(row.debut) === "INEXISTANTE") return MISSING_HOUR(row.number);
    const start = fromLocalInput(row.debut);
    if (!start) return `La date ${row.number} n'est pas valide : choisissez une date et une heure.`;
    if (row.fin.trim() !== "") {
      if (localInputProblem(row.fin) === "INEXISTANTE") return MISSING_HOUR(row.number);
      const end = fromLocalInput(row.fin);
      if (!end) return `La fin de la date ${row.number} n'est pas valide : choisissez une date et une heure, ou laissez vide.`;
      if (new Date(end).getTime() <= new Date(start).getTime()) return `La fin de la date ${row.number} doit être après son début.`;
    }
    if (seen.has(start)) return "Deux dates proposées sont identiques.";
    seen.add(start);
  }
  return null;
}

export type Built<T> = { ok: true; body: T } | { ok: false; error: string };

export function toCreateBody(values: PollFormValues): Built<CreatePollBody> {
  const invalid = validatePollValues(values);
  if (invalid) return { ok: false, error: invalid };
  const common = {
    question: values.question.trim(),
    anonyme: values.anonyme,
    resultatsApresReponse: values.resultatsApresReponse,
    ...(values.dureeJours === "" ? {} : { dureeJours: Number(values.dureeJours) }),
    projectId: values.projectId === "" ? null : values.projectId,
  };
  if (values.format === "CHOIX") {
    return {
      ok: true,
      body: { ...common, format: "CHOIX", options: values.options.map((o) => o.trim()).filter((o) => o !== ""), multiple: values.multiple },
    };
  }
  const dates = values.dates
    .filter((d) => d.debut.trim() !== "" || d.fin.trim() !== "")
    .map((d) => ({ startsAt: fromLocalInput(d.debut) ?? "", endsAt: d.fin.trim() === "" ? null : fromLocalInput(d.fin) }));
  return { ok: true, body: { ...common, format: "DATES", dates, multiple: false } };
}

/** Valeurs renvoyées par une action en erreur : contrôle de forme avant de les rendre au formulaire. */
export function isPollFormValues(value: unknown): value is PollFormValues {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.question === "string" &&
    (v.format === "CHOIX" || v.format === "DATES") &&
    Array.isArray(v.options) &&
    v.options.every((o) => typeof o === "string") &&
    Array.isArray(v.dates) &&
    v.dates.every((d) => typeof d === "object" && d !== null && typeof (d as { debut?: unknown }).debut === "string" && typeof (d as { fin?: unknown }).fin === "string") &&
    typeof v.multiple === "boolean" &&
    typeof v.anonyme === "boolean" &&
    typeof v.resultatsApresReponse === "boolean" &&
    typeof v.dureeJours === "string" &&
    typeof v.projectId === "string"
  );
}
