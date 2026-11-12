import type { GroupRepository } from "./repositories";
import type { RealtimePort } from "./realtimePort";

/**
 * Invalidation de l'accueil (tranche 8) : quand une action attendue apparaît ou disparaît
 * sans qu'aucune notification ne soit créée (ouverture d'un vote, réponse à une désignation,
 * clôture de projet...), les membres concernés reçoivent un événement SSE `home` qui leur
 * demande de relire `GET /accueil`. L'événement ne porte aucun contenu.
 *
 * Destinataires : toujours calculés ici depuis les adhésions réelles (membres ACTIFS du
 * groupe), jamais fournis tels quels par l'appelant : `onlyUserIds` ne fait que restreindre.
 * Un échec de diffusion n'annule jamais l'opération métier déjà effectuée.
 */
export interface HomeInvalidator {
  /** `MANAGERS` (tranche 10) : administrateurs et modérateurs actifs (ex. proposition d'événement à valider). */
  invalidate(input: { groupId: string; audience?: "MEMBERS" | "ADMINS" | "MANAGERS"; onlyUserIds?: string[] }): Promise<void>;
}

export function createHomeInvalidator(deps: {
  groupRepo: Pick<GroupRepository, "listMembershipsForGroup">;
  realtime: RealtimePort;
}): HomeInvalidator {
  return {
    async invalidate({ groupId, audience = "MEMBERS", onlyUserIds }) {
      try {
        const memberships = await deps.groupRepo.listMembershipsForGroup(groupId);
        const only = onlyUserIds ? new Set(onlyUserIds) : null;
        const targetUserIds = memberships
          .filter((m) => m.status === "ACTIF")
          .filter(
            (m) =>
              audience === "MEMBERS" ||
              m.role === "ADMINISTRATEUR" ||
              (audience === "MANAGERS" && m.role === "MODERATEUR"),
          )
          .filter((m) => !only || only.has(m.userId))
          .map((m) => m.userId);
        if (targetUserIds.length === 0) return;
        await deps.realtime.publish({ kind: "home", targetUserIds, payload: { groupId } });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("[home-invalidation] diffusion impossible, ignorée", err);
      }
    },
  };
}
