import type { RequestEvent } from "@sveltejs/kit";
import { api } from "$lib/server/api";

/**
 * Lecture unique PAR REQUÊTE. Les `load` serveur d'un layout et de sa page
 * s'exécutent en parallèle et lisaient chacun le même sujet (et le layout y
 * ajoutait le projet) : jusqu'à trois appels API pour une seule page. Le cache
 * est indexé sur l'objet `event` de la requête (WeakMap) : il disparaît avec
 * elle, ne survit jamais à une action et ne peut pas fuir d'un utilisateur à
 * l'autre. À n'utiliser que dans des `load` (jamais après une écriture).
 */
type EventKey = Pick<RequestEvent, "request" | "cookies">;
const caches = new WeakMap<object, Map<string, Promise<unknown>>>();

function once<T>(event: EventKey, key: string, read: () => Promise<T>): Promise<T> {
  let perEvent = caches.get(event);
  if (!perEvent) {
    perEvent = new Map();
    caches.set(event, perEvent);
  }
  const existing = perEvent.get(key);
  if (existing) return existing as Promise<T>;
  const promise = read();
  perEvent.set(key, promise);
  return promise;
}

export function getSujetOnce(event: RequestEvent, sujetId: string) {
  return once(event, `sujet:${sujetId}`, () => api.getSujet(event, sujetId));
}

export function getProjectOnce(event: RequestEvent, projectId: string) {
  return once(event, `project:${projectId}`, () => api.getProject(event, projectId));
}

/** Accueil (groupes + pastilles) : lu UNE fois par requête de page, partagé par la coquille (barre, colonne) et la page des groupes. */
export function getHomeOnce(event: RequestEvent) {
  return once(event, "home", () => api.getHome(event));
}

/** Liste « À faire maintenant » : lue une fois par requête. */
export function getTodoOnce(event: RequestEvent) {
  return once(event, "todo", () => api.getTodo(event));
}
