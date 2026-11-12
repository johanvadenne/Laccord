/**
 * Pages qui ne doivent jamais être mises en cache (vote final SECRET, R-80 à R-84) : la page, son `__data.json` et les réponses de ses actions.
 * L'en-tête est posé UNE seule fois, dans le hook `handle`, sur la réponse finale. Un `event.setHeaders` appelé à la fois dans le `load` et dans une
 * action est refusé par SvelteKit (« header already set ») quand les deux tournent dans la même requête (soumission HTML sans JavaScript : l'action
 * puis le `load` rejoué) et répond alors 500.
 */
const NO_STORE_PATH = /^\/sujets\/[^/]+\/vote-final(\/__data\.json)?\/?$/;

export const NO_STORE_HEADERS = { "cache-control": "private, no-store", vary: "Cookie" } as const;

export function isNoStorePath(pathname: string): boolean {
  return NO_STORE_PATH.test(pathname);
}
