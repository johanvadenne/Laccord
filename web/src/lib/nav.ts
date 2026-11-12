import type { HomeResponse } from "@laccord/api/contract";
import type { Crumb } from "$lib/breadcrumb";

/**
 * Données de la coquille de navigation (barre haute, menu « Mes groupes », colonne de gauche), tirées de l'UNIQUE lecture
 * `GET /accueil` faite par requête de page (voir `getHomeOnce`). Aucun appel par composant.
 */
export interface NavGroup {
  groupId: string;
  name: string;
  epingle: boolean;
  /** Actions attendues dans ce groupe (0 si aucune). */
  actions: number;
  /** Texte accessible de la pastille (« 3 actions attendues », « 2 nouveautés » ou vide). */
  texte: string;
  indicateur: HomeResponse["groupes"][number]["indicateur"];
}

export interface NavData {
  groupes: NavGroup[];
  /** Somme des actions attendues de tous les groupes : le nombre de la pastille « À faire ». */
  actions: number;
  /** `true` si la lecture a échoué : les menus se réduisent à « Tous mes groupes ». */
  failed: boolean;
}

export const EMPTY_NAV: NavData = { groupes: [], actions: 0, failed: false };
export const FAILED_NAV: NavData = { groupes: [], actions: 0, failed: true };

/** Groupes visibles dans la navigation : actifs et suspendus (la page existe). Les demandes en attente ou refusées n'ont pas de page. */
export function navFromHome(home: Pick<HomeResponse, "groupes">): NavData {
  const groupes = home.groupes
    .filter((g) => g.status === "ACTIF" || g.status === "SUSPENDU")
    .map((g) => ({
      groupId: g.groupId,
      name: g.name,
      epingle: g.epingle,
      actions: g.actionsAttendues,
      texte: g.indicateur.texte,
      indicateur: g.indicateur,
    }));
  return { groupes, actions: groupes.reduce((sum, g) => sum + g.actions, 0), failed: false };
}

/** Texte accessible de la pastille « À faire » : « 5 actions attendues ». */
export function actionsText(count: number): string {
  return count === 1 ? "1 action attendue" : `${count} actions attendues`;
}

/**
 * R-222 pour la colonne de gauche : le contenu (pastilles, noms) est remplacé tout de suite, l'ordre affiché ne change pas
 * pendant la mise à jour en direct ; un groupe nouveau est ajouté à la fin, un groupe disparu reste jusqu'à la prochaine navigation.
 */
export function mergeNav(current: NavData, fresh: NavData): NavData {
  const byId = new Map(fresh.groupes.map((g) => [g.groupId, g]));
  const kept = current.groupes.map((g) => byId.get(g.groupId) ?? g);
  const known = new Set(current.groupes.map((g) => g.groupId));
  const added = fresh.groupes.filter((g) => !known.has(g.groupId));
  return { groupes: [...kept, ...added], actions: fresh.actions, failed: false };
}

const GROUP_PATH = /^\/groupes\/([^/]+)(?:\/|$)/;

/** Groupe courant : celui de l'adresse (`/groupes/{id}/…`) ou, pour un projet ou un sujet, celui du fil d'Ariane. */
export function currentGroupId(pathname: string, crumbs: Crumb[]): string | null {
  const direct = GROUP_PATH.exec(pathname)?.[1];
  if (direct && direct !== "nouveau") return direct;
  for (const crumb of crumbs) {
    const id = crumb.href ? GROUP_PATH.exec(crumb.href)?.[1] : undefined;
    if (id && id !== "nouveau") return id;
  }
  return null;
}
