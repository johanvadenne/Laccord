/**
 * Valeurs par défaut écrites à côté de « Plus d'options » (annonce, événement, sondage). Elles sont CALCULÉES depuis l'état réel du
 * formulaire (donc depuis les réglages du groupe, qui l'ont initialisé) : jamais inventées ni écrites en dur. Fonctions pures.
 */
import { LEVELS } from "./announcements";
import type { AnnouncementLevelDto } from "@laccord/api/contract";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 23 novembre » depuis une valeur `datetime-local` (« 2026-11-23T10:00 ») ; `null` si elle est illisible. */
export function dayMonthOfLocal(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/.exec(value.trim());
  if (!match) return null;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month}` : null;
}

export function announcementDefaultsText(state: {
  niveau: AnnouncementLevelDto;
  endMode: "date" | "none";
  endsAtLocal: string;
  readRequired: boolean;
  publish: "now" | "later";
}): string {
  const parts: string[] = [LEVELS[state.niveau].label];
  if (state.publish === "later") parts.push("publication différée");
  if (state.endMode === "none") parts.push("sans date de fin");
  else {
    const day = dayMonthOfLocal(state.endsAtLocal);
    if (day) parts.push(`fin le ${day}`);
  }
  if (state.readRequired) parts.push("lecture à confirmer");
  return parts.join(", ");
}

export function eventDefaultsText(state: { projectName: string | null; inscriptionActive: boolean; placesMax: string; listeAttenteActive: boolean }): string {
  const parts: string[] = [state.projectName ? `projet « ${state.projectName} »` : "tout le groupe invité"];
  if (!state.inscriptionActive) parts.push("sans inscription");
  else parts.push(state.placesMax.trim() === "" ? "places illimitées" : `${state.placesMax.trim()} places${state.listeAttenteActive ? ", liste d'attente" : ""}`);
  return parts.join(", ");
}

export function pollDefaultsText(state: { format: "CHOIX" | "DATES"; multiple: boolean; anonyme: boolean; dureeJours: string; defaultDays: number }): string {
  const days = state.dureeJours.trim() === "" ? state.defaultDays : Number(state.dureeJours);
  const parts: string[] = [state.format === "DATES" ? "dates" : "choix"];
  parts.push(state.anonyme ? "anonyme" : "nominatif");
  if (state.format === "CHOIX") parts.push(state.multiple ? "plusieurs réponses" : "une seule réponse");
  parts.push(Number.isFinite(days) && days > 0 ? `fin dans ${days} ${days > 1 ? "jours" : "jour"}` : "durée à préciser");
  return parts.join(", ");
}
