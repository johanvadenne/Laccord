import type { RequestEvent } from "@sveltejs/kit";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { getProjectOnce } from "$lib/server/requestCache";
import { buildAddRows, canCreateProject, defaultProject, isProjectClosed, type AddGroupContext, type AddProject } from "$lib/addOptions";
import type { MembershipSummary } from "@laccord/api/contract";
import type { DialogPayload, InviteLink, SujetChoice } from "$lib/dialogPayload";
import { announcementFormData, eventFormData, pollFormData } from "$lib/server/creationData";

/**
 * Données de la boîte « Ajouter » (tranche 19), validées côté serveur : le contexte (`?groupe=`, `?projet=`) ne donne AUCUN droit.
 * Un contexte inconnu, sans appartenance active ou suspendu est IGNORÉ (jamais une erreur, jamais une fuite d'existence) : on retombe
 * sur les lignes qui n'exigent aucun groupe. Les lignes interdites sont absentes, pas grisées.
 */
export type MembershipLike = Pick<MembershipSummary, "groupId" | "groupName" | "role" | "status">;

export type { DialogPayload, InviteLink, SujetChoice } from "$lib/dialogPayload";

type Params = { groupe: string | null; projet: string | null; vue: string | null; choisir: boolean; ajout: string | null };

export function paramsOf(url: URL): Params {
  return {
    groupe: url.searchParams.get("groupe"),
    projet: url.searchParams.get("projet"),
    vue: url.searchParams.get("vue"),
    choisir: url.searchParams.get("choisir") === "sujet",
    ajout: url.searchParams.get("ajout"),
  };
}

const active = (m: MembershipLike | undefined): m is MembershipLike => m?.status === "ACTIF";

async function openProjectsOf(event: RequestEvent, groupId: string): Promise<AddProject[] | null> {
  try {
    const projects = await api.listProjects(event, groupId);
    return projects
      .filter((p) => p.status === "EN_COURS")
      .map((p) => ({ id: p.id, name: p.name, actionsAttendues: p.actionsAttendues, createdAt: p.createdAt }));
  } catch (err) {
    // 403 (suspendu) ou 404 : le contexte est ignoré, sans erreur.
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null;
    throw err;
  }
}

/** Contexte validé : appartenance ACTIVE (la suspension se lit à la réponse de l'API), projet ouvert du bon groupe. `null` = ignoré. */
export async function resolveContext(event: RequestEvent, memberships: MembershipLike[], params: Pick<Params, "groupe" | "projet">): Promise<AddGroupContext | null> {
  let groupId: string | null = null;
  let projectId: string | null = null;

  if (params.projet && isValidId(params.projet)) {
    try {
      const project = await getProjectOnce(event, params.projet);
      if (project.status === "EN_COURS" && active(memberships.find((m) => m.groupId === project.groupId))) {
        groupId = project.groupId;
        projectId = project.id;
      }
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
    }
  }
  if (!groupId && params.groupe && isValidId(params.groupe)) groupId = params.groupe;
  if (!groupId) return null;

  const membership = memberships.find((m) => m.groupId === groupId);
  if (!active(membership)) return null;
  const openProjects = await openProjectsOf(event, groupId);
  if (!openProjects) return null;
  // Un projet de contexte qui n'est pas dans la liste des projets ouverts du groupe est ignoré.
  if (projectId && !openProjects.some((p) => p.id === projectId)) projectId = null;
  return { groupId, groupName: membership.groupName, role: membership.role, openProjects, projectId };
}

export function sujetChoiceOf(ctx: AddGroupContext): SujetChoice | null {
  if (ctx.openProjects.length === 0) return null;
  const inContext = ctx.projectId ? (ctx.openProjects.find((p) => p.id === ctx.projectId) ?? null) : null;
  const chosen = inContext ?? defaultProject(ctx.openProjects);
  if (!chosen) return null;
  return {
    // Contexte = page d'un projet : la boîte va droit au formulaire de CE projet (comme la page de repli), sans liste de projets.
    projects: (inContext ? [inContext] : ctx.openProjects).map((p) => ({ id: p.id, name: p.name })),
    defaultProjectId: chosen.id,
    needsValidation: !canCreateProject(ctx.role),
    groupId: ctx.groupId,
  };
}

export async function listPayload(event: RequestEvent, memberships: MembershipLike[], params: Params): Promise<DialogPayload> {
  const ctx = await resolveContext(event, memberships, params);
  return {
    view: "liste",
    rows: buildAddRows(ctx),
    group: ctx ? { id: ctx.groupId, name: ctx.groupName } : null,
    sujet: ctx ? sujetChoiceOf(ctx) : null,
    choose: ctx && params.choisir && ctx.openProjects.length > 0 ? ctx.openProjects.map((p) => ({ id: p.id, name: p.name })) : null,
  };
}

const REFUS = (message: string): DialogPayload => ({ view: "refus", message });

export const INVITE_REFUS = "Seul un administrateur actif de ce groupe peut inviter.";

/**
 * Liens d'invitation ACTIFS du groupe, du plus récent au plus ancien (lecture seule : rien n'est jamais créé ici). Un refus (403 : l'API
 * ne reconnaît plus l'administrateur) est signalé à part (`denied`) pour être affiché comme un REFUS, pas comme une panne de lecture.
 */
export async function readInvitations(event: RequestEvent, groupId: string): Promise<{ invitations: InviteLink[]; listFailed: boolean; denied: boolean }> {
  try {
    const active = await api.listActiveInvitations(event, groupId);
    return { invitations: active.map((l) => ({ id: l.id, url: l.url, expiresAt: l.expiresAt, createdAt: l.createdAt })), listFailed: false, denied: false };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (err.status === 403) return { invitations: [], listFailed: false, denied: true };
    return { invitations: [], listFailed: true, denied: false };
  }
}

/** Données d'une boîte précise (projet, sujet, inviter), avec les MÊMES contrôles que la page de repli correspondante. */
export async function dialogPayload(event: RequestEvent, memberships: MembershipLike[], params: Params): Promise<DialogPayload> {
  switch (params.vue) {
    case "groupe":
      return { view: "groupe" };
    case "projet": {
      const membership = params.groupe && isValidId(params.groupe) ? memberships.find((m) => m.groupId === params.groupe) : undefined;
      if (!active(membership) || !canCreateProject(membership.role)) {
        return REFUS("Seuls les administrateurs et les modérateurs du groupe peuvent créer un projet.");
      }
      return { view: "projet", groupId: membership.groupId, groupName: membership.groupName };
    }
    case "sujet": {
      if (!params.projet || !isValidId(params.projet)) return REFUS("Ce projet est introuvable, ou vous n'y avez pas accès.");
      try {
        const project = await getProjectOnce(event, params.projet);
        const membership = memberships.find((m) => m.groupId === project.groupId);
        if (!active(membership)) return REFUS("Ce projet est introuvable, ou vous n'y avez pas accès.");
        return {
          view: "sujet",
          projectId: project.id,
          projectName: project.name,
          needsValidation: !canCreateProject(membership.role),
          closed: isProjectClosed(project),
        };
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return REFUS("Ce projet est introuvable, ou vous n'y avez pas accès.");
        throw err;
      }
    }
    case "annonce":
    case "evenement":
    case "sondage":
      return creationPayload(event, memberships, params);
    case "inviter": {
      const membership = params.groupe && isValidId(params.groupe) ? memberships.find((m) => m.groupId === params.groupe) : undefined;
      if (!active(membership) || membership.role !== "ADMINISTRATEUR") return REFUS(INVITE_REFUS);
      const read = await readInvitations(event, membership.groupId);
      if (read.denied) return REFUS(INVITE_REFUS);
      return { view: "inviter", groupId: membership.groupId, groupName: membership.groupName, invitations: read.invitations, listFailed: read.listFailed };
    }
    default:
      return listPayload(event, memberships, params);
  }
}

/**
 * Formulaire de création (annonce, événement, sondage) dans la boîte : MÊMES conditions que les pages de repli (`nouvelle` / `nouveau`).
 * Sans droit (ou contexte inconnu), la boîte retombe sur la LISTE des lignes permises : jamais une erreur qui révélerait quoi que ce soit.
 */
export async function creationPayload(event: RequestEvent, memberships: MembershipLike[], params: Params): Promise<DialogPayload> {
  const kind = params.vue;
  const membership = params.groupe && isValidId(params.groupe) ? memberships.find((m) => m.groupId === params.groupe) : undefined;
  const privileged = active(membership) && canCreateProject(membership.role);
  const allowed = kind === "evenement" ? active(membership) : privileged;
  if (!active(membership) || !allowed) return listPayload(event, memberships, { ...params, vue: null });
  const wanted = params.projet && isValidId(params.projet) ? params.projet : null;
  try {
    if (kind === "annonce") {
      const data = await announcementFormData(event, membership.groupId, membership.role === "ADMINISTRATEUR", wanted);
      return { view: "annonce", groupId: membership.groupId, groupName: membership.groupName, ...data };
    }
    if (kind === "evenement") {
      const data = await eventFormData(event, membership.groupId, wanted);
      return { view: "evenement", groupId: membership.groupId, groupName: membership.groupName, mode: membership.role === "MEMBRE" ? "proposer" : "publier", ...data };
    }
    const data = await pollFormData(event, membership.groupId, wanted, null);
    return { view: "sondage", groupId: membership.groupId, groupName: membership.groupName, ...data };
  } catch (err) {
    // 403 (suspendu) ou 404 : même repli que le contexte ignoré.
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return listPayload(event, memberships, { ...params, vue: null });
    throw err;
  }
}
