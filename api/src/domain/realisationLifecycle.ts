/**
 * Logique pure de la réalisation (spec.md §12, doc/taches-typees.md v0.1 :
 * types Simple, Lieu, Bénévoles uniquement).
 *
 * Sans Prisma ni horloge système, comme les autres modules `*Lifecycle.ts`.
 */
import type { TacheStatut } from "./types";

/**
 * Choix documenté : une inscription représente par défaut 1 personne
 * (`quantite = 1`), mais le champ `quantite` permet à quelqu'un d'inscrire
 * plusieurs personnes d'un coup (« j'apporte 2 personnes ») sans multiplier
 * les lignes d'inscription — une seule ligne par (créneau, utilisateur).
 */
export function totalInscrits(inscriptions: Array<{ quantite: number }>): number {
  return inscriptions.reduce((sum, i) => sum + i.quantite, 0);
}

export function remainingPlaces(placesDisponibles: number, inscriptions: Array<{ quantite: number }>): number {
  return Math.max(0, placesDisponibles - totalInscrits(inscriptions));
}

export function isCreneauComplet(placesDisponibles: number, inscriptions: Array<{ quantite: number }>): boolean {
  return totalInscrits(inscriptions) >= placesDisponibles;
}

/** Refuse toute inscription qui dépasserait les places disponibles (nouvelle inscription ou modification de quantité). */
export function canAcceptInscription(input: {
  placesDisponibles: number;
  existingInscriptions: Array<{ userId: string; quantite: number }>;
  userId: string;
  requestedQuantite: number;
}): boolean {
  const { placesDisponibles, existingInscriptions, userId, requestedQuantite } = input;
  const othersTotal = existingInscriptions.filter((i) => i.userId !== userId).reduce((sum, i) => sum + i.quantite, 0);
  return othersTotal + requestedQuantite <= placesDisponibles;
}

/** Sujet -> Terminé uniquement quand toutes les tâches sont Fait (et confirmation explicite de l'admin, gérée par le service). */
export function allTachesFait(taches: Array<{ statut: TacheStatut }>): boolean {
  return taches.every((t) => t.statut === "FAIT");
}
