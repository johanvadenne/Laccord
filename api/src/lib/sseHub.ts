/**
 * Registre en mémoire des connexions SSE actives, par utilisateur (tranche
 * 6, gan-harness/spec.md : "un canal par utilisateur"). Un seul process API
 * dans cette tranche (pas de scale-out) : ce registre vit dans ce process,
 * alimenté par `lib/pgListen.ts` (un événement PostgreSQL NOTIFY par
 * process, jamais par connexion SSE — voir ce module).
 *
 * Sécurité : ce module ne fait jamais de vérification d'accès lui-même — il
 * route uniquement vers les connexions déjà authentifiées (voir
 * routes/realtime.ts, qui n'enregistre une connexion qu'après `requireAuth`)
 * en utilisant `userId` comme clé. Le filtrage "cet événement concerne-t-il
 * bien cet utilisateur" est fait en amont, à l'émission (voir
 * notificationService.emit / argumentService), jamais ici.
 */
export type SseSender = (eventName: string, data: unknown) => void;

const connectionsByUser = new Map<string, Set<SseSender>>();

/** Enregistre une connexion pour `userId`, renvoie la fonction de nettoyage à appeler à la déconnexion. */
export function addSseConnection(userId: string, sender: SseSender): () => void {
  let set = connectionsByUser.get(userId);
  if (!set) {
    set = new Set();
    connectionsByUser.set(userId, set);
  }
  set.add(sender);
  return () => {
    const current = connectionsByUser.get(userId);
    if (!current) return;
    current.delete(sender);
    if (current.size === 0) connectionsByUser.delete(userId);
  };
}

export function dispatchToUser(userId: string, eventName: string, data: unknown): void {
  const set = connectionsByUser.get(userId);
  if (!set) return;
  for (const send of set) send(eventName, data);
}

/** Pour les tests/diagnostics uniquement — jamais utilisé par la logique de routage. */
export function countConnectionsForUser(userId: string): number {
  return connectionsByUser.get(userId)?.size ?? 0;
}

/**
 * Fermeture des flux d'une SESSION (tranche 14) : un flux ouvert ne survit pas à la déconnexion, à « déconnecter partout », à la révocation
 * d'un appareil ni à l'expiration. Chaque flux enregistre sa fermeture sous (personne, session).
 */
const closersBySession = new Map<string, Set<() => void>>();
const closersByUser = new Map<string, Set<() => void>>();

export function registerStreamCloser(userId: string, sessionId: string, close: () => void): () => void {
  const add = (map: Map<string, Set<() => void>>, key: string) => {
    let set = map.get(key);
    if (!set) map.set(key, (set = new Set()));
    set.add(close);
  };
  add(closersBySession, sessionId);
  add(closersByUser, userId);
  return () => {
    for (const [map, key] of [[closersBySession, sessionId], [closersByUser, userId]] as const) {
      const set = map.get(key);
      set?.delete(close);
      if (set && set.size === 0) map.delete(key);
    }
  };
}

function closeAll(set: Set<() => void> | undefined): void {
  for (const close of [...(set ?? [])]) {
    try {
      close();
    } catch {
      // Flux déjà fermé : rien à faire.
    }
  }
}

export function closeSessionStreams(sessionId: string): void {
  closeAll(closersBySession.get(sessionId));
}

export function closeUserStreams(userId: string): void {
  closeAll(closersByUser.get(userId));
}
