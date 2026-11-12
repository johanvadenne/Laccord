import { writable } from "svelte/store";

/**
 * Flux SSE côté client (tranche 6, gan-harness/spec.md). Un seul
 * `EventSource` par session de navigation (jamais un par composant/page) —
 * `+layout.svelte` l'ouvre une fois ; le compteur de la cloche et le
 * bandeau "nouvelle contribution" de la page sujet s'abonnent tous deux aux
 * mêmes stores ci-dessous.
 */
export const unreadCount = writable<number>(0);

/**
 * Valeur à annoncer dans la région `aria-live` de la cloche (revue #1,
 * accessibilite-rgaa.md §2.7) — distincte de `unreadCount` : le compteur
 * *visuel* doit rester réactif à chaque événement SSE individuel, mais une
 * rafale rapprochée d'événements qui correspondent à un seul regroupement
 * en base (ex. 3 réponses groupées en une notification `groupedCount: 3`)
 * ne doit produire qu'UNE seule interruption vocale, jamais une par
 * événement reçu. `scheduleAnnouncement` ci-dessous ne répercute donc vers
 * ce store qu'après un court silence suivant le dernier événement.
 */
export const announcedUnreadCount = writable<number>(0);

/** Quelques centaines de ms : assez pour coalescer une rafale rapprochée, assez court pour rester perçu comme "en direct". */
const ANNOUNCEMENT_DEBOUNCE_MS = 600;
let announceTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAnnouncement(value: number): void {
  if (announceTimer !== null) clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    announceTimer = null;
    announcedUnreadCount.set(value);
  }, ANNOUNCEMENT_DEBOUNCE_MS);
}

/**
 * Aligne immédiatement le compteur visuel ET l'annonce sur une valeur connue
 * du serveur (ex. après « Tout lire », ou quand une page vient de marquer les
 * nouveautés d'un groupe comme lues) : ce n'est pas une mise à jour en direct,
 * donc rien à coalescer.
 */
export function setUnreadCount(value: number): void {
  if (announceTimer !== null) clearTimeout(announceTimer);
  announceTimer = null;
  unreadCount.set(value);
  announcedUnreadCount.set(value);
}

export interface ContributionEvent {
  groupId: string;
  sujetId: string;
  /** Change à chaque événement pour que les abonnés puissent détecter un nouvel événement même sur le même sujet. */
  receivedAt: number;
}

export const lastContributionEvent = writable<ContributionEvent | null>(null);

/**
 * Signal « quelque chose a changé dans mes notifications » pour l'accueil. Distinct de
 * `unreadCount` : ce compteur ne bouge pas quand des réponses sont regroupées en une
 * seule notification, alors que la ligne d'information du bloc, elle, change. Chaque
 * événement SSE publie un NOUVEL objet, donc chaque abonné est notifié à chaque fois.
 */
export const lastHomeEvent = writable<{ receivedAt: number } | null>(null);

/** Identifiant plausible (jamais une chaîne vide, ni démesurée, ni un objet). */
function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

/**
 * Validation du payload SSE « notification » (tranche 14) : `unreadCount` doit être un entier fini, positif ou nul, raisonnable.
 * Un payload hors forme (champ manquant, texte, négatif, NaN) est IGNORÉ : il n'affiche jamais « undefined » ni « NaN » sur la cloche.
 */
export function parseNotificationPayload(raw: unknown): { unreadCount: number } | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof data !== "object" || data === null) return null;
  const count = (data as { unreadCount?: unknown }).unreadCount;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 1_000_000) return null;
  return { unreadCount: count };
}

/** Validation du payload SSE « contribution » : deux identifiants non vides. */
export function parseContributionPayload(raw: unknown): { groupId: string; sujetId: string } | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof data !== "object" || data === null) return null;
  const { groupId, sujetId } = data as { groupId?: unknown; sujetId?: unknown };
  return isId(groupId) && isId(sujetId) ? { groupId, sujetId } : null;
}

let source: EventSource | null = null;

/** Idempotent : un second appel (ex. navigation interne) ne recrée jamais une seconde connexion. */
export function ensureNotificationsStream(initialUnreadCount: number): void {
  unreadCount.set(initialUnreadCount);
  // Chargement de page, pas une mise à jour en direct : rien à coalescer, la
  // valeur initiale s'affiche/s'annonce immédiatement comme avant.
  if (announceTimer !== null) clearTimeout(announceTimer);
  announceTimer = null;
  announcedUnreadCount.set(initialUnreadCount);
  if (typeof window === "undefined" || source) return;

  source = new EventSource("/notifications/sse");

  source.addEventListener("notification", (event) => {
    // Payload inattendu : ignoré, jamais une erreur bloquante pour l'utilisateur (ni « undefined » sur la cloche).
    const data = parseNotificationPayload((event as MessageEvent).data);
    if (!data) return;
    // Affichage visuel : toujours immédiat, jamais débouncé.
    unreadCount.set(data.unreadCount);
    lastHomeEvent.set({ receivedAt: Date.now() });
    // Annonce aria-live : débouncée, voir la doc de `announcedUnreadCount` ci-dessus.
    scheduleAnnouncement(data.unreadCount);
  });

  // Une action attendue est apparue ou a disparu (vote ouvert, désignation, demande d'adhésion, clôture...) :
  // aucune notification n'est créée, donc ni compteur ni annonce de cloche — l'accueil relit simplement ses données.
  source.addEventListener("home", () => {
    lastHomeEvent.set({ receivedAt: Date.now() });
  });

  source.addEventListener("contribution", (event) => {
    const data = parseContributionPayload((event as MessageEvent).data);
    if (!data) return; // Payload inattendu : ignoré.
    lastContributionEvent.set({ groupId: data.groupId, sujetId: data.sujetId, receivedAt: Date.now() });
  });

  // `EventSource` se reconnecte déjà automatiquement sur erreur réseau — pas
  // de logique de reconnexion manuelle à ajouter ici.
}
