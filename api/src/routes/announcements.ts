import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  announcementConfirmReadResponseSchema,
  announcementDetailResponseSchema,
  announcementReadersResponseSchema,
  announcementSettingsResponseSchema,
  announcementViewResponseSchema,
  announcementsListResponseSchema,
  createAnnouncementBodySchema,
  errorResponseSchema,
  groupHighlightsResponseSchema,
  listAnnouncementsQuerySchema,
  safeString,
  updateAnnouncementBodySchema,
  updateAnnouncementSettingsBodySchema,
} from "../contract";
import type { AnnouncementDetail, AnnouncementError, AnnouncementService, AnnouncementSummary } from "../domain/announcementService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithGroupId = z.object({ groupId: safeString(1, 64) });
const paramsWithAnnouncementId = z.object({ announcementId: safeString(1, 64) });

/** Table exhaustive : ajouter un code d'erreur au domaine casse la compilation tant qu'il n'a pas de statut HTTP. */
const ERROR_STATUS = {
  FORBIDDEN: 403,
  PROJECT_CLOSED: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  URGENT_CONFIRMATION_REQUIRED: 400,
  ALREADY_RETIRED: 409,
  NOT_REQUIRED: 409,
  NOT_PUBLISHED: 409,
  TOO_MANY_ANNOUNCEMENTS: 429,
} as const satisfies Record<AnnouncementError, 400 | 403 | 404 | 409 | 429>;

/** Statut HTTP d'une erreur ; le type de retour suit l'union exacte d'erreurs de l'opération (aucun cast). */
function statusForError<E extends AnnouncementError>(error: E): (typeof ERROR_STATUS)[E] {
  return ERROR_STATUS[error];
}

function errorResponse(description: string) {
  return { content: { "application/json": { schema: errorResponseSchema } }, description };
}

export function toAnnouncementResponse(summary: AnnouncementSummary) {
  const a = summary.announcement;
  return {
    id: a.id,
    groupId: a.groupId,
    projectId: a.projectId,
    projectName: summary.projectName,
    createdByUserId: a.createdByUserId,
    auteurNom: summary.auteurNom,
    titre: a.titre,
    texte: a.texte,
    niveau: a.niveau,
    statut: summary.status,
    epingleeAt: a.epingleeAt?.toISOString() ?? null,
    publishAt: a.publishAt.toISOString(),
    endsAt: a.endsAt?.toISOString() ?? null,
    readConfirmationRequired: a.readConfirmationRequired,
    confirmeParMoi: summary.confirmedByMe,
    retireeAt: a.retireeAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export function registerAnnouncementRoutes(app: OpenAPIHono<AppEnv>, deps: { announcementService: AnnouncementService }) {
  const { announcementService } = deps;

  /** Relit l'annonce après une écriture pour renvoyer sa représentation complète (statut dérivé, noms). */
  async function respondWithAnnouncement(announcementId: string, userId: string, now: Date) {
    const detail = await announcementService.get({ announcementId, requestingUserId: userId, now });
    return detail;
  }

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/annonces",
      tags: ["annonces"],
      summary:
        "Publie (ou programme) une annonce — administrateur, ou modérateur sauf niveau Urgent (R-1020). Le niveau URGENT exige confirmeUrgent=true (R-1021)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: createAnnouncementBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: announcementDetailResponseSchema } }, description: "Annonce créée." },
        400: errorResponse("Entrée invalide, ou confirmation d'annonce urgente manquante (URGENT_CONFIRMATION_REQUIRED)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux administrateurs et modérateurs actifs (Urgent : administrateurs, sauf réglage du groupe) ; PROJECT_CLOSED si le projet de rattachement est clos."),
        404: errorResponse("Groupe ou projet introuvable dans ce groupe."),
        429: errorResponse("Trop d'annonces (TOO_MANY_ANNOUNCEMENTS) : 5 annonces Urgent par groupe sur 24 h, 20 annonces par auteur et par heure."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await announcementService.create({
        groupId,
        requestingUserId: userId,
        titre: body.titre,
        texte: body.texte,
        niveau: body.niveau,
        projectId: body.projectId ?? null,
        publishAt: body.publishAt ? new Date(body.publishAt) : undefined,
        endsAt: body.endsAt === undefined ? undefined : body.endsAt === null ? null : new Date(body.endsAt),
        readConfirmationRequired: body.readConfirmationRequired,
        confirmeUrgent: body.confirmeUrgent,
        now,
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const detail = await respondWithAnnouncement(result.value.id, userId, now);
      if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
      return c.json(toDetailResponse(detail.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/annonces",
      tags: ["annonces"],
      summary:
        "Liste les annonces du groupe : en cours (défaut), archives, programmées ou retirées (ces deux dernières : auteur et administrateurs). Filtres projet, niveau, recherche par mot-clé ; pagination bornée (50 maximum)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, query: listAnnouncementsQuerySchema },
      responses: {
        200: { content: { "application/json": { schema: announcementsListResponseSchema } }, description: "Annonces, de la plus récente à la plus ancienne." },
        400: errorResponse("Paramètres invalides."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Projet de filtre introuvable dans ce groupe."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const query = c.req.valid("query");
      const result = await announcementService.list({ groupId, requestingUserId: userId, ...query, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(
        {
          items: result.value.items.map(toAnnouncementResponse),
          total: result.value.total,
          limit: result.value.limit,
          offset: result.value.offset,
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/a-la-une",
      tags: ["annonces"],
      summary: "Bloc « À la une » : au plus 3 annonces en cours, urgente puis épinglée puis importante puis la plus récente (liste vide : le bloc disparaît)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: groupHighlightsResponseSchema } }, description: "Annonces à la une." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await announcementService.listForUne({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ annonces: result.value.map(toAnnouncementResponse) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/parametres-annonces",
      tags: ["annonces"],
      summary:
        "Paramètres des annonces du groupe (modérateurs et Urgent, confirmation de lecture par défaut, durée par défaut) ; le compteur d'annonces urgentes sur 30 jours (R-1022) n'est renvoyé qu'aux administrateurs",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: announcementSettingsResponseSchema } }, description: "Paramètres." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Groupe introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await announcementService.getSettings({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/groups/{groupId}/parametres-annonces",
      tags: ["annonces"],
      summary: "Modifie les paramètres des annonces du groupe (administrateur actif uniquement ; modification partielle)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: updateAnnouncementSettingsBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: announcementSettingsResponseSchema } }, description: "Paramètres mis à jour." },
        400: errorResponse("Valeur invalide."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé à un administrateur actif."),
        404: errorResponse("Groupe introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await announcementService.updateSettings({
        groupId,
        requestingUserId: userId,
        patch: {
          ...(body.moderateursPeuventPublierUrgent !== undefined ? { moderateursPeuventPublierUrgent: body.moderateursPeuventPublierUrgent } : {}),
          ...(body.confirmationLectureParDefaut?.INFORMATION !== undefined ? { annonceLectureInformation: body.confirmationLectureParDefaut.INFORMATION } : {}),
          ...(body.confirmationLectureParDefaut?.IMPORTANT !== undefined ? { annonceLectureImportant: body.confirmationLectureParDefaut.IMPORTANT } : {}),
          ...(body.confirmationLectureParDefaut?.URGENT !== undefined ? { annonceLectureUrgent: body.confirmationLectureParDefaut.URGENT } : {}),
          ...(body.dureeParDefautJours !== undefined ? { annonceDureeJours: body.dureeParDefautJours } : {}),
        },
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/annonces/{announcementId}",
      tags: ["annonces"],
      summary:
        "Lit une annonce (sans effet de bord : la vue est enregistrée par POST /annonces/{id}/vue). Programmée ou retirée : visible de son auteur et des administrateurs seulement (404 pour les autres)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAnnouncementId },
      responses: {
        200: { content: { "application/json": { schema: announcementDetailResponseSchema } }, description: "Annonce." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Annonce introuvable (ou non visible)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { announcementId } = c.req.valid("param");
      const result = await announcementService.get({ announcementId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toDetailResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/annonces/{announcementId}",
      tags: ["annonces"],
      summary: "Modifie une annonce (tout administrateur, ou son auteur administrateur/modérateur) ; la date de publication n'est modifiable que tant qu'elle est programmée",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAnnouncementId, body: { content: { "application/json": { schema: updateAnnouncementBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: announcementDetailResponseSchema } }, description: "Annonce modifiée." },
        400: errorResponse("Entrée invalide, ou confirmation d'annonce urgente manquante."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet de rattachement est clos."),
        404: errorResponse("Annonce ou projet introuvable."),
        409: errorResponse("Annonce retirée (ALREADY_RETIRED)."),
        429: errorResponse("Trop d'annonces Urgent dans le groupe sur 24 h (TOO_MANY_ANNOUNCEMENTS)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { announcementId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await announcementService.update({
        announcementId,
        requestingUserId: userId,
        titre: body.titre,
        texte: body.texte,
        niveau: body.niveau,
        projectId: body.projectId,
        publishAt: body.publishAt ? new Date(body.publishAt) : undefined,
        endsAt: body.endsAt === undefined ? undefined : body.endsAt === null ? null : new Date(body.endsAt),
        readConfirmationRequired: body.readConfirmationRequired,
        confirmeUrgent: body.confirmeUrgent,
        now,
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const detail = await respondWithAnnouncement(announcementId, userId, now);
      if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
      return c.json(toDetailResponse(detail.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/annonces/{announcementId}/retirer",
      tags: ["annonces"],
      summary: "Retire une annonce (administrateur ou modérateur actif, y compris celles des autres) ; elle reste consultable par son auteur et les administrateurs",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAnnouncementId },
      responses: {
        200: { content: { "application/json": { schema: announcementDetailResponseSchema } }, description: "Annonce retirée." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé à un administrateur ou modérateur actif."),
        404: errorResponse("Annonce introuvable."),
        409: errorResponse("Annonce déjà retirée (ALREADY_RETIRED)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { announcementId } = c.req.valid("param");
      const result = await announcementService.retire({ announcementId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toDetailResponse(result.value), 200);
    },
  );

  for (const pinned of [true, false]) {
    app.openapi(
      createRoute({
        method: "post",
        path: pinned ? "/annonces/{announcementId}/epingler" : "/annonces/{announcementId}/desepingler",
        tags: ["annonces"],
        summary: pinned
          ? "Épingle une annonce (administrateur ou modérateur actif) : elle reste à la une jusqu'à sa date de fin (R-1032) ; idempotent"
          : "Désépingle une annonce (administrateur ou modérateur actif) ; idempotent",
        middleware: [requireAuth] as const,
        request: { params: paramsWithAnnouncementId },
        responses: {
          200: { content: { "application/json": { schema: announcementDetailResponseSchema } }, description: pinned ? "Annonce épinglée." : "Annonce désépinglée." },
          401: errorResponse("Session requise."),
          403: errorResponse("Réservé à un administrateur ou modérateur actif."),
          404: errorResponse("Annonce introuvable."),
          409: errorResponse("Annonce retirée (ALREADY_RETIRED)."),
        },
      }),
      async (c) => {
        const userId = getAuthedUserId(c);
        const { announcementId } = c.req.valid("param");
        const now = new Date();
        const result = await announcementService.setPinned({ announcementId, requestingUserId: userId, pinned, now });
        if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
        const detail = await respondWithAnnouncement(announcementId, userId, now);
        if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
        return c.json(toDetailResponse(detail.value), 200);
      },
    );
  }

  app.openapi(
    createRoute({
      method: "post",
      path: "/annonces/{announcementId}/vue",
      tags: ["annonces"],
      summary: "Enregistre l'ouverture de l'annonce (idempotent) ; jamais pour l'auteur, un non-membre ou une annonce non publiée",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAnnouncementId },
      responses: {
        200: { content: { "application/json": { schema: announcementViewResponseSchema } }, description: "Vue prise en compte (ou ignorée)." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Annonce introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { announcementId } = c.req.valid("param");
      const result = await announcementService.recordView({ announcementId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ recorded: result.value.recorded }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/annonces/{announcementId}/lue",
      tags: ["annonces"],
      summary: "« J'ai lu » : confirme la lecture d'une annonce qui la demande (idempotent). L'action attendue de l'accueil disparaît",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAnnouncementId },
      responses: {
        200: { content: { "application/json": { schema: announcementConfirmReadResponseSchema } }, description: "Lecture confirmée." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Annonce introuvable."),
        409: errorResponse("Pas de confirmation demandée, auteur, ou annonce plus en cours."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { announcementId } = c.req.valid("param");
      const result = await announcementService.confirmRead({ announcementId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ confirmed: true as const, alreadyConfirmed: result.value.alreadyConfirmed }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/annonces/{announcementId}/lecture",
      tags: ["annonces"],
      summary: "« Vu par X personnes » et liste des membres n'ayant pas confirmé (auteur, administrateurs et modérateurs)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithAnnouncementId },
      responses: {
        200: { content: { "application/json": { schema: announcementReadersResponseSchema } }, description: "Compteurs de lecture." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé à l'auteur, aux administrateurs et aux modérateurs."),
        404: errorResponse("Annonce introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { announcementId } = c.req.valid("param");
      const result = await announcementService.readers({ announcementId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );
}

function toDetailResponse(detail: AnnouncementDetail) {
  return {
    ...toAnnouncementResponse(detail),
    canEdit: detail.canEdit,
    canManage: detail.canManage,
    canSeeReaders: detail.canSeeReaders,
    isAuthor: detail.isAuthor,
    vuPar: detail.vuPar,
  };
}

