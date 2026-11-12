import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  changeMemberRoleBodySchema,
  changeMemberRoleResponseSchema,
  transferAdministrationBodySchema,
  transferAdministrationResponseSchema,
  createGroupBodySchema,
  activeInvitationsResponseSchema,
  createInvitationResponseSchema,
  errorResponseSchema,
  groupMemberNamesResponseSchema,
  groupActionResponseSchema,
  groupResponseSchema,
  groupsListResponseSchema,
  invitationPublicInfoResponseSchema,
  joinResponseSchema,
  leaveGroupResponseSchema,
  membershipRequestsResponseSchema,
  participantsResponseSchema,
  updateGroupAnonymatModeBodySchema,
  updateSeuilMasquageAutoBodySchema,
  validateMembershipResponseSchema,
} from "../contract";
import { resolveMemberNames } from "../domain/memberNames";
import type { AuthRepository, GroupRepository } from "../domain/repositories";
import type { ChangeRoleError, GroupService, TransferAdministrationError } from "../domain/groupService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import { env } from "../env";
import type { AppEnv } from "../types";

const paramsWithGroupId = z.object({ groupId: z.string() });
const paramsWithGroupAndMembership = z.object({ groupId: z.string(), membershipId: z.string() });
const paramsWithGroupAndUser = z.object({ groupId: z.string(), userId: z.string() });
const paramsWithToken = z.object({ token: z.string() });

export function registerGroupRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: { groupService: GroupService; authRepo: AuthRepository; groupRepo: GroupRepository },
) {
  const { groupService, authRepo, groupRepo } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups",
      tags: ["groups"],
      summary: "Crée un groupe de type Village ; le créateur en devient administrateur (R-251)",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: createGroupBodySchema } } } },
      responses: {
        201: {
          content: { "application/json": { schema: groupResponseSchema } },
          description: "Groupe créé.",
        },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Nom invalide." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const body = c.req.valid("json");
      const result = await groupService.createGroup({ userId, name: body.name });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 400);
      const { group, membership } = result.value;
      return c.json(
        {
          id: group.id,
          name: group.name,
          type: group.type,
          role: membership.role,
          status: membership.status,
          anonymatMode: group.anonymatMode,
          seuilMasquageAuto: group.seuilMasquageAuto,
          nomPrenomExiges: group.nomPrenomExiges,
        },
        201,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups",
      tags: ["groups"],
      summary: "Liste les groupes de l'utilisateur connecté (écran d'accueil)",
      middleware: [requireAuth] as const,
      responses: {
        200: {
          content: { "application/json": { schema: groupsListResponseSchema } },
          description: "Liste des groupes.",
        },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const list = await groupService.listGroupsForUser(userId, new Date());
      return c.json(
        list.map(({ group, membership }) => ({
          id: group.id,
          name: group.name,
          type: group.type,
          role: membership.role,
          status: membership.status,
          anonymatMode: group.anonymatMode,
          seuilMasquageAuto: group.seuilMasquageAuto,
          nomPrenomExiges: group.nomPrenomExiges,
        })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/invitations",
      tags: ["groups"],
      summary: "Génère un lien d'invitation (réservé à un administrateur actif du groupe)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        201: {
          content: { "application/json": { schema: createInvitationResponseSchema } },
          description: "Invitation créée.",
        },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await groupService.createInvitation({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      const url = `${env.webBaseUrl}/rejoindre/${result.value.token}`;
      return c.json(
        {
          id: result.value.id,
          token: result.value.token,
          url,
          expiresAt: result.value.expiresAt ? result.value.expiresAt.toISOString() : null,
        },
        201,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/invitations",
      tags: ["groups"],
      summary: "Liste les liens d'invitation actifs du groupe (réservé à un administrateur actif ; ni révoqués ni expirés)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: {
          content: { "application/json": { schema: activeInvitationsResponseSchema } },
          description: "Invitations actives, la plus récente d'abord.",
        },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      // La réponse porte des jetons d'invitation : jamais conservée par un cache (navigateur, intermédiaire).
      c.header("Cache-Control", "no-store");
      const result = await groupService.listActiveInvitations({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(
        result.value.map((invitation) => ({
          id: invitation.id,
          url: `${env.webBaseUrl}/rejoindre/${invitation.token}`,
          expiresAt: invitation.expiresAt ? invitation.expiresAt.toISOString() : null,
          createdAt: invitation.createdAt.toISOString(),
        })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/invitations/{invitationId}/revoke",
      tags: ["groups"],
      summary: "Désactive une invitation (R-03, réservé à un administrateur)",
      middleware: [requireAuth] as const,
      request: { params: z.object({ groupId: z.string(), invitationId: z.string() }) },
      responses: {
        200: { content: { "application/json": { schema: z.object({ id: z.string() }) } }, description: "Invitation désactivée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Invitation introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { invitationId } = c.req.valid("param");
      const result = await groupService.revokeInvitation({ invitationId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        const status = result.error === "NOT_FOUND" ? 404 : 403;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json({ id: result.value.id }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/invitations/{token}",
      tags: ["invitations"],
      summary: "Informations publiques d'un groupe à partir d'un lien d'invitation valide",
      request: { params: paramsWithToken },
      responses: {
        200: {
          content: { "application/json": { schema: invitationPublicInfoResponseSchema } },
          description: "Invitation valide.",
        },
        404: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Invitation invalide, expirée ou désactivée (R-101).",
        },
      },
    }),
    async (c) => {
      const { token } = c.req.valid("param");
      const result = await groupService.getInvitationPublicInfo(token, new Date());
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 404);
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/invitations/{token}/join",
      tags: ["invitations"],
      summary: "Demande à rejoindre un groupe via une invitation (statut En attente)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithToken },
      responses: {
        200: {
          content: { "application/json": { schema: joinResponseSchema } },
          description: "Demande d'adhésion créée (ou déjà existante, de façon idempotente).",
        },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "REQUEST_REFUSED : une demande refusée depuis moins de 30 jours ne peut pas être redéposée." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Invitation invalide." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { token } = c.req.valid("param");
      const result = await groupService.joinViaInvitation({ token, userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, result.error === "REQUEST_REFUSED" ? 403 : 404);
      return c.json({ membershipId: result.value.id, status: result.value.status }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/membership-requests",
      tags: ["groups"],
      summary: "Liste les demandes d'adhésion en attente (réservé à un administrateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: {
          content: { "application/json": { schema: membershipRequestsResponseSchema } },
          description: "Demandes en attente.",
        },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await groupService.listMembershipRequests({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);

      const usersById = new Map((await authRepo.findUsersByIds(result.value.map((m) => m.userId))).map((u) => [u.id, u]));
      // Réservé à un administrateur (garde du service) : le nom choisi dans le groupe (ancien membre qui revient) ET le nom principal (R-1303).
      const names = await resolveMemberNames({ authRepo, groupRepo }, groupId, result.value.map((m) => m.userId), [...usersById.values()]);
      const items = result.value.map((membership) => {
        const user = usersById.get(membership.userId);
        const entry = names.get(membership.userId);
        const shown = entry?.name ?? null;
        return {
          membershipId: membership.id,
          userId: membership.userId,
          userName: shown,
          principalName: entry && entry.principalName !== shown ? entry.principalName : null,
          createdAt: membership.createdAt.toISOString(),
        };
      });
      return c.json(items, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/members/names",
      tags: ["groups"],
      summary: "Résout les noms des membres du groupe (R-25 : pas d'anonymisation, réservé aux membres actifs)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: {
          content: { "application/json": { schema: groupMemberNamesResponseSchema } },
          description: "Noms des membres du groupe.",
        },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await groupService.listGroupMembers({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);

      const names = await resolveMemberNames({ authRepo, groupRepo }, groupId, result.value.map((m) => m.userId));
      const viewerIsAdmin = result.value.some((m) => m.userId === userId && m.role === "ADMINISTRATEUR" && m.status === "ACTIF");
      return c.json(
        result.value.map((membership) => {
          const entry = names.get(membership.userId);
          const shown = entry?.name ?? null;
          return {
            userId: membership.userId,
            name: shown,
            // R-1303 : le nom principal, aux seuls administrateurs, quand il diffère du nom choisi.
            principalName: viewerIsAdmin && entry && entry.principalName !== shown ? entry.principalName : null,
            // Une fiche n'existe que pour un membre actif ou suspendu d'un compte non supprimé (jamais d'ancien membre, ni de demande en attente).
            linkable: (membership.status === "ACTIF" || membership.status === "SUSPENDU") && entry?.deleted !== true,
          };
        }),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/participants",
      tags: ["groups"],
      summary: "Onglet Participants : membres actifs du groupe avec leur rôle (jamais les demandes en attente)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: participantsResponseSchema } }, description: "Participants." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const at = new Date();
      const result = await groupService.listParticipants({ groupId, requestingUserId: userId, now: at });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      const suspendedIds = await groupService.listSuspendedUserIds(groupId, at);
      const names = await resolveMemberNames({ authRepo, groupRepo }, groupId, result.value.map((m) => m.userId));
      const viewerIsAdmin = result.value.some((m) => m.userId === userId && m.role === "ADMINISTRATEUR");
      const participants = result.value.map((membership) => {
        const entry = names.get(membership.userId);
        const shown = entry?.name ?? null;
        return {
          userId: membership.userId,
          name: shown,
          principalName: viewerIsAdmin && entry && entry.principalName !== shown ? entry.principalName : null,
          role: membership.role,
          suspended: suspendedIds.has(membership.userId),
        };
      });
      return c.json(participants, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/members/{membershipId}/validate",
      tags: ["groups"],
      summary: "Valide une demande d'adhésion : passe le membre au statut Actif (réservé à un administrateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupAndMembership },
      responses: {
        200: {
          content: { "application/json": { schema: validateMembershipResponseSchema } },
          description: "Membre validé, désormais Actif.",
        },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Demande introuvable." },
        409: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Le membre n'est plus En attente (déjà validé, suspendu ou parti) : la transition est refusée.",
        },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId, membershipId } = c.req.valid("param");
      const result = await groupService.validateMembership({ groupId, membershipId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        const status = result.error === "NOT_FOUND" ? 404 : result.error === "NOT_PENDING" ? 409 : 403;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json({ membershipId: result.value.id, status: "ACTIF" as const }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/quitter",
      tags: ["groups"],
      summary:
        "Quitte le groupe (R-300 : la confirmation est demandée par l'interface ; R-301 : refus du dernier administrateur actif)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: leaveGroupResponseSchema } }, description: "Groupe quitté." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Seul un membre du groupe peut le quitter." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Vous ne faites pas partie de ce groupe." },
        409: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "LAST_ADMIN : le dernier administrateur actif doit d'abord en désigner un autre.",
        },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await groupService.leaveGroup({ groupId, userId, now: new Date() });
      if (!result.ok) {
        const status = result.error === "NOT_FOUND" ? 404 : result.error === "LAST_ADMIN" ? 409 : 403;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json({ groupId, status: "PARTI" as const }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/demande/annuler",
      tags: ["groups"],
      summary: "Annule sa propre demande d'adhésion en attente",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: groupActionResponseSchema } }, description: "Demande annulée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Aucune demande pour ce groupe." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "La demande n'est plus en attente." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await groupService.cancelMembershipRequest({ groupId, userId, now: new Date() });
      if (!result.ok) {
        return c.json({ error: result.error, message: result.message }, result.error === "NOT_FOUND" ? 404 : 409);
      }
      return c.json({ groupId }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/demande/refus-vu",
      tags: ["groups"],
      summary: "Acquitte le message de refus de sa demande d'adhésion : le bloc disparaît de l'accueil (idempotent)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: groupActionResponseSchema } }, description: "Refus acquitté." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Aucune demande refusée pour ce groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await groupService.acknowledgeRefusal({ groupId, userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 404);
      return c.json({ groupId }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/members/{membershipId}/refuse",
      tags: ["groups"],
      summary: "Refuse une demande d'adhésion en attente : le demandeur est notifié (réservé à un administrateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupAndMembership },
      responses: {
        200: { content: { "application/json": { schema: groupActionResponseSchema } }, description: "Demande refusée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Demande introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "La demande n'est plus en attente." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId, membershipId } = c.req.valid("param");
      const result = await groupService.refuseMembership({ groupId, membershipId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        const status = result.error === "NOT_FOUND" ? 404 : result.error === "NOT_PENDING" ? 409 : 403;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json({ groupId }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/anonymat-mode",
      tags: ["groups"],
      summary: "Section Confidentialité des paramètres du groupe : change le mode d'anonymat (§14, réservé à un administrateur)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithGroupId,
        body: { content: { "application/json": { schema: updateGroupAnonymatModeBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: groupResponseSchema } }, description: "Mode d'anonymat mis à jour." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await groupService.updateAnonymatMode({ groupId, requestingUserId: userId, mode: body.mode, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(
        {
          id: result.value.id,
          name: result.value.name,
          type: result.value.type,
          role: "ADMINISTRATEUR" as const,
          status: "ACTIF" as const,
          anonymatMode: result.value.anonymatMode,
          seuilMasquageAuto: result.value.seuilMasquageAuto,
          nomPrenomExiges: result.value.nomPrenomExiges,
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/seuil-masquage-auto",
      tags: ["groups"],
      summary: "Section Modération des paramètres du groupe : change le seuil de masquage automatique (§15, réservé à un administrateur)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithGroupId,
        body: { content: { "application/json": { schema: updateSeuilMasquageAutoBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: groupResponseSchema } }, description: "Seuil mis à jour." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Seuil invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await groupService.updateSeuilMasquageAuto({ groupId, requestingUserId: userId, seuil: body.seuil, now: new Date() });
      if (!result.ok) {
        const status = result.error === "INVALID_INPUT" ? 400 : 403;
        return c.json({ error: result.error, message: result.message }, status);
      }
      return c.json(
        {
          id: result.value.id,
          name: result.value.name,
          type: result.value.type,
          role: "ADMINISTRATEUR" as const,
          status: "ACTIF" as const,
          anonymatMode: result.value.anonymatMode,
          seuilMasquageAuto: result.value.seuilMasquageAuto,
          nomPrenomExiges: result.value.nomPrenomExiges,
        },
        200,
      );
    },
  );

  const roleErrorStatus = (error: ChangeRoleError | TransferAdministrationError): 400 | 403 | 404 | 409 =>
    error === "FORBIDDEN" ? 403 : error === "NOT_FOUND" ? 404 : error === "SELF_TARGET" ? 400 : 409;

  app.openapi(
    createRoute({
      method: "patch",
      path: "/groups/{groupId}/members/{userId}/role",
      tags: ["groups"],
      summary:
        "Change le rôle d'un membre actif (administrateur actif seulement, doc §4.2). Jamais zéro administrateur actif (R-03) ; idempotent ; journalisé (ROLE_MODIFIE).",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithGroupAndUser,
        body: { content: { "application/json": { schema: changeMemberRoleBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: changeMemberRoleResponseSchema } }, description: "Rôle à jour (identique si la personne l'avait déjà : aucune écriture, aucun journal)." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Rôle hors énumération ou corps invalide (INVALID_INPUT), JSON mal formé (INVALID_JSON), caractère nul dans l'adresse. Un identifiant bien formé mais inconnu donne 404." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur actif du groupe (FORBIDDEN), ou compte en cours de suppression (ACCOUNT_DELETION_PENDING)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Cette personne n'est pas membre de ce groupe (NOT_FOUND)." },
        409: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "NOT_ACTIVE (cible non active), LAST_ADMIN (aucun autre administrateur actif, un administrateur suspendu ne compte pas) ou TARGET_DELETION_PENDING (promotion refusée pour le moment).",
        },
        503: { content: { "application/json": { schema: errorResponseSchema } }, description: "BUSY : une autre opération tient le groupe (délai dépassé), réessayer (Retry-After)." },
      },
    }),
    async (c) => {
      const requestingUserId = getAuthedUserId(c);
      const { groupId, userId } = c.req.valid("param");
      const { role } = c.req.valid("json");
      const result = await groupService.changeMemberRole({ groupId, requestingUserId, targetUserId: userId, role, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, roleErrorStatus(result.error));
      return c.json({ userId: result.value.userId, role: result.value.role, previousRole: result.value.previousRole }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/transfer-administration",
      tags: ["groups"],
      summary:
        "Transfère l'administration : la cible (membre actif) devient administrateur et l'appelant modérateur, en une seule transaction (administrateur actif seulement).",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithGroupId,
        body: { content: { "application/json": { schema: transferAdministrationBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: transferAdministrationResponseSchema } }, description: "Administration transférée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Corps invalide, ou la cible est l'appelant (SELF_TARGET)." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur actif du groupe, ou compte en cours de suppression." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Cette personne n'est pas membre de ce groupe." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "NOT_ACTIVE (cible non active) ou TARGET_DELETION_PENDING." },
        503: { content: { "application/json": { schema: errorResponseSchema } }, description: "BUSY : une autre opération tient le groupe (délai dépassé), réessayer (Retry-After)." },
      },
    }),
    async (c) => {
      const requestingUserId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const { userId } = c.req.valid("json");
      const result = await groupService.transferAdministration({ groupId, requestingUserId, targetUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, roleErrorStatus(result.error));
      return c.json(
        { userId: result.value.userId, role: "ADMINISTRATEUR" as const, previousRole: result.value.previousRole, formerAdministratorRole: result.value.formerAdministratorRole },
        200,
      );
    },
  );
}
