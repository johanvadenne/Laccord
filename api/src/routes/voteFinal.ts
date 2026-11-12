import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  castVoteFinalBodySchema,
  errorResponseSchema,
  maskVoteCommentBodySchema,
  voteFinalParticipationResponseSchema,
  voteFinalResultsResponseSchema,
} from "../contract";
import type { VoteFinalError, VoteFinalParticipation, VoteFinalResults, VoteFinalService } from "../domain/voteFinalService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithVoteId = z.object({ voteId: z.string() });

function toParticipationResponse(p: VoteFinalParticipation) {
  return { participantCount: p.participantCount, ownVote: p.ownVote, activeMemberCount: p.activeMemberCount, warnLowParticipation: p.warnLowParticipation };
}

function toResultsResponse(r: VoteFinalResults) {
  return {
    revealed: r.revealed,
    participantCount: r.participantCount,
    ownVote: r.ownVote,
    activeMemberCount: r.activeMemberCount,
    warnLowParticipation: r.warnLowParticipation,
    verdict: r.verdict,
    motif: r.motif,
    motifLabel: r.motifLabel,
    tally: r.tally,
    quorumRatio: r.quorumRatio,
    participationRatio: r.participationRatio,
    prolonge: r.prolonge,
    evolutionAvis: r.evolutionAvis,
    commentsByReponse: r.commentsByReponse,
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI (même approche que routes/choix.ts, pour ne
 * jamais recourir à un `as <code>`).
 */
function statusForError(error: VoteFinalError): 400 | 403 | 404 | 409 | 503 {
  if (error === "NOT_FOUND") return 404;
  // Conversion des anciens votes en attente, ou enveloppe illisible (scellement en attente) : réessayer, rien n'est perdu.
  if (error === "CONVERSION_PENDING" || error === "SEALING_PENDING") return 503;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "PROJECT_CLOSED") return 403;
  if (error === "INVALID_INPUT" || error === "MOTIF_REQUIRED") return 400;
  return 409;
}

/** Lectures (participation, résultats) : 404 ou 503 tels quels, tout autre refus est un 403. */
function to403or404or503(status: 400 | 403 | 404 | 409 | 503): 403 | 404 | 503 {
  if (status === 503) return 503;
  return status === 404 ? 404 : 403;
}

/** En-tête Retry-After des réponses 503 (secondes). */
const RETRY_AFTER_SECONDS = "60";

export function registerVoteFinalRoutes(app: OpenAPIHono<AppEnv>, deps: { voteFinalService: VoteFinalService }) {
  const { voteFinalService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/vote-final",
      tags: ["vote-final"],
      summary: "Vote Pour/Contre/Abstention avec commentaire facultatif, modifiable jusqu'à l'échéance (R-80/81)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId, body: { content: { "application/json": { schema: castVoteFinalBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: voteFinalParticipationResponseSchema } }, description: "Vote enregistré (résultats cachés tant que le vote est ouvert)." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Commentaire invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le vote final n'est pas (ou plus) ouvert." },
        503: { content: { "application/json": { schema: errorResponseSchema } }, description: "CONVERSION_PENDING (anciens votes en cours de conversion) ou SEALING_PENDING (dépouillement en attente : enveloppe illisible). Réessayer après Retry-After ; rien n'est perdu." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await voteFinalService.castVote({ sujetId, requestingUserId: userId, valeur: body.valeur, commentaire: body.commentaire, now: new Date() });
      if (!result.ok) {
        const status = statusForError(result.error);
        if (status === 503) c.header("Retry-After", RETRY_AFTER_SECONDS);
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(toParticipationResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/vote-final/participation",
      tags: ["vote-final"],
      summary: "Participation au vote final (toujours visible), avertissement si moins de 10 membres actifs (R-980 à R-982b)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: voteFinalParticipationResponseSchema } }, description: "Participation." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        503: { content: { "application/json": { schema: errorResponseSchema } }, description: "CONVERSION_PENDING (anciens votes en cours de conversion) ou SEALING_PENDING (dépouillement en attente : enveloppe illisible). Réessayer après Retry-After ; rien n'est perdu." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await voteFinalService.getParticipation({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        const status = to403or404or503(statusForError(result.error));
        if (status === 503) c.header("Retry-After", RETRY_AFTER_SECONDS);
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(toParticipationResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/vote-final/results",
      tags: ["vote-final"],
      summary: "Résultat du vote final : participation seule pendant le vote, résultat complet révélé à la clôture (R-80/81, R-910 à R-945)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: voteFinalResultsResponseSchema } }, description: "Résultats." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        503: { content: { "application/json": { schema: errorResponseSchema } }, description: "CONVERSION_PENDING (anciens votes en cours de conversion) ou SEALING_PENDING (dépouillement en attente : enveloppe illisible). Réessayer après Retry-After ; rien n'est perdu." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await voteFinalService.getResults({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        const status = to403or404or503(statusForError(result.error));
        if (status === 503) c.header("Retry-After", RETRY_AFTER_SECONDS);
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(toResultsResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/votes-finaux/{voteId}/masquer",
      tags: ["vote-final"],
      summary: "Masque directement un commentaire de vote injurieux, motif obligatoire, administrateur uniquement",
      middleware: [requireAuth] as const,
      request: { params: paramsWithVoteId, body: { content: { "application/json": { schema: maskVoteCommentBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: z.object({ id: z.string() }) } }, description: "Commentaire masqué." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Motif obligatoire." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Vote introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Ce commentaire est déjà masqué." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { voteId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await voteFinalService.maskComment({ voteId, requestingUserId: userId, motif: body.motif, now: new Date() });
      if (!result.ok) {
        // Le masquage ne dépend ni de la conversion ni du dépouillement : jamais de 503 ici.
        const status = statusForError(result.error);
        return c.json({ error: result.error, message: result.message }, status === 503 ? 409 : status);
      }
      return c.json(result.value, 200);
    },
  );
}
