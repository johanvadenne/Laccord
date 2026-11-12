import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addNouvelleBodySchema,
  createCreneauBodySchema,
  createTacheBodySchema,
  creneauDtoSchema,
  creneauxListResponseSchema,
  designateResponsableBodySchema,
  errorResponseSchema,
  inscrireCreneauBodySchema,
  inscriptionDtoSchema,
  nouvellesListResponseSchema,
  respondAideBodySchema,
  respondResponsableBodySchema,
  responsableDtoSchema,
  setTacheLieuBodySchema,
  sujetResponseSchema,
  tacheAideDtoSchema,
  tacheDetailResponseSchema,
  tacheDtoSchema,
  tacheLieuDtoSchema,
  tachesListResponseSchema,
  updateTacheStatutBodySchema,
} from "../contract";
import type { RealisationError, RealisationService } from "../domain/realisationService";
import type { Responsable, Sujet, Tache, TacheAide, TacheBenevolesCreneau, TacheBenevolesInscription, TacheLieu, TacheNouvelle } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithTacheId = z.object({ tacheId: z.string() });
const paramsWithResponsableId = z.object({ responsableId: z.string() });
const paramsWithAideId = z.object({ aideId: z.string() });
const paramsWithCreneauId = z.object({ creneauId: z.string() });

function toResponsableResponse(r: Responsable) {
  return {
    id: r.id,
    sujetId: r.sujetId,
    userId: r.userId,
    statut: r.statut,
    proposedByUserId: r.proposedByUserId,
    createdAt: r.createdAt.toISOString(),
    respondedAt: r.respondedAt?.toISOString() ?? null,
  };
}

function toTacheResponse(t: Tache) {
  return {
    id: t.id,
    sujetId: t.sujetId,
    titre: t.titre,
    type: t.type,
    description: t.description,
    statut: t.statut,
    echeance: t.echeance?.toISOString() ?? null,
    chercheDeLAide: t.chercheDeLAide,
    createdByUserId: t.createdByUserId,
    createdAt: t.createdAt.toISOString(),
  };
}

function toLieuResponse(l: TacheLieu) {
  return { id: l.id, tacheId: l.tacheId, niveau: l.niveau, lieuTexte: l.lieuTexte, nomLieu: l.nomLieu, precisions: l.precisions };
}

function toCreneauResponse(c: TacheBenevolesCreneau & { placesRestantes: number; complet: boolean }) {
  return {
    id: c.id,
    tacheId: c.tacheId,
    debut: c.debut.toISOString(),
    fin: c.fin.toISOString(),
    placesDisponibles: c.placesDisponibles,
    placesRestantes: c.placesRestantes,
    complet: c.complet,
  };
}

function toInscriptionResponse(i: TacheBenevolesInscription) {
  return { id: i.id, creneauId: i.creneauId, userId: i.userId, quantite: i.quantite, createdAt: i.createdAt.toISOString() };
}

function toAideResponse(a: TacheAide) {
  return { id: a.id, tacheId: a.tacheId, userId: a.userId, statut: a.statut, createdAt: a.createdAt.toISOString(), respondedAt: a.respondedAt?.toISOString() ?? null };
}

function toNouvelleResponse(n: TacheNouvelle) {
  return { id: n.id, tacheId: n.tacheId, authorUserId: n.authorUserId, texte: n.texte, createdAt: n.createdAt.toISOString() };
}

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
 * dans les `responses` OpenAPI (même approche que routes/choix.ts, pour ne
 * jamais recourir à un `as <code>`).
 */
function statusForError(error: RealisationError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND") return 404;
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

function to400or403or404(status: 400 | 403 | 404 | 409): 400 | 403 | 404 {
  if (status === 400) return 400;
  if (status === 404) return 404;
  return 403;
}

export function registerRealisationRoutes(app: OpenAPIHono<AppEnv>, deps: { realisationService: RealisationService }) {
  const { realisationService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/responsables",
      tags: ["realisation"],
      summary: "Désigne un responsable (sujet Validé uniquement), administrateur uniquement (§12)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId, body: { content: { "application/json": { schema: designateResponsableBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: responsableDtoSchema } }, description: "Responsable désigné (Proposé)." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "La personne désignée doit être un membre actif." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet pas Validé, ou déjà désigné(e)." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.designateResponsable({ sujetId, requestingUserId: userId, userId: body.userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toResponsableResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/responsables",
      tags: ["realisation"],
      summary: "Liste les responsables désignés d'un sujet (tout statut)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: z.array(responsableDtoSchema) } }, description: "Responsables." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await realisationService.listResponsables({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toResponsableResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/responsables/{responsableId}/reponse",
      tags: ["realisation"],
      summary: "Accepte ou refuse sa désignation de responsable (seul le responsable désigné)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithResponsableId, body: { content: { "application/json": { schema: respondResponsableBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: responsableDtoSchema } }, description: "Réponse enregistrée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé au responsable désigné. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Désignation introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Cette désignation a déjà reçu une réponse." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { responsableId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.respondToResponsable({ responsableId, requestingUserId: userId, accept: body.accept, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toResponsableResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/taches",
      tags: ["realisation"],
      summary: "Crée une tâche (Simple/Lieu/Bénévoles), responsable(s) du sujet/admin/modérateur (R-100/101)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId, body: { content: { "application/json": { schema: createTacheBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: tacheDtoSchema } }, description: "Tâche créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Titre invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux responsables du sujet, administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le sujet n'est pas Validé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.createTache({
        sujetId,
        requestingUserId: userId,
        titre: body.titre,
        type: body.type,
        description: body.description ?? null,
        echeance: body.echeance ? new Date(body.echeance) : null,
        chercheDeLAide: body.chercheDeLAide,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toTacheResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/taches",
      tags: ["realisation"],
      summary: "Liste les tâches d'un sujet",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: tachesListResponseSchema } }, description: "Tâches." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await realisationService.listTaches({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toTacheResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/taches/{tacheId}",
      tags: ["realisation"],
      summary: "Vue agrégée d'une tâche (lieu, responsables, aides, nouvelles) pour sa page de détail",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId },
      responses: {
        200: { content: { "application/json": { schema: tacheDetailResponseSchema } }, description: "Détail de la tâche." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const result = await realisationService.getTacheDetail({ tacheId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(
        {
          tache: toTacheResponse(result.value.tache),
          lieu: result.value.lieu ? toLieuResponse(result.value.lieu) : null,
          responsables: result.value.responsables,
          aides: result.value.aides.map(toAideResponse),
          nouvelles: result.value.nouvelles.map(toNouvelleResponse),
          isResponsable: result.value.isResponsable,
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/taches/{tacheId}/statut",
      tags: ["realisation"],
      summary: "Change le statut d'une tâche, responsable(s) de la tâche/du sujet, administrateur ou modérateur",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId, body: { content: { "application/json": { schema: updateTacheStatutBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: tacheDtoSchema } }, description: "Statut mis à jour." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux responsables, administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.updateTacheStatut({ tacheId, requestingUserId: userId, statut: body.statut, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toTacheResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/taches/{tacheId}/lieu",
      tags: ["realisation"],
      summary: "Propose un lieu pour une tâche de type Lieu (une seule proposition par tâche)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId, body: { content: { "application/json": { schema: setTacheLieuBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: tacheLieuDtoSchema } }, description: "Lieu proposé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Lieu invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux responsables, administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Cette tâche n'est pas de type Lieu, ou un lieu existe déjà." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.setTacheLieu({
        tacheId,
        requestingUserId: userId,
        niveau: body.niveau,
        lieuTexte: body.lieuTexte,
        nomLieu: body.nomLieu ?? null,
        precisions: body.precisions ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toLieuResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/taches/{tacheId}/creneaux",
      tags: ["realisation"],
      summary: "Crée un créneau pour une tâche de type Bénévoles",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId, body: { content: { "application/json": { schema: createCreneauBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: creneauDtoSchema } }, description: "Créneau créé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Créneau invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux responsables, administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Cette tâche n'est pas de type Bénévoles." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.createCreneau({
        tacheId,
        requestingUserId: userId,
        debut: new Date(body.debut),
        fin: new Date(body.fin),
        placesDisponibles: body.placesDisponibles,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toCreneauResponse({ ...result.value, placesRestantes: result.value.placesDisponibles, complet: false }), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/taches/{tacheId}/creneaux",
      tags: ["realisation"],
      summary: "Liste les créneaux d'une tâche Bénévoles avec les places restantes ('Complet' une fois épuisées)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId },
      responses: {
        200: { content: { "application/json": { schema: creneauxListResponseSchema } }, description: "Créneaux." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const result = await realisationService.listCreneaux({ tacheId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toCreneauResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/creneaux/{creneauId}/inscriptions",
      tags: ["realisation"],
      summary: "S'inscrit à un créneau Bénévoles (refusé si complet)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithCreneauId, body: { content: { "application/json": { schema: inscrireCreneauBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: inscriptionDtoSchema } }, description: "Inscription enregistrée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Quantité invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Créneau introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Ce créneau est complet." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { creneauId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.inscrireCreneau({ creneauId, requestingUserId: userId, quantite: body.quantite, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toInscriptionResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/taches/{tacheId}/aide",
      tags: ["realisation"],
      summary: "« Je peux aider » sur une tâche (R-102)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId },
      responses: {
        201: { content: { "application/json": { schema: tacheAideDtoSchema } }, description: "Aide proposée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const result = await realisationService.proposerAide({ tacheId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toAideResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/aides/{aideId}/reponse",
      tags: ["realisation"],
      summary: "Accepte ou décline une aide proposée, réservé au(x) responsable(s) de la tâche (R-102)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAideId, body: { content: { "application/json": { schema: respondAideBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: tacheAideDtoSchema } }, description: "Réponse enregistrée (devient co-responsable si acceptée)." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé au(x) responsable(s) de la tâche. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Proposition d'aide introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Cette proposition d'aide a déjà reçu une réponse." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { aideId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.respondToAide({ aideId, requestingUserId: userId, accept: body.accept, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toAideResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/taches/{tacheId}/nouvelles",
      tags: ["realisation"],
      summary: "Liste le fil de mise à jour d'une tâche",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId },
      responses: {
        200: { content: { "application/json": { schema: nouvellesListResponseSchema } }, description: "Mises à jour." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const result = await realisationService.getTacheDetail({ tacheId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.nouvelles.map(toNouvelleResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/taches/{tacheId}/nouvelles",
      tags: ["realisation"],
      summary: "Publie une mise à jour (fil de nouvelles) sur une tâche",
      middleware: [requireAuth] as const,
      request: { params: paramsWithTacheId, body: { content: { "application/json": { schema: addNouvelleBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: nouvellesListResponseSchema.element } }, description: "Mise à jour publiée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Texte invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux responsables, administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Tâche introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { tacheId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await realisationService.addNouvelle({ tacheId, requestingUserId: userId, texte: body.texte, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to400or403or404(statusForError(result.error)));
      return c.json(toNouvelleResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/confirmer-termine",
      tags: ["realisation"],
      summary: "Confirme qu'un sujet est Terminé (toutes les tâches Fait, confirmation explicite), administrateur uniquement",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: sujetResponseSchema } }, description: "Sujet passé à Terminé." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'administrateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Aucune tâche, ou toutes les tâches ne sont pas Fait." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await realisationService.confirmerTermine({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toSujetResponse(result.value), 200);
    },
  );
}
