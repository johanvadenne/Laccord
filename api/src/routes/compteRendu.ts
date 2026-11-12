import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addCompteRenduNoteBodySchema,
  compteRenduDtoSchema,
  compteRenduNoteDtoSchema,
  compteRenduSignalementDtoSchema,
  compteRenduViewResponseSchema,
  errorResponseSchema,
  reportSignalementBodySchema,
  respondSignalementBodySchema,
  retireLigneBodySchema,
} from "../contract";
import type { CompteRenduError, CompteRenduService } from "../domain/compteRenduService";
import type { CompteRendu, CompteRenduNote, CompteRenduSignalement } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithCompteRenduId = z.object({ compteRenduId: z.string() });
const paramsWithSignalementId = z.object({ signalementId: z.string() });

function toCompteRenduResponse(compteRendu: CompteRendu) {
  return {
    id: compteRendu.id,
    sujetId: compteRendu.sujetId,
    statut: compteRendu.statut,
    contenuOrigine: compteRendu.contenuOrigine,
    contenuActuel: compteRendu.contenuActuel,
    relectureDeadline: compteRendu.relectureDeadline?.toISOString() ?? null,
    approuveAt: compteRendu.approuveAt?.toISOString() ?? null,
    approuveByUserId: compteRendu.approuveByUserId,
    createdAt: compteRendu.createdAt.toISOString(),
  };
}

function toNoteResponse(note: CompteRenduNote) {
  return {
    id: note.id,
    compteRenduId: note.compteRenduId,
    type: note.type,
    text: note.text,
    authorUserId: note.authorUserId,
    createdAt: note.createdAt.toISOString(),
  };
}

function toSignalementResponse(signalement: CompteRenduSignalement) {
  return {
    id: signalement.id,
    compteRenduId: signalement.compteRenduId,
    sectionCle: signalement.sectionCle,
    authorUserId: signalement.authorUserId,
    motif: signalement.motif,
    commentaire: signalement.commentaire,
    reponseAdmin: signalement.reponseAdmin,
    reponseStatut: signalement.reponseStatut,
    repondByUserId: signalement.repondByUserId,
    createdAt: signalement.createdAt.toISOString(),
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI (même approche que routes/choix.ts, pour ne
 * jamais recourir à un `as <code>`).
 */
function statusForError(error: CompteRenduError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND" || error === "LIGNE_NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "PROJECT_CLOSED") return 403;
  if (error === "INVALID_INPUT") return 400;
  return 409;
}

function to403or404(status: 400 | 403 | 404 | 409): 403 | 404 {
  return status === 404 ? 404 : 403;
}

function to403or404or409(status: 400 | 403 | 404 | 409): 403 | 404 | 409 {
  if (status === 404) return 404;
  if (status === 409) return 409;
  return 403;
}

export function registerCompteRenduRoutes(app: OpenAPIHono<AppEnv>, deps: { compteRenduService: CompteRenduService }) {
  const { compteRenduService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/cloturer-debat",
      tags: ["compte-rendu"],
      summary: "Clôture le débat et génère le compte rendu (R-800/801, administrateur uniquement)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        201: { content: { "application/json": { schema: compteRenduDtoSchema } }, description: "Compte rendu généré, sujet passé en Relecture." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le débat n'est pas ouvert, ou un compte rendu existe déjà." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await compteRenduService.closeDebat({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toCompteRenduResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/compte-rendu",
      tags: ["compte-rendu"],
      summary: "Lit le compte rendu d'un sujet (version actuelle, notes, signalements)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: compteRenduViewResponseSchema } }, description: "Compte rendu." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Aucun compte rendu pour ce sujet." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await compteRenduService.getForSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(
        {
          compteRendu: toCompteRenduResponse(result.value.compteRendu),
          notes: result.value.notes.map(toNoteResponse),
          signalements: result.value.signalements.map(toSignalementResponse),
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/comptes-rendus/{compteRenduId}/notes",
      tags: ["compte-rendu"],
      summary: "Ajoute une note signée (introduction/conclusion/note), administrateur uniquement, pendant la relecture",
      middleware: [requireAuth] as const,
      request: { params: paramsWithCompteRenduId, body: { content: { "application/json": { schema: addCompteRenduNoteBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: compteRenduNoteDtoSchema } }, description: "Note ajoutée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Texte invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte rendu introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le compte rendu n'est plus en relecture." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { compteRenduId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await compteRenduService.addNote({ compteRenduId, requestingUserId: userId, type: body.type, text: body.text, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toNoteResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/comptes-rendus/{compteRenduId}/retraits",
      tags: ["compte-rendu"],
      summary: "Retire une ligne générée non protégée (R-830/831), administrateur uniquement, pendant la relecture",
      middleware: [requireAuth] as const,
      request: { params: paramsWithCompteRenduId, body: { content: { "application/json": { schema: retireLigneBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: compteRenduDtoSchema } }, description: "Ligne retirée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte rendu, section ou ligne introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Section protégée (R-830), ou compte rendu plus en relecture." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { compteRenduId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await compteRenduService.retireLigne({
        compteRenduId,
        requestingUserId: userId,
        sectionCle: body.sectionCle,
        ligneCle: body.ligneCle,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toCompteRenduResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/comptes-rendus/{compteRenduId}/signalements",
      tags: ["compte-rendu"],
      summary: "Signale un problème sur une section du compte rendu (R-840, tout membre actif), pendant la relecture",
      middleware: [requireAuth] as const,
      request: { params: paramsWithCompteRenduId, body: { content: { "application/json": { schema: reportSignalementBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: compteRenduSignalementDtoSchema } }, description: "Signalement enregistré." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Commentaire invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte rendu introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le compte rendu n'est plus en relecture." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { compteRenduId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await compteRenduService.reportSignalement({
        compteRenduId,
        requestingUserId: userId,
        sectionCle: body.sectionCle,
        motif: body.motif,
        commentaire: body.commentaire,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toSignalementResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/signalements/{signalementId}/reponse",
      tags: ["compte-rendu"],
      summary: "Répond à un signalement (corrigé/non corrigé + explication), administrateur uniquement (R-841/842)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSignalementId, body: { content: { "application/json": { schema: respondSignalementBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: compteRenduSignalementDtoSchema } }, description: "Réponse enregistrée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réponse invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Signalement introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Ce signalement a déjà reçu une réponse." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { signalementId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await compteRenduService.respondToSignalement({
        signalementId,
        requestingUserId: userId,
        reponseStatut: body.reponseStatut,
        reponseAdmin: body.reponseAdmin,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toSignalementResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/comptes-rendus/{compteRenduId}/approuver",
      tags: ["compte-rendu"],
      summary: "Approuve et publie le compte rendu, ouvre le vote final (R-843), administrateur uniquement",
      middleware: [requireAuth] as const,
      request: { params: paramsWithCompteRenduId },
      responses: {
        200: { content: { "application/json": { schema: compteRenduDtoSchema } }, description: "Compte rendu approuvé, sujet passé en Vote final." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte rendu introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le compte rendu n'est plus en relecture." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { compteRenduId } = c.req.valid("param");
      const result = await compteRenduService.approveAndPublish({ compteRenduId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toCompteRenduResponse(result.value), 200);
    },
  );
}
