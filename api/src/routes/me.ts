import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { errorResponseSchema, meResponseSchema } from "../contract";
import { DELETION_DELAY_MS } from "../domain/accountDeletionService";
import type { PreferencesService } from "../domain/preferencesService";
import type { AuthRepository, GroupRepository } from "../domain/repositories";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

export function registerMeRoute(
  app: OpenAPIHono<AppEnv>,
  deps: { authRepo: AuthRepository; groupRepo: GroupRepository; preferencesService?: PreferencesService },
) {
  const { authRepo, groupRepo, preferencesService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/me",
      tags: ["me"],
      summary: "Utilisateur courant et ses adhésions",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: meResponseSchema } }, description: "Profil courant." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const user = await authRepo.findUserById(userId);
      if (!user) {
        return c.json({ error: "NOT_FOUND", message: "Utilisateur introuvable." }, 401);
      }
      const memberships = await groupRepo.listMembershipsForUser(userId);
      const summaries = await Promise.all(
        memberships.map(async (m) => {
          const group = await groupRepo.findGroupById(m.groupId);
          return {
            membershipId: m.id,
            groupId: m.groupId,
            groupName: group?.name ?? "",
            role: m.role,
            status: m.status,
          };
        }),
      );
      const preferences = preferencesService ? await preferencesService.get(userId) : undefined;
      const suppression = user.deletionRequestedAt ? { requestedAt: user.deletionRequestedAt.toISOString(), scheduledFor: new Date(user.deletionRequestedAt.getTime() + DELETION_DELAY_MS).toISOString() } : null;
      return c.json({ id: user.id, email: user.email, name: user.name, memberships: summaries, preferences, suppression }, 200);
    },
  );
}
