/**
 * File d'attente EN MÉMOIRE par clé (DB-M2). Les écritures d'un même événement (réponses, retraits, modifications) sont
 * déjà sérialisées par un verrou consultatif en base ; sans cette file, chaque requête en attente du verrou garde une
 * connexion du pool Prisma ouverte (jusqu'à plusieurs secondes) et une rafale sature le pool pour TOUTES les routes
 * (l'accueil compris). Ici les requêtes font la queue sans connexion et n'en ouvrent une qu'à leur tour : au plus une
 * transaction par événement et par processus attend ou tient le verrou. Le verrou en base reste le garde-fou entre
 * plusieurs processus.
 */
export class SeatLockBusyError extends Error {
  constructor() {
    super("SEAT_LOCK_BUSY");
    this.name = "SeatLockBusyError";
  }
}

export interface KeyedQueue {
  run<T>(key: string, task: () => Promise<T>): Promise<T>;
  /** Nombre de clés avec des tâches en cours ou en attente (0 au repos : aucune fuite mémoire). */
  size(): number;
}

export function createKeyedQueue(options: { maxDepth: number }): KeyedQueue {
  const tails = new Map<string, Promise<unknown>>();
  const depths = new Map<string, number>();
  return {
    async run<T>(key: string, task: () => Promise<T>): Promise<T> {
      const depth = depths.get(key) ?? 0;
      // Trop de monde en file pour cet événement : on refuse tout de suite (503) plutôt que d'attendre sans fin.
      if (depth >= options.maxDepth) throw new SeatLockBusyError();
      depths.set(key, depth + 1);
      const previous = tails.get(key) ?? Promise.resolve();
      const mine = previous.catch(() => undefined).then(task);
      tails.set(key, mine);
      try {
        return await mine;
      } finally {
        const left = (depths.get(key) ?? 1) - 1;
        if (left <= 0) {
          depths.delete(key);
          if (tails.get(key) === mine) tails.delete(key);
        } else {
          depths.set(key, left);
        }
      }
    },
    size: () => tails.size,
  };
}
