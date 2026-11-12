/**
 * Etat « suppression de compte demandee » lu a chaque requete authentifiee (tranche 15, R-1335). Pendant les 30 jours, la session reste
 * valable mais ne permet QUE de consulter son etat et d'annuler (voir requireAuth). Lecture par cle primaire, memorisee quelques secondes
 * dans le processus (un seul processus API) ; la demande et l'annulation invalident l'entree, donc l'effet est immediat.
 */
export interface DeletionGuard {
  isPending(userId: string): Promise<boolean>;
  invalidate(userId: string): void;
}

export function createDeletionGuard(options: { lookup: (userId: string) => Promise<boolean>; ttlMs?: number; maxEntries?: number; now?: () => number }): DeletionGuard {
  const ttl = options.ttlMs ?? 5_000;
  const max = options.maxEntries ?? 5_000;
  const now = options.now ?? (() => Date.now());
  const cache = new Map<string, { pending: boolean; until: number }>();
  return {
    async isPending(userId) {
      const hit = cache.get(userId);
      if (hit && hit.until > now()) return hit.pending;
      const pending = await options.lookup(userId);
      if (cache.size >= max) cache.clear();
      cache.set(userId, { pending, until: now() + ttl });
      return pending;
    },
    invalidate(userId) {
      cache.delete(userId);
    },
  };
}
