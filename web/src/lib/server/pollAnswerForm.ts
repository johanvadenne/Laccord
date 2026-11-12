import { isValidId } from "./apiPath";
import { isAnswerValue } from "$lib/polls";

/**
 * Lecture du formulaire de RÉPONSE à un sondage (membres et personnes invitées) :
 *  - question à choix : champs `choix` (une ou plusieurs options) ;
 *  - sondage de dates : `valeur_<option>` = OUI / SI_BESOIN / NON, avec les champs `date` (dates attendues, dans l'ordre) pour dire
 *    PRÉCISÉMENT celles qui manquent.
 */
export type PollAnswerInput = Array<{ optionId: string; valeur?: "OUI" | "SI_BESOIN" | "NON" }>;

const VALUE_PREFIX = "valeur_";

export function parsePollAnswer(form: FormData): { ok: true; reponses: PollAnswerInput } | { ok: false; error: string } {
  const reponses: PollAnswerInput = [];
  for (const raw of form.getAll("choix")) {
    if (!isValidId(raw)) return { ok: false, error: "Réponse inconnue : rechargez la page." };
    reponses.push({ optionId: raw });
  }
  for (const [key, raw] of form.entries()) {
    if (!key.startsWith(VALUE_PREFIX)) continue;
    const optionId = key.slice(VALUE_PREFIX.length);
    if (!isValidId(optionId)) return { ok: false, error: "Date inconnue : rechargez la page." };
    if (!isAnswerValue(raw)) return { ok: false, error: "Répondez Oui, Si besoin ou Non pour chaque date." };
    reponses.push({ optionId, valeur: raw });
  }
  const expected = form.getAll("date").filter((d): d is string => typeof d === "string");
  if (expected.length > 0) {
    const answered = new Set(reponses.map((r) => r.optionId));
    const missing = expected.map((id, i) => ({ id, n: i + 1 })).filter((d) => !answered.has(d.id));
    if (missing.length > 0) {
      const names = missing.map((d) => `date ${d.n}`);
      const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`;
      return { ok: false, error: `Répondez Oui, Si besoin ou Non pour chaque date. Il manque votre réponse pour la ${list}.` };
    }
  }
  if (reponses.length === 0) return { ok: false, error: "Choisissez au moins une réponse." };
  return { ok: true, reponses };
}
