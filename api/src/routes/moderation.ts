import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  applySanctionBodySchema,
  contestSanctionBodySchema,
  errorResponseSchema,
  examineContestationBodySchema,
  moderationJournalListResponseSchema,
  reportContentBodySchema,
  reportContentResponseSchema,
  revealIdentiteResponseSchema,
  sanctionDtoSchema,
  sanctionsListResponseSchema,
  signalementDtoSchema,
  signalementStatutSchema,
  signalementsListResponseSchema,
  treatSignalementBodySchema,
} from "../contract";
import type { AuthRepository } from "../domain/repositories";
import type { ModerationError, ModerationService } from "../domain/moderationService";
import type { ModerationJournalEntry, Sanction, Signalement } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithGroupId = z.object({ groupId: z.string() });
const paramsWithArgumentId = z.object({ argumentId: z.string() });
const paramsWithSignalementId = z.object({ signalementId: z.string() });
const paramsWithSanctionId = z.object({ sanctionId: z.string() });
const signalementsQuery = z.object({ statut: signalementStatutSchema.optional() });

function toSignalementResponse(s: Signalement) {
  return {
    id: s.id,
    contentType: s.contentType,
    contentId: s.contentId,
    groupId: s.groupId,
    reporterUserId: s.reporterUserId,
    motif: s.motif,
    commentaire: s.commentaire,
    createdAt: s.createdAt.toISOString(),
    statut: s.statut,
    traiteAt: s.traiteAt?.toISOString() ?? null,
    traiteByUserId: s.traiteByUserId,
    actionPrise: s.actionPrise,
    identiteReveleeAt: s.identiteReveleeAt?.toISOString() ?? null,
    identiteReveleeByUserId: s.identiteReveleeByUserId,
  };
}

function toSanctionResponse(s: Sanction) {
  return {
    id: s.id,
    groupId: s.groupId,
    userId: s.userId,
    niveau: s.niveau,
    motif: s.motif,
    dureeJours: s.dureeJours,
    sujetId: s.sujetId,
    expireAt: s.expireAt?.toISOString() ?? null,
    appliedByUserId: s.appliedByUserId,
    createdAt: s.createdAt.toISOString(),
    contestationCommentaire: s.contestationCommentaire,
    contestationStatut: s.contestationStatut,
    contestationAt: s.contestationAt?.toISOString() ?? null,
    contestationExamineByUserId: s.contestationExamineByUserId,
    contestationReponse: s.contestationReponse,
  };
}

function toJournalResponse(j: ModerationJournalEntry) {
  return {
    id: j.id,
    groupId: j.groupId,
    type: j.type,
    authorUserId: j.authorUserId,
    resumeJson: j.resumeJson,
    createdAt: j.createdAt.toISOString(),
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI ci-dessous (même approche que les autres
 * fichiers de routes, pour ne jamais recourir à un `as <code>`).
 */
function statusForError(error: ModerationError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND") return 404;
  if (error === "FORBIDDEN") return 403;
  if (error === "ALREADY_REPORTED" || error === "ALREADY_TREATED" || error === "ALREADY_CONTESTED" || error === "NOT_PENDING" || error === "LAST_ADMIN") {
    return 409;
  }
  return 400;
}

function to403or404(status: 400 | 403 | 404 | 409): 403 | 404 {
  return status === 404 ? 404 : 403;
}

function to403or404or409(status: 400 | 403 | 404 | 409): 403 | 404 | 409 {
  if (status === 404) return 404;
  if (status === 409) return 409;
  return 403;
}

export function registerModerationRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: { moderationService: ModerationService; authRepo: AuthRepository },
) {
  const { moderationService, authRepo } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/arguments/{argumentId}/report",
      tags: ["moderation"],
      summary: "Signale un Argument (R-130/R-1250, motif obligatoire, un signalement par membre et par contenu)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithArgumentId,
        body: { content: { "application/json": { schema: reportContentBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: reportContentResponseSchema } }, description: "Signalement enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Déjà signalé par ce membre." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await moderationService.reportContent({
        contentType: "ARGUMENT",
        contentId: argumentId,
        requestingUserId: userId,
        motif: body.motif,
        commentaire: body.commentaire ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json({ signalement: toSignalementResponse(result.value.signalement), autoMasked: result.value.autoMasked }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/moderation/signalements",
      tags: ["moderation"],
      summary: "Liste les signalements du groupe (centre de modération, réservé à un administrateur ou modérateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, query: signalementsQuery },
      responses: {
        200: { content: { "application/json": { schema: signalementsListResponseSchema } }, description: "Signalements." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou un modérateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const { statut } = c.req.valid("query");
      const result = await moderationService.listSignalementsForGroup({ groupId, requestingUserId: userId, statut, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(result.value.map(toSignalementResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/moderation/signalements/{signalementId}/treat",
      tags: ["moderation"],
      summary: "Traite un signalement : masquer, rétablir ou ignorer (réservé à un administrateur ou modérateur)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSignalementId,
        body: { content: { "application/json": { schema: treatSignalementBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: signalementDtoSchema } }, description: "Signalement traité." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou un modérateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Signalement introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Signalement déjà traité." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { signalementId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await moderationService.treatSignalement({
        signalementId,
        requestingUserId: userId,
        action: body.action,
        motif: body.motif ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSignalementResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/moderation/signalements/{signalementId}/reveal-identite",
      tags: ["moderation"],
      summary: "Révèle l'identité réelle de l'auteur dans le cadre du traitement de ce signalement (résolution Q-01, réservé à un administrateur, journalisé)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSignalementId },
      responses: {
        200: { content: { "application/json": { schema: revealIdentiteResponseSchema } }, description: "Identité révélée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Signalement ou contenu introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { signalementId } = c.req.valid("param");
      const result = await moderationService.revealIdentite({ signalementId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      const author = await authRepo.findUserById(result.value.authorUserId);
      return c.json(
        {
          signalement: toSignalementResponse(result.value.signalement),
          authorUserId: result.value.authorUserId,
          authorName: author?.name ?? author?.email ?? null,
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/moderation/sanctions",
      tags: ["moderation"],
      summary: "Applique une sanction graduée (R-131/§4.2) : Avertissement/Restriction (admin ou modérateur), Suspension/Exclusion (admin uniquement)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithGroupId,
        body: { content: { "application/json": { schema: applySanctionBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: sanctionDtoSchema } }, description: "Sanction appliquée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Forme de sanction invalide pour ce niveau." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Permission insuffisante pour ce niveau de sanction." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Membre introuvable dans ce groupe." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "LAST_ADMIN : le dernier administrateur actif ne peut pas être exclu." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await moderationService.applySanction({
        groupId,
        targetUserId: body.targetUserId,
        niveau: body.niveau,
        motif: body.motif,
        dureeJours: body.dureeJours ?? null,
        sujetId: body.sujetId ?? null,
        requestingUserId: userId,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSanctionResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/moderation/sanctions",
      tags: ["moderation"],
      summary: "Liste toutes les sanctions du groupe (centre de modération, réservé à un administrateur ou modérateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: sanctionsListResponseSchema } }, description: "Sanctions." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou un modérateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await moderationService.listSanctionsForGroup({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(result.value.map(toSanctionResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/moderation/sanctions/mine",
      tags: ["moderation"],
      summary: "Les sanctions du membre connecté dans ce groupe (pour les consulter et les contester)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: sanctionsListResponseSchema } }, description: "Sanctions du membre." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Vous n'êtes pas membre de ce groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await moderationService.listOwnSanctions({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(result.value.map(toSanctionResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/moderation/sanctions/{sanctionId}/contest",
      tags: ["moderation"],
      summary: "Conteste une sanction (R-1260, le membre sanctionné uniquement, une fois par sanction)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSanctionId,
        body: { content: { "application/json": { schema: contestSanctionBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: sanctionDtoSchema } }, description: "Contestation enregistrée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé au membre sanctionné." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sanction introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Déjà contestée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sanctionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await moderationService.contestSanction({
        sanctionId,
        requestingUserId: userId,
        commentaire: body.commentaire,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSanctionResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/moderation/sanctions/{sanctionId}/examine-contestation",
      tags: ["moderation"],
      summary: "Examine une contestation (R-1260 à R-1263, administrateur différent de celui qui a sanctionné sauf s'il n'y en a qu'un)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSanctionId,
        body: { content: { "application/json": { schema: examineContestationBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: sanctionDtoSchema } }, description: "Contestation examinée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Nouvelle durée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un autre administrateur du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sanction introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contestation déjà examinée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sanctionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await moderationService.examineContestation({
        sanctionId,
        requestingUserId: userId,
        decision: body.decision,
        reponse: body.reponse,
        nouvelleDureeJours: body.nouvelleDureeJours ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSanctionResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/moderation/journal",
      tags: ["moderation"],
      summary: "Journal de modération du groupe (réservé à un administrateur ou modérateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: moderationJournalListResponseSchema } }, description: "Journal." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou un modérateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await moderationService.getJournal({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(result.value.map(toJournalResponse), 200);
    },
  );
}
