import { isActiveMember } from "./permissions";
import type { GroupRepository, PinRepository } from "./repositories";
import { fail, ok, type Result } from "./types";

export type PinDirection = "UP" | "DOWN";

/**
 * Tranche 8 (R-220, R-224, R-225) : groupes épinglés d'un utilisateur. Les
 * écritures sont atomiques côté dépôt (voir `PinRepository`), ce service ne
 * porte que les règles : seul un membre actif épingle ; les épingles
 * orphelines (groupe quitté, exclusion…) sont purgées avant chaque action
 * pour ne jamais fausser l'ordre visible.
 */
export interface PinService {
  pinGroup(input: { groupId: string; userId: string; now: Date }): Promise<Result<{ groupId: string }, "FORBIDDEN">>;
  unpinGroup(input: { groupId: string; userId: string; now: Date }): Promise<Result<{ groupId: string }, "FORBIDDEN">>;
  /** `moved: false` quand le groupe est déjà à la borne demandée (haut pour Monter, bas pour Descendre) : sans effet, sans erreur. */
  moveGroup(input: {
    groupId: string;
    userId: string;
    direction: PinDirection;
    now: Date;
  }): Promise<Result<{ moved: boolean }, "NOT_PINNED">>;
}

export function createPinService(deps: { groupRepo: GroupRepository; pinRepo: PinRepository }): PinService {
  const { groupRepo, pinRepo } = deps;

  /** Purge (en SQL, sous le verrou des épingles) celles des groupes où l'utilisateur n'est plus membre (Actif ou Suspendu). */
  async function pruneOrphans(userId: string): Promise<void> {
    await pinRepo.pruneOrphans(userId);
  }

  return {
    async pinGroup({ groupId, userId, now }) {
      const membership = await groupRepo.findMembership(userId, groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut l'épingler.");
      }
      await pruneOrphans(userId);
      const pin = await pinRepo.pinToTop(userId, groupId, now);
      if (!pin) return fail("FORBIDDEN", "Seul un membre actif du groupe peut l'épingler.");
      return ok({ groupId });
    },

    async unpinGroup({ groupId, userId }) {
      await pinRepo.unpin(userId, groupId);
      await pruneOrphans(userId);
      return ok({ groupId });
    },

    async moveGroup({ groupId, userId, direction }) {
      await pruneOrphans(userId);
      const outcome = await pinRepo.move(userId, groupId, direction);
      if (outcome === "NOT_PINNED") {
        return fail("NOT_PINNED", "Ce groupe n'est pas épinglé : épinglez-le d'abord pour le déplacer.");
      }
      return ok({ moved: outcome === "MOVED" });
    },
  };
}
