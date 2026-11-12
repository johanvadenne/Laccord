import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  errorResponseSchema,
  groupNamesResponseSchema,
  setGroupNameBodySchema,
  setGroupNameResponseSchema,
  setNomPrenomExigesBodySchema,
  groupResponseSchema,
  updateProfileBodySchema,
  updateProfileResponseSchema,
} from "../contract";
import type { GroupService } from "../domain/groupService";
import type { GroupNameError, ProfileNameError, ProfileService } from "../domain/profileService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithGroupId = z.object({ groupId: z.string() });

/** Statuts typés, jamais un `as <code>` : 400 nom invalide, 404 compte introuvable. */
function profileStatus(error: ProfileNameError): 400 | 404 | 409 {
  return error === "NOT_FOUND" ? 404 : error === "NAME_TAKEN" ? 409 : 400;
}
function groupNameStatus(error: GroupNameError): 400 | 403 | 409 {
  return error === "INVALID_NAME" ? 400 : error === "FULL_NAME_REQUIRED" || error === "NAME_TAKEN" ? 409 : 403;
}

export function registerProfileRoutes(app: OpenAPIHono<AppEnv>, deps: { profileService: ProfileService; groupService: GroupService }) {
  const { profileService, groupService } = deps;

  app.openapi(
    createRoute({
      method: "patch",
      path: "/me/profile",
      tags: ["me"],
      summary: "Modifie le nom principal du compte (R-1300)",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: updateProfileBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: updateProfileResponseSchema } }, description: "Nom enregistré." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Nom invalide (longueur, caractères, libellé réservé)." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "NAME_TAKEN : un autre membre d'un de vos groupes porte déjà ce nom (ou un nom qui s'y confond)." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { name } = c.req.valid("json");
      const result = await profileService.updateName({ userId, name });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, profileStatus(result.error));
      return c.json({ name: result.value.name }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/me/group-names",
      tags: ["me"],
      summary: "Mon nom dans chacun de mes groupes actifs (R-1301)",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: groupNamesResponseSchema } }, description: "Noms par groupe." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      return c.json({ groupes: await profileService.listGroupNames({ userId, now: new Date() }) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/groups/{groupId}/me/display-name",
      tags: ["me"],
      summary: "Choisit (ou efface avec null) mon nom dans ce groupe ; interdit si le groupe exige nom et prénom (R-1302)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: setGroupNameBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: setGroupNameResponseSchema } }, description: "Nom enregistré." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Nom invalide." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "FULL_NAME_REQUIRED (le groupe exige nom et prénom) ou NAME_TAKEN (un autre membre porte déjà ce nom)." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const { name } = c.req.valid("json");
      const result = await profileService.setGroupName({ userId, groupId, name, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, groupNameStatus(result.error));
      return c.json({ displayName: result.value.displayName }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/noms-exiges",
      tags: ["groups"],
      summary: "Exige (ou non) un nom et un prénom dans le groupe (R-1242, réservé à un administrateur, inscrit au journal)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: setNomPrenomExigesBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: groupResponseSchema } }, description: "Réglage enregistré (les noms par groupe sont effacés si le nom et le prénom deviennent exigés)." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const { value } = c.req.valid("json");
      const result = await groupService.updateNomPrenomExiges({ groupId, requestingUserId: userId, value, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      const g = result.value;
      return c.json(
        { id: g.id, name: g.name, type: g.type, role: "ADMINISTRATEUR" as const, status: "ACTIF" as const, anonymatMode: g.anonymatMode, seuilMasquageAuto: g.seuilMasquageAuto, nomPrenomExiges: g.nomPrenomExiges },
        200,
      );
    },
  );
}
