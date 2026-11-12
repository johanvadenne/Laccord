import type { EventResponseKind } from "./types";

/**
 * Tranche 10 : places et liste d'attente, logique PURE (R-1055 à R-1057).
 *
 * Règles (documentées dans gan-harness/generator-state.md) :
 *  - seules les réponses « Je viens » (VIENT) occupent des places, en nombre de PERSONNES ; « Peut-être » n'en occupe pas ;
 *  - liste d'attente (EN_ATTENTE) « FIFO first-fit », ordonnée par (`respondedAt`, `userId`) : on parcourt la file dans
 *    l'ordre d'arrivée et on promeut chaque entrée qui TIENT dans les places libres ; une entrée trop grande pour la
 *    place libre est SAUTÉE (elle garde sa priorité pour la prochaine place) au lieu de bloquer toute la file : un grand
 *    groupe en tête ne peut pas affamer les petites demandes qui suivent ;
 *  - un membre déjà inscrit qui augmente son nombre de personnes sans place suffisante est REFUSÉ clairement (il garde ses
 *    places actuelles et n'est pas déplacé en liste d'attente : il serait sinon désinscrit le temps de la file) ;
 *  - une personne qui reste en attente conserve sa position (`respondedAt` inchangé).
 * L'atomicité (verrou consultatif par événement) est assurée par le dépôt : ces fonctions ne font que calculer.
 */

export interface SeatRow {
  userId: string;
  reponse: EventResponseKind;
  personnes: number;
  respondedAt: Date;
}

export interface SeatRules {
  placesMax: number | null;
  listeAttenteActive: boolean;
}

export type RequestedKind = "VIENT" | "PEUT_ETRE" | "NE_VIENT_PAS";

export function seatsTaken(rows: readonly SeatRow[]): number {
  return rows.filter((r) => r.reponse === "VIENT").reduce((sum, r) => sum + r.personnes, 0);
}

/** Places restantes (`null` = illimitées). Jamais négatif. */
export function seatsRemaining(placesMax: number | null, rows: readonly SeatRow[]): number | null {
  if (placesMax === null) return null;
  return Math.max(placesMax - seatsTaken(rows), 0);
}

export function compareQueue(a: SeatRow, b: SeatRow): number {
  const byTime = a.respondedAt.getTime() - b.respondedAt.getTime();
  if (byTime !== 0) return byTime;
  return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
}

/** La liste d'attente dans l'ordre d'arrivée. */
export function waitingQueue(rows: readonly SeatRow[]): SeatRow[] {
  return rows.filter((r) => r.reponse === "EN_ATTENTE").sort(compareQueue);
}

/** Rang (1 = prochain) d'une personne en attente, `null` si elle n'y est pas. */
export function queuePosition(rows: readonly SeatRow[], userId: string): number | null {
  const index = waitingQueue(rows).findIndex((r) => r.userId === userId);
  return index === -1 ? null : index + 1;
}

export interface PromotionResult {
  rows: SeatRow[];
  /** Personnes passées de EN_ATTENTE à VIENT, dans l'ordre de promotion. */
  promoted: string[];
}

/** Promeut depuis la liste d'attente, dans l'ordre d'arrivée, chaque entrée qui tient dans les places encore libres (first-fit). */
export function promoteFromQueue(placesMax: number | null, rows: readonly SeatRow[]): PromotionResult {
  const next = rows.map((r) => ({ ...r }));
  const promoted: string[] = [];
  let free = placesMax === null ? Number.POSITIVE_INFINITY : placesMax - seatsTaken(next);
  for (const waiting of waitingQueue(next)) {
    if (waiting.personnes > free) continue;
    waiting.reponse = "VIENT";
    free -= waiting.personnes;
    promoted.push(waiting.userId);
  }
  return { rows: next, promoted };
}

export type PlanResponseResult =
  | { ok: true; rows: SeatRow[]; self: SeatRow; promoted: string[] }
  | { ok: false; error: "FULL"; message: string };

/**
 * Applique la réponse de `userId` puis promeut. `promoted` exclut `userId` lui-même (il connaît son résultat) ;
 * `self.reponse` dit s'il est inscrit (VIENT) ou en attente (EN_ATTENTE).
 */
export function planResponse(
  rules: SeatRules,
  rows: readonly SeatRow[],
  userId: string,
  request: { reponse: RequestedKind; personnes: number },
  now: Date,
): PlanResponseResult {
  const previous = rows.find((r) => r.userId === userId) ?? null;
  const others = rows.filter((r) => r.userId !== userId);
  let self: SeatRow;

  if (request.reponse !== "VIENT") {
    self = { userId, reponse: request.reponse, personnes: request.reponse === "NE_VIENT_PAS" ? 1 : request.personnes, respondedAt: now };
  } else if (rules.placesMax === null) {
    self = { userId, reponse: "VIENT", personnes: request.personnes, respondedAt: now };
  } else if (request.personnes > rules.placesMax) {
    // Ne tiendra jamais : refusé tout de suite (sinon, en tête de la file, ce groupe bloquerait tout le monde).
    return { ok: false, error: "FULL", message: `Cet événement accepte au plus ${rules.placesMax} personne${rules.placesMax > 1 ? "s" : ""} en tout.` };
  } else {
    const used = seatsTaken(others);
    const fits = used + request.personnes <= rules.placesMax;
    if (previous?.reponse === "VIENT") {
      // Déjà inscrit : changer le nombre de personnes exige la place, sinon on garde l'inscription actuelle.
      if (!fits) {
        return { ok: false, error: "FULL", message: `Il ne reste pas assez de places pour ${request.personnes} personne${request.personnes > 1 ? "s" : ""}.` };
      }
      self = { userId, reponse: "VIENT", personnes: request.personnes, respondedAt: previous.respondedAt };
    } else if (!rules.listeAttenteActive) {
      if (!fits) {
        return {
          ok: false,
          error: "FULL",
          message: used >= rules.placesMax ? "Cet événement est complet." : `Il ne reste pas assez de places pour ${request.personnes} personne${request.personnes > 1 ? "s" : ""}.`,
        };
      }
      self = { userId, reponse: "VIENT", personnes: request.personnes, respondedAt: now };
    } else {
      // Avec liste d'attente : on entre dans la file (ou on y garde son rang), la promotion décide ensuite.
      const keepsRank = previous?.reponse === "EN_ATTENTE";
      self = { userId, reponse: "EN_ATTENTE", personnes: request.personnes, respondedAt: keepsRank ? previous.respondedAt : now };
    }
  }

  const promotion = promoteFromQueue(rules.placesMax, [...others, self]);
  const finalSelf = promotion.rows.find((r) => r.userId === userId) ?? self;
  return { ok: true, rows: promotion.rows, self: finalSelf, promoted: promotion.promoted.filter((id) => id !== userId) };
}
