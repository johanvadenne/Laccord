import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  createProjectBodySchema,
  errorResponseSchema,
  projectActionsResponseSchema,
  projectResponseSchema,
  projectsListResponseSchema,
} from "../contract";
import type { HomeService } from "../domain/homeService";
import type { ProjectClosureError, ProjectService } from "../domain/projectService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";
import type { Project } from "../domain/types";

const paramsWithGroupId = z.object({ groupId: z.string() });

function toProjectResponse(project: Project) {
  return {
    id: project.id,
    groupId: project.groupId,
    name: project.name,
    pourquoi: project.pourquoi,
    quoi: project.quoi,
    qui: project.qui,
    quand: project.quand,
    createdByUserId: project.createdByUserId,
    status: project.status,
    closedAt: project.closedAt?.toISOString() ?? null,
    closedByUserId: project.closedByUserId,
    createdAt: project.createdAt.toISOString(),
  };
}

function statusForClosureError(error: ProjectClosureError): 403 | 404 | 409 {
  if (error === "NOT_FOUND") return 404;
  if (error === "FORBIDDEN") return 403;
  return 409; // ALREADY_CLOSED | NOT_CLOSED
}

export function registerProjectRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: { projectService: ProjectService; homeService: HomeService },
) {
  const { projectService, homeService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/projects/{projectId}",
      tags: ["projects"],
      summary: "Lit un projet (accès ouvert à tout le groupe dans cette tranche)",
      middleware: [requireAuth] as const,
      request: { params: z.object({ projectId: z.string() }) },
      responses: {
        200: { content: { "application/json": { schema: projectResponseSchema } }, description: "Projet." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Projet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { projectId } = c.req.valid("param");
      const result = await projectService.getProject({ projectId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        const status = result.error === "NOT_FOUND" ? 404 : 403;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(toProjectResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/projects",
      tags: ["projects"],
      summary: "Crée un projet dans un groupe (R-30 : Administrateur ou Modérateur uniquement)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: createProjectBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: projectResponseSchema } }, description: "Projet créé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await projectService.createProject({ groupId, requestingUserId: userId, ...body, now: new Date() });
      if (!result.ok) {
        const status = result.error === "FORBIDDEN" ? 403 : 400;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(toProjectResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/projects",
      tags: ["projects"],
      summary: "Liste les projets d'un groupe, en cours et clos, avec le résumé de leurs sujets (accès ouvert à tout le groupe dans cette tranche)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: projectsListResponseSchema } }, description: "Projets du groupe." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const now = new Date();
      const [result, actions] = await Promise.all([
        projectService.listProjectOverviewsForGroup({ groupId, requestingUserId: userId, now }),
        homeService.getProjectActionSummaries({ groupId, userId, now }),
      ]);
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      // Un projet clos n'attend plus rien de personne (lecture seule) : jamais d'action à son sujet.
      const summaries = actions.ok ? actions.value : new Map();
      return c.json(
        result.value.map(({ project, resume }) => {
          const summary = project.status === "EN_COURS" ? summaries.get(project.id) : undefined;
          return {
            ...toProjectResponse(project),
            resume,
            actionsAttendues: summary?.actionsAttendues ?? 0,
            ligneAction: summary?.ligneAction ?? null,
          };
        }),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/projects/{projectId}/a-faire",
      tags: ["projects"],
      summary: "« À faire pour vous » : actions attendues de l'utilisateur dans ce projet, la plus urgente d'abord (vide si le projet est clos)",
      middleware: [requireAuth] as const,
      request: { params: z.object({ projectId: z.string() }) },
      responses: {
        200: { content: { "application/json": { schema: projectActionsResponseSchema } }, description: "Actions attendues." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Projet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { projectId } = c.req.valid("param");
      const result = await homeService.getProjectActions({ projectId, userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, result.error === "NOT_FOUND" ? 404 : 403);
      return c.json(
        result.value.map((action) => ({ ...action, echeance: action.echeance?.toISOString() ?? null })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/projects/{projectId}/close",
      tags: ["projects"],
      summary: "Clôt un projet : il devient consultable en lecture seule (R-320/R-321, administrateur ou modérateur)",
      middleware: [requireAuth] as const,
      request: { params: z.object({ projectId: z.string() }) },
      responses: {
        200: { content: { "application/json": { schema: projectResponseSchema } }, description: "Projet clos." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur actif." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Projet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le projet est déjà clos." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { projectId } = c.req.valid("param");
      const result = await projectService.closeProject({ projectId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForClosureError(result.error));
      return c.json(toProjectResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/projects/{projectId}/reopen",
      tags: ["projects"],
      summary: "Rouvre un projet clos (R-322, administrateur ou modérateur)",
      middleware: [requireAuth] as const,
      request: { params: z.object({ projectId: z.string() }) },
      responses: {
        200: { content: { "application/json": { schema: projectResponseSchema } }, description: "Projet rouvert." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur actif." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Projet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le projet n'est pas clos." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { projectId } = c.req.valid("param");
      const result = await projectService.reopenProject({ projectId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForClosureError(result.error));
      return c.json(toProjectResponse(result.value), 200);
    },
  );
}

export { toProjectResponse };
