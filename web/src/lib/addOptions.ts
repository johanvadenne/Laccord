/**
 * Boîte « Que voulez-vous ajouter ? » (tranche 19) : quelles lignes pour quel contexte et quel rôle. Logique PURE, appelée par le serveur
 * (page `/ajouter`) : une ligne interdite est ABSENTE du rendu, jamais grisée. Aucune élévation de droit par adresse : le contexte est
 * validé côté serveur (appartenance, statut) avant d'arriver ici.
 */
export type AddRole = "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE";

export interface AddProject {
  id: string;
  name: string;
  actionsAttendues: number;
  createdAt: string;
}

export interface AddGroupContext {
  groupId: string;
  groupName: string;
  role: AddRole;
  /** Projets ouverts (EN_COURS) du groupe. */
  openProjects: AddProject[];
  /** Projet de contexte (page du projet), déjà vérifié comme appartenant au groupe et ouvert ; `null` sinon. */
  projectId?: string | null;
}

export type AddRowKey = "sujet" | "projet" | "annonce" | "evenement" | "sondage" | "groupe" | "rejoindre";

export interface AddRow {
  key: AddRowKey;
  label: string;
  href: string;
  /** « Un sujet » sans projet choisi : la boîte demande le projet (liste), la page de repli propose les projets en liens. */
  chooseProject?: boolean;
}

/** Projet proposé d'office : celui qui a une action attendue, sinon le plus récent. */
export function defaultProject(projects: AddProject[]): AddProject | null {
  if (projects.length === 0) return null;
  return [...projects].sort((a, b) => b.actionsAttendues - a.actionsAttendues || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

export const canCreateProject = (role: AddRole) => role === "ADMINISTRATEUR" || role === "MODERATEUR";

/** Projet clos : la MÊME condition pour la boîte et pour la page de repli (statut CLOS ET date de clôture connue). */
export const isProjectClosed = (project: { status: string; closedAt?: string | null }): boolean => project.status === "CLOS" && Boolean(project.closedAt);

export function buildAddRows(ctx: AddGroupContext | null): AddRow[] {
  const rows: AddRow[] = [];
  if (ctx) {
    const gid = encodeURIComponent(ctx.groupId);
    const privileged = canCreateProject(ctx.role);
    const withProject = ctx.projectId ? `?projet=${encodeURIComponent(ctx.projectId)}` : "";

    const target = ctx.projectId ? (ctx.openProjects.find((p) => p.id === ctx.projectId) ?? null) : null;
    if (target) {
      rows.push({ key: "sujet", label: "Un sujet", href: `/projets/${encodeURIComponent(target.id)}/sujets/nouveau` });
    } else if (ctx.openProjects.length === 1) {
      rows.push({ key: "sujet", label: "Un sujet", href: `/projets/${encodeURIComponent(ctx.openProjects[0]!.id)}/sujets/nouveau` });
    } else if (ctx.openProjects.length > 1) {
      rows.push({ key: "sujet", label: "Un sujet", href: `/ajouter?groupe=${gid}&choisir=sujet`, chooseProject: true });
    }
    if (privileged) rows.push({ key: "projet", label: "Un projet", href: `/groupes/${gid}/projets/nouveau` });
    if (privileged) rows.push({ key: "annonce", label: "Une annonce", href: `/groupes/${gid}/annonces/nouvelle${withProject}` });
    // R-1087 : un membre simple PROPOSE un événement (validation), un administrateur ou un modérateur le crée.
    rows.push({
      key: "evenement",
      label: privileged ? "Un événement" : "Proposer un événement",
      href: `/groupes/${gid}/evenements/nouveau${withProject}`,
    });
    if (privileged) rows.push({ key: "sondage", label: "Un sondage", href: `/groupes/${gid}/sondages/nouveau${withProject}` });
  }
  rows.push({ key: "groupe", label: "Un groupe", href: "/groupes/nouveau" });
  rows.push({ key: "rejoindre", label: "Rejoindre un groupe", href: "/rejoindre" });
  return rows;
}

/** Formulaire de création ouvert directement depuis un onglet du groupe (Annonces, Agenda) : `?ajout=` de la boîte et de sa page de repli. */
export type DirectCreation = "annonce" | "evenement" | "sondage";
export const isDirectCreation = (value: string | null | undefined): value is DirectCreation => value === "annonce" || value === "evenement" || value === "sondage";

export type DialogTarget =
  | { kind: "liste"; groupId: string | null; projectId: string | null; direct: DirectCreation | null }
  | { kind: "annonce"; groupId: string; projectId: string | null }
  | { kind: "evenement"; groupId: string; projectId: string | null }
  | { kind: "sondage"; groupId: string; projectId: string | null }
  | { kind: "groupe" }
  | { kind: "projet"; groupId: string }
  | { kind: "sujet"; projectId: string }
  | { kind: "inviter"; groupId: string };

/**
 * Quelle boîte ouvre ce lien ? Les déclencheurs sont de VRAIS liens (repli sans JavaScript) ; JavaScript les lit avec cette fonction.
 * `null` : le lien n'a pas de boîte (navigation normale).
 */
export function parseDialogHref(href: string): DialogTarget | null {
  let url: URL;
  try {
    url = new URL(href, "http://laccord.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://laccord.invalid") return null;
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/ajouter") {
    // « Choisir le projet » est une étape de la page de repli : la boîte la remplace par sa propre liste.
    const direct = url.searchParams.get("ajout");
    return { kind: "liste", groupId: url.searchParams.get("groupe"), projectId: url.searchParams.get("projet"), direct: isDirectCreation(direct) ? direct : null };
  }
  if (path === "/groupes/nouveau") return { kind: "groupe" };
  let match = /^\/groupes\/([^/]+)\/projets\/nouveau$/.exec(path);
  if (match) return { kind: "projet", groupId: decodeURIComponent(match[1]!) };
  match = /^\/projets\/([^/]+)\/sujets\/nouveau$/.exec(path);
  if (match) return { kind: "sujet", projectId: decodeURIComponent(match[1]!) };
  // Pages de création (repli) : la boîte ouvre le MÊME formulaire (mêmes composants, même action serveur).
  match = /^\/groupes\/([^/]+)\/annonces\/nouvelle$/.exec(path);
  if (match) return { kind: "annonce", groupId: decodeURIComponent(match[1]!), projectId: url.searchParams.get("projet") };
  match = /^\/groupes\/([^/]+)\/evenements\/nouveau$/.exec(path);
  if (match) return { kind: "evenement", groupId: decodeURIComponent(match[1]!), projectId: url.searchParams.get("projet") };
  match = /^\/groupes\/([^/]+)\/sondages\/nouveau$/.exec(path);
  if (match) return { kind: "sondage", groupId: decodeURIComponent(match[1]!), projectId: url.searchParams.get("projet") };
  match = /^\/groupes\/([^/]+)\/inviter$/.exec(path);
  if (match) return { kind: "inviter", groupId: decodeURIComponent(match[1]!) };
  return null;
}

/** Adresse du bouton « Ajouter » : le contexte (projet de l'adresse, sinon groupe courant) passe par `?projet=` ou `?groupe=`. Validé par le serveur. */
export function addHrefFor(pathname: string, groupId: string | null, search?: URLSearchParams): string {
  const project = /^\/projets\/([^/]+)/.exec(pathname);
  if (project) return `/ajouter?projet=${project[1]}`;
  if (groupId) {
    // Onglets Annonces et Agenda de la page du groupe : « Ajouter » ouvre directement le bon formulaire (spec H3).
    const direct = directFor(pathname, groupId, search);
    return `/ajouter?groupe=${encodeURIComponent(groupId)}${direct ? `&ajout=${direct}` : ""}`;
  }
  return "/ajouter";
}

/** Formulaire direct selon l'onglet de la page du groupe ; `null` partout ailleurs. Choix de présentation seulement : le serveur revérifie les droits. */
function directFor(pathname: string, groupId: string, search?: URLSearchParams): DirectCreation | null {
  if (!search || pathname.replace(/\/+$/, "") !== `/groupes/${groupId}`) return null;
  const tab = search.get("onglet");
  if (tab === "annonces") return "annonce";
  if (tab === "agenda") return search.get("vue") === "sondages" ? "sondage" : "evenement";
  return null;
}
