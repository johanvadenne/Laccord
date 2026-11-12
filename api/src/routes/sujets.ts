import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  avisSummaryResponseSchema,
  errorResponseSchema,
  giveAvisBodySchema,
  proposeSujetBodySchema,
  refuseSujetBodySchema,
  sujetResponseSchema,
  sujetsListResponseSchema,
  updateSujetAnonymatModeBodySchema,
  voteInteretBodySchema,
  voteInteretSummaryResponseSchema,
} from "../contract";
import type { ProjectRepository } from "../domain/repositories";
import type { SujetError, SujetService } from "../domain/sujetService";
import type { Sujet } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithProjectId = z.object({ projectId: z.string() });
const paramsWithSujetId = z.object({ sujetId: z.string() });

function toSujetResponse(sujet: Sujet) {
  return {
    id: sujet.id,
    projectId: sujet.projectId,
    groupId: sujet.groupId,
    title: sujet.title,
    description: sujet.description,
    authorUserId: sujet.authorUserId,
    status: sujet.status,
    voteInteretOuvertAt: sujet.voteInteretOuvertAt?.toISOString() ?? null,
    voteInteretDeadlineAt: sujet.voteInteretDeadlineAt?.toISOString() ?? null,
    debatOuvertAt: sujet.debatOuvertAt?.toISOString() ?? null,
    debatDeadlineAt: sujet.debatDeadlineAt?.toISOString() ?? null,
    refusMotif: sujet.refusMotif,
    relectureDeadline: sujet.relectureDeadline?.toISOString() ?? null,
    voteFinalOuvertAt: sujet.voteFinalOuvertAt?.toISOString() ?? null,
    voteFinalDeadline: sujet.voteFinalDeadline?.toISOString() ?? null,
    voteFinalProlongeAt: sujet.voteFinalProlongeAt?.toISOString() ?? null,
    anonymatMode: sujet.anonymatMode,
    projectClosedAt: sujet.projectClosedAt?.toISOString() ?? null,
    createdAt: sujet.createdAt.toISOString(),
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI des routes ci-dessous (même approche que
 * arguments.ts/questions.ts, pour ne jamais recourir à un `as <code>` qui
 * désactiverait la vérification du contrat).
 */
function statusForError(error: SujetError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "PROJECT_CLOSED") return 403;
  if (error === "WRONG_STATUS" || error === "NOT_OPEN" || error === "NOT_IN_DEBAT") return 409;
  return 400;
}

/** Restreint un statut complet (400|403|404|409) à un sous-ensemble 403|404. */
function to403or404(status: 400 | 403 | 404 | 409): 403 | 404 {
  return status === 404 ? 404 : 403;
}

/** Restreint un statut complet à un sous-ensemble 403|404|409. */
function to403or404or409(status: 400 | 403 | 404 | 409): 403 | 404 | 409 {
  if (status === 404) return 404;
  if (status === 409) return 409;
  return 403;
}

export function registerSujetRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: { sujetService: SujetService; projectRepo: ProjectRepository },
) {
  const { sujetService, projectRepo } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/projects/{projectId}/sujets",
      tags: ["sujets"],
      summary: "Propose un sujet dans un projet (membre : En attente de validation ; admin/modo : Proposé)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProjectId, body: { content: { "application/json": { schema: proposeSujetBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Sujet créé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Projet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { projectId } = c.req.valid("param");
      const body = c.req.valid("json");
      const project = await projectRepo.findProjectById(projectId);
      if (!project) return c.json({ error: "NOT_FOUND", message: "Projet introuvable." }, 404);

      const result = await sujetService.proposeSujet({
        groupId: project.groupId,
        projectId,
        requestingUserId: userId,
        title: body.title,
        description: body.description,
        now: new Date(),
      });
      if (!result.ok) {
        // Cette route ne déclare que 400/403/404 (proposeSujet ne renvoie jamais
        // WRONG_STATUS/NOT_OPEN/NOT_IN_DEBAT) : ternaire explicite plutôt que le
        // statusForError partagé, pour que le type reste restreint à ces trois
        // littéraux exacts.
        const status =
          result.error === "NOT_FOUND" ? 404 : result.error === "FORBIDDEN" || result.error === "PROJECT_CLOSED" ? 403 : 400;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(toSujetResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/projects/{projectId}/sujets",
      tags: ["sujets"],
      summary: "Liste les sujets visibles d'un projet (masque « En attente de validation » sauf auteur/admin/modo)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProjectId },
      responses: {
        200: { content: { "application/json": { schema: sujetsListResponseSchema } }, description: "Sujets visibles." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Projet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { projectId } = c.req.valid("param");
      const result = await sujetService.listSujetsForProject({ projectId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toSujetResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}",
      tags: ["sujets"],
      summary: "Lit un sujet (résout la transition paresseuse du vote d'intérêt si l'échéance est dépassée)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Sujet." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Accès refusé." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await sujetService.getSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toSujetResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/validate",
      tags: ["sujets"],
      summary: "Valide une proposition En attente de validation (Administrateur ou Modérateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Sujet validé (Proposé)." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le sujet n'est plus en attente de validation." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await sujetService.validateSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSujetResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/refuse",
      tags: ["sujets"],
      summary: "Refuse une proposition En attente de validation, motif obligatoire (R-142)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSujetId,
        body: { content: { "application/json": { schema: refuseSujetBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Sujet refusé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Motif manquant." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le sujet n'est plus en attente de validation." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const { motif } = c.req.valid("json");
      const result = await sujetService.refuseSujet({ sujetId, requestingUserId: userId, motif, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toSujetResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/open-vote-interet",
      tags: ["sujets"],
      summary: "Ouvre le vote d'intérêt depuis Proposé (Administrateur uniquement, durée 7 jours)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Vote d'intérêt ouvert." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le sujet n'est pas au statut Proposé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await sujetService.openVoteInteret({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSujetResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/open-debat",
      tags: ["sujets"],
      summary: "Ouvre le débat directement depuis Proposé (Administrateur uniquement, durée affichée 21 jours)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Débat ouvert." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le sujet n'est pas au statut Proposé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await sujetService.openDebatDirectly({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSujetResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/vote-interet",
      tags: ["sujets"],
      summary: "Vote Oui/Non au vote d'intérêt (R-612 : modifiable jusqu'à l'échéance)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSujetId,
        body: { content: { "application/json": { schema: voteInteretBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: z.object({ valeur: z.enum(["OUI", "NON"]) }) } }, description: "Vote enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le vote d'intérêt n'est plus ouvert." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const { valeur } = c.req.valid("json");
      const result = await sujetService.voteInteret({ sujetId, requestingUserId: userId, valeur, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json({ valeur: result.value.valeur }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/vote-interet",
      tags: ["sujets"],
      summary: "Résumé du vote d'intérêt : participation toujours visible, répartition cachée pendant le vote (R-611)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: voteInteretSummaryResponseSchema } }, description: "Résumé." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await sujetService.getVoteInteretSummary({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/avis",
      tags: ["sujets"],
      summary: "Donne son avis général Pour/Contre/Sans avis pendant le débat (R-630/631)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSujetId,
        body: { content: { "application/json": { schema: giveAvisBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: z.object({ valeur: z.enum(["POUR", "CONTRE", "SANS_AVIS"]) }) } }, description: "Avis enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "L'avis ne peut être donné que pendant le débat." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const { valeur } = c.req.valid("json");
      const result = await sujetService.giveAvis({ sujetId, requestingUserId: userId, valeur, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json({ valeur: result.value.valeur }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/avis",
      tags: ["sujets"],
      summary: "Résumé de l'avis général : répartition visible seulement après avoir donné le sien (R-632)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: avisSummaryResponseSchema } }, description: "Résumé." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await sujetService.getAvisSummary({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/anonymat-mode",
      tags: ["sujets"],
      summary: "Change le mode d'anonymat de ce sujet (R-696, réservé à un administrateur, modifiable jusqu'à l'ouverture du débat)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSujetId,
        body: { content: { "application/json": { schema: updateSujetAnonymatModeBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Mode d'anonymat mis à jour." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le débat est déjà ouvert : le mode est verrouillé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const { mode } = c.req.valid("json");
      const result = await sujetService.updateSujetAnonymatMode({ sujetId, requestingUserId: userId, mode, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSujetResponse(result.value), 200);
    },
  );
}

export { toSujetResponse };
