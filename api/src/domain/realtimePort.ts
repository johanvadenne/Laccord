/**
 * Port de diffusion temps réel (SSE), tranche 6 (gan-harness/spec.md).
 *
 * Architecture choisie dès `choix-techniques.md` v0.1 : chaque événement
 * déclenche un `NOTIFY` PostgreSQL (connexion dédiée `pg`, jamais via Prisma
 * ni pg-boss — voir lib/pgRealtime.ts), que l'API écoute (lib/pgListen.ts) et
 * retransmet en SSE. Ce port reste volontairement une simple interface de
 * domaine : la logique métier (notificationService, argumentService, ...)
 * ne dépend jamais directement de `pg` ni du mécanisme NOTIFY/LISTEN, ce qui
 * permet de la tester avec un faux port en mémoire (voir tests/support).
 *
 * Sécurité (gan-harness/spec.md, "Temps réel (SSE)") : `targetUserIds` est
 * TOUJOURS calculé par l'appelant (notificationService, argumentService...)
 * à partir d'une vérification d'accès réelle (destinataire d'une
 * notification déjà créée, ou membres actifs du groupe au moment de
 * l'émission) — jamais par le distributeur SSE lui-même, qui ne fait que
 * router vers les connexions déjà authentifiées (voir lib/sseHub.ts).
 */
export type RealtimeEvent =
  | {
      kind: "notification";
      targetUserIds: string[];
      payload: { groupId: string; sujetId: string | null; unreadCount: number };
    }
  | {
      kind: "contribution";
      targetUserIds: string[];
      payload: { groupId: string; sujetId: string };
    }
  | {
      /**
       * Invalidation de l'accueil : une action attendue est apparue ou a disparu
       * pour ces membres (aucune notification n'est créée dans ce cas). Ne porte
       * aucun contenu : le client relit `GET /accueil`.
       */
      kind: "home";
      targetUserIds: string[];
      payload: { groupId: string };
    };

export interface RealtimePort {
  publish(event: RealtimeEvent): Promise<void>;
}
