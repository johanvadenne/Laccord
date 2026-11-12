import type { RequestEvent } from "@sveltejs/kit";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { getSujetOnce } from "$lib/server/requestCache";
import { allowedKinds, buildContribRows, parseContribType, parseOngletParam, selectedKind, type ContribContext, type ContribKind, type ContribRow, type SujetRole } from "$lib/contribOptions";
import type { SujetTab } from "$lib/sujetTabs";
import type { MeResponse, SujetResponse } from "@laccord/api/contract";

/**
 * Droits d'un membre sur un sujet, calculés côté serveur (aucune logique de droit côté navigateur : l'API refuse de toute façon). Partagé par
 * la page du sujet, la page et la boîte « Que voulez-vous ajouter ? » et la page de raison.
 */
export interface SujetViewer {
  sujet: SujetResponse;
  userId: string;
  active: boolean;
  role: SujetRole | null;
  isAdmin: boolean;
  isAdminOrModo: boolean;
  isAuthor: boolean;
  projectClosed: boolean;
}

export async function readViewer(event: RequestEvent, user: Pick<MeResponse, "id" | "memberships">, sujetId: string): Promise<SujetViewer | null> {
  let sujet: SujetResponse;
  try {
    sujet = await getSujetOnce(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null;
    throw err;
  }
  const membership = user.memberships.find((m) => m.groupId === sujet.groupId);
  const active = membership?.status === "ACTIF";
  const role = membership?.role ?? null;
  return {
    sujet,
    userId: user.id,
    active,
    role,
    isAdmin: active && role === "ADMINISTRATEUR",
    isAdminOrModo: active && (role === "ADMINISTRATEUR" || role === "MODERATEUR"),
    isAuthor: sujet.authorUserId === user.id,
    projectClosed: sujet.projectClosedAt !== null,
  };
}

/** Mode d'anonymat effectif du sujet (hérité du groupe tant que le sujet n'a pas le sien) : « Publier sans mon nom » seulement en Mixte. */
export async function effectiveAnonymatMode(event: RequestEvent, sujet: SujetResponse): Promise<"NOMINATIF" | "MIXTE" | "ANONYME"> {
  const groups = await api.listGroups(event).catch(() => []);
  const group = groups.find((g) => g.id === sujet.groupId) ?? null;
  return sujet.anonymatMode ?? group?.anonymatMode ?? "NOMINATIF";
}

export interface ContribData {
  kinds: ContribKind[];
  rows: ContribRow[];
  selected: ContribKind | null;
  anonymatMode: "NOMINATIF" | "MIXTE" | "ANONYME";
  members: Array<{ userId: string; name: string }>;
  onglet: SujetTab | null;
}

/** Ce que la boîte et la page « Que voulez-vous ajouter ? » proposent à CETTE personne, à CE statut. Le contexte d'adresse ne donne aucun droit. */
export async function contribData(event: RequestEvent, viewer: SujetViewer): Promise<ContribData> {
  const { sujet } = viewer;
  let isResponsable = false;
  if (viewer.active && (sujet.status === "VALIDE" || sujet.status === "REALISATION")) {
    const responsables = await api.listResponsables(event, sujet.id).catch(() => []);
    isResponsable = responsables.some((r) => r.userId === viewer.userId && r.statut === "ACCEPTE");
  }
  const ctx: ContribContext = { status: sujet.status, active: viewer.active, role: viewer.role, isResponsable, projectClosed: viewer.projectClosed };
  const kinds = allowedKinds(ctx);
  const onglet = parseOngletParam(event.url.searchParams.get("onglet"));
  const type = parseContribType(event.url.searchParams.get("type"));
  const needsMode = kinds.includes("pour") || kinds.includes("contre");
  const anonymatMode = needsMode ? await effectiveAnonymatMode(event, sujet) : "NOMINATIF";
  const members = kinds.includes("responsable") ? (await api.listGroupMemberNames(event, sujet.groupId).catch(() => [])).map((m) => ({ userId: m.userId, name: m.name ?? "Un membre du groupe" })) : [];
  return { kinds, rows: buildContribRows(sujet.id, kinds, onglet), selected: selectedKind(kinds, type, onglet), anonymatMode, members, onglet };
}
