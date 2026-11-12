import {
  POLL_MAX_DURATION_DAYS,
  POLL_MAX_OPTIONS,
  POLL_MIN_DURATION_MS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_LABEL_MAX,
  POLL_QUESTION_MAX,
} from "./pollLifecycle";
import { formatParisWhen } from "./parisTime";
import { hasLineBreak, hasNoVisibleChar, hasTab, hasUnsafeTextChars } from "./textSafety";
import { fail, ok, type PollAnswerValue, type PollFormat, type PollLine, type PollOption, type Result } from "./types";

/** Validation PURE des sondages (tranche 11). Le web et l'API refusent les mêmes entrées, avec des messages lisibles. */

export type PollInputError = "INVALID_INPUT";

/** Texte sur une seule ligne, sans NUL, surrogate isolé ni caractère de contrôle. */
function cleanSingleLine(raw: string, label: string, max: number): Result<string, PollInputError> {
  if (hasUnsafeTextChars(raw) || hasLineBreak(raw) || hasTab(raw)) return fail("INVALID_INPUT", `${label} contient un caractère non autorisé ou un saut de ligne.`);
  const value = raw.trim();
  if (value.length === 0 || hasNoVisibleChar(value)) return fail("INVALID_INPUT", `${label} est obligatoire.`);
  if (value.length > max) return fail("INVALID_INPUT", `${label} est limité à ${max} caractères.`);
  return ok(value);
}

export function cleanQuestion(raw: string): Result<string, PollInputError> {
  const r = cleanSingleLine(raw, "La question", POLL_QUESTION_MAX);
  if (!r.ok) return r;
  return ok(r.value);
}

/** Clé de comparaison des doublons : forme Unicode canonique, sans différence de casse ni d'espaces autour. */
function duplicateKey(label: string): string {
  return label.normalize("NFC").toLowerCase();
}

export function validateChoixOptions(labels: string[]): Result<string[], PollInputError> {
  if (labels.length < POLL_MIN_OPTIONS || labels.length > POLL_MAX_OPTIONS) {
    return fail("INVALID_INPUT", `Une question à choix propose de ${POLL_MIN_OPTIONS} à ${POLL_MAX_OPTIONS} réponses.`);
  }
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const raw of labels) {
    const r = cleanSingleLine(raw, "Chaque réponse", POLL_OPTION_LABEL_MAX);
    if (!r.ok) return r;
    // NFC avant comparaison : « Café » et « Café » sont la même réponse.
    const key = duplicateKey(r.value);
    if (seen.has(key)) return fail("INVALID_INPUT", `La réponse « ${r.value} » est proposée plusieurs fois.`);
    seen.add(key);
    cleaned.push(r.value.normalize("NFC"));
  }
  return ok(cleaned);
}

export interface DateOptionInput {
  startsAt: Date;
  endsAt?: Date | null;
}

/**
 * `pollEndsAt` : fin du sondage. Les dates proposées doivent la DÉPASSER (la première date vient strictement après la fin) :
 * sinon on voterait pour une date déjà passée et la passerelle « Créer l'événement » échouerait.
 */
export function validateDateOptions(options: DateOptionInput[], now: Date, pollEndsAt?: Date): Result<Array<{ startsAt: Date; endsAt: Date | null }>, PollInputError> {
  if (options.length < POLL_MIN_OPTIONS || options.length > POLL_MAX_OPTIONS) {
    return fail("INVALID_INPUT", `Un sondage de dates propose de ${POLL_MIN_OPTIONS} à ${POLL_MAX_OPTIONS} dates ou créneaux.`);
  }
  const seen = new Set<number>();
  const cleaned: Array<{ startsAt: Date; endsAt: Date | null }> = [];
  for (const o of options) {
    if (Number.isNaN(o.startsAt.getTime()) || (o.endsAt && Number.isNaN(o.endsAt.getTime()))) return fail("INVALID_INPUT", "Une date n'est pas valide.");
    if (o.startsAt.getTime() <= now.getTime()) return fail("INVALID_INPUT", "Chaque date proposée doit être dans le futur.");
    if (pollEndsAt && o.startsAt.getTime() <= pollEndsAt.getTime()) {
      return fail("INVALID_INPUT", `Chaque date proposée doit tomber après la fin du sondage (${formatParisWhen(pollEndsAt)}) : raccourcissez la durée du sondage ou proposez des dates plus tardives.`);
    }
    if (o.endsAt && o.endsAt.getTime() <= o.startsAt.getTime()) return fail("INVALID_INPUT", "La fin d'un créneau doit être après son début.");
    if (seen.has(o.startsAt.getTime())) return fail("INVALID_INPUT", "Deux dates proposées sont identiques.");
    seen.add(o.startsAt.getTime());
    cleaned.push({ startsAt: o.startsAt, endsAt: o.endsAt ?? null });
  }
  return ok(cleaned);
}

/** Échéance : durée en jours, échéance explicite, ou durée par défaut du groupe. */
export function resolvePollEnd(input: { now: Date; defaultDays: number; dureeJours?: number; endsAt?: Date }): Result<Date, PollInputError> {
  const { now } = input;
  if (input.dureeJours !== undefined && input.endsAt !== undefined) {
    return fail("INVALID_INPUT", "Indiquez soit une durée, soit une date de fin, pas les deux.");
  }
  if (input.endsAt !== undefined) {
    if (Number.isNaN(input.endsAt.getTime())) return fail("INVALID_INPUT", "La date de fin n'est pas valide.");
    const delta = input.endsAt.getTime() - now.getTime();
    if (delta < POLL_MIN_DURATION_MS) return fail("INVALID_INPUT", "La date de fin doit être dans le futur (au moins une minute).");
    if (delta > POLL_MAX_DURATION_DAYS * 86_400_000) return fail("INVALID_INPUT", `Un sondage dure ${POLL_MAX_DURATION_DAYS} jours au plus.`);
    return ok(input.endsAt);
  }
  const days = input.dureeJours ?? input.defaultDays;
  if (!Number.isInteger(days) || days < 1 || days > POLL_MAX_DURATION_DAYS) {
    return fail("INVALID_INPUT", `La durée doit être un nombre entier de jours entre 1 et ${POLL_MAX_DURATION_DAYS}.`);
  }
  return ok(new Date(now.getTime() + days * 86_400_000));
}

export type PollAnswerError = PollInputError | "MULTIPLE_NOT_ALLOWED" | "OPTION_NOT_FOUND";

export interface AnswerEntry {
  optionId: string;
  valeur?: PollAnswerValue;
}

/**
 * Transforme la réponse reçue en lignes à enregistrer.
 *  - question à choix : les options cochées (aucune valeur), au moins une, une seule si le choix n'est pas multiple ;
 *  - sondage de dates : une valeur Oui / Si besoin / Non pour CHAQUE date, ni plus ni moins.
 */
export function validateAnswer(input: { format: PollFormat; multiple: boolean; options: PollOption[]; reponses: AnswerEntry[] }): Result<PollLine[], PollAnswerError> {
  const known = new Set(input.options.map((o) => o.id));
  const seen = new Set<string>();
  for (const r of input.reponses) {
    if (!known.has(r.optionId)) return fail("OPTION_NOT_FOUND", "Cette réponse ne fait pas partie du sondage.");
    if (seen.has(r.optionId)) return fail("INVALID_INPUT", "Une même réponse est donnée plusieurs fois.");
    seen.add(r.optionId);
  }
  if (input.format === "CHOIX") {
    if (input.reponses.length === 0) return fail("INVALID_INPUT", "Choisissez au moins une réponse.");
    if (!input.multiple && input.reponses.length > 1) return fail("MULTIPLE_NOT_ALLOWED", "Ce sondage n'accepte qu'une seule réponse.");
    if (input.reponses.some((r) => r.valeur !== undefined && r.valeur !== "OUI")) return fail("INVALID_INPUT", "Une valeur Si besoin ou Non n'existe que pour un sondage de dates.");
    return ok(input.reponses.map((r) => ({ optionId: r.optionId, value: "OUI" as const })));
  }
  if (input.reponses.some((r) => r.valeur === undefined)) return fail("INVALID_INPUT", "Répondez Oui, Si besoin ou Non pour chaque date.");
  if (input.reponses.length !== input.options.length) return fail("INVALID_INPUT", "Répondez Oui, Si besoin ou Non pour chaque date.");
  return ok(input.reponses.map((r) => ({ optionId: r.optionId, value: r.valeur ?? "NON" })));
}
