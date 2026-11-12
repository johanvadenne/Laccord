import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { errorResponseSchema, exportStatusResponseSchema } from "../contract";
import type { DataExportService, ExportStatusView, RequestExportError } from "../domain/dataExportService";
import { ACCESS_TOKEN_HEADER } from "../middleware/publicRateLimit";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const exportIdParams = z.object({ exportId: z.string() });
const downloadQuery = z.object({ fichier: z.enum(["donnees", "lisez-moi"]).default("donnees") });
const neutralBodySchema = z.object({ error: z.literal("LINK_UNAVAILABLE"), message: z.string() });

function requestStatus(error: RequestExportError): 404 | 409 | 429 {
  return error === "NOT_FOUND" ? 404 : error === "ACTIVE" ? 409 : 429;
}

function toResponse(v: ExportStatusView) {
  return { state: v.state, id: v.id, requestedAt: v.requestedAt ? v.requestedAt.toISOString() : null, expiresAt: v.expiresAt ? v.expiresAt.toISOString() : null, downloadsLeft: v.downloadsLeft };
}

export const EXPORT_UNAVAILABLE_MESSAGE = "Ce lien n'est pas ou plus disponible. Vous pouvez demander une nouvelle copie depuis Paramètres, Mes données.";

/**
 * À enregistrer APRÈS les routes d'accès extérieur : le limiteur et les en-têtes de `/public/*` (IP, jeton, échecs neutres) s'y appliquent.
 */
export function registerDataExportRoutes(app: OpenAPIHono<AppEnv>, deps: { dataExportService: DataExportService }) {
  const { dataExportService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/me/export",
      tags: ["me"],
      summary: "État de ma dernière demande d'export de données",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: exportStatusResponseSchema } }, description: "État de la demande." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => c.json(toResponse(await dataExportService.status({ userId: getAuthedUserId(c), now: new Date() })), 200),
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/export",
      tags: ["me"],
      summary: "Demande une copie de mes données (préparée en arrière-plan, lien par e-mail valable 7 jours)",
      middleware: [requireAuth] as const,
      responses: {
        202: { content: { "application/json": { schema: exportStatusResponseSchema } }, description: "Demande enregistrée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "ACTIVE : une demande est déjà en cours." },
        429: { content: { "application/json": { schema: errorResponseSchema } }, description: "DAILY_LIMIT : 3 demandes par jour au plus." },
      },
    }),
    async (c) => {
      const result = await dataExportService.request({ userId: getAuthedUserId(c), now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, requestStatus(result.error));
      return c.json(toResponse(result.value), 202);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/export/{exportId}/revoquer",
      tags: ["me"],
      summary: "Révoque ma demande d'export en cours : le lien ne fonctionne plus et le fichier est effacé",
      middleware: [requireAuth] as const,
      request: { params: exportIdParams },
      responses: {
        200: { content: { "application/json": { schema: exportStatusResponseSchema } }, description: "Demande révoquée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Aucune demande active (ou d'une autre personne)." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const result = await dataExportService.revoke({ userId, exportId: c.req.valid("param").exportId });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 404);
      return c.json(toResponse(await dataExportService.status({ userId, now: new Date() })), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/public/exports/telechargement",
      tags: ["public"],
      summary: "Télécharge ma copie de données avec le jeton reçu par e-mail (en-tête X-Access-Token) ; réponse neutre si le lien est indisponible",
      request: { query: downloadQuery },
      responses: {
        200: { content: { "application/octet-stream": { schema: z.string() } }, description: "Fichier JSON ou lisez-moi (pièce jointe, jamais mis en cache)." },
        404: { content: { "application/json": { schema: neutralBodySchema } }, description: "Lien inconnu, expiré, révoqué ou épuisé (même réponse)." },
      },
    }),
    async (c) => {
      const token = c.req.header(ACCESS_TOKEN_HEADER) ?? "";
      const { fichier } = c.req.valid("query");
      const file = await dataExportService.download({ token, file: fichier, now: new Date() });
      if (!file) return c.json({ error: "LINK_UNAVAILABLE" as const, message: EXPORT_UNAVAILABLE_MESSAGE }, 404);
      return c.body(file.body, 200, {
        "Content-Type": file.contentType,
        // Nom de fichier fixe (date) : ni guillemet, ni séparateur, aucune donnée de la personne.
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
    },
  );
}
