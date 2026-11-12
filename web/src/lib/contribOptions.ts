import type { SujetStatus, SujetTab } from "./sujetTabs";

/**
 * Boîte « Que voulez-vous ajouter ? » d'un sujet (tranche 20) : quelles lignes pour quel rôle et quel statut. Logique PURE appelée par le
 * serveur : une ligne interdite est ABSENTE du rendu, jamais grisée, et `?onglet=` / `?type=` ne donnent AUCUN droit (liste blanche).
 */
export type ContribKind = "pour" | "contre" | "question" | "probleme" | "choix" | "tache" | "responsable";
export type SujetRole = "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE";

export const CONTRIB_KINDS: readonly ContribKind[] = ["pour", "contre", "question", "probleme", "choix", "tache", "responsable"];

/** Libellés de 4 mots au plus, sans jargon (R-670 : jamais « Argument »). */
export const CONTRIB_LABELS: Record<ContribKind, string> = {
  pour: "Une raison pour",
  contre: "Une raison contre",
  question: "Une question",
  probleme: "Un problème",
  choix: "Un choix",
  tache: "Une tâche",
  responsable: "Un responsable",
};

export interface ContribContext {
  status: SujetStatus;
  /** Membre ACTIF du groupe (la suspension se lit à la réponse de l'API, qui refuse de toute façon). */
  active: boolean;
  role: SujetRole | null;
  /** Responsable ACCEPTÉ de ce sujet (peut créer une tâche, comme sur la page de réalisation). */
  isResponsable: boolean;
  projectClosed: boolean;
}

/** Droits d'ajout, calqués sur ceux de la page actuelle : contribuer = membre actif, débat, projet ouvert ; tâche = responsable accepté, administrateur ou modérateur (comme l'API et le spec E-3) ; responsable = administrateur. */
export function allowedKinds(ctx: ContribContext): ContribKind[] {
  if (!ctx.active || ctx.projectClosed) return [];
  if (ctx.status === "DEBAT") return ["pour", "contre", "question", "probleme", "choix"];
  if (ctx.status === "VALIDE" || ctx.status === "REALISATION") {
    const kinds: ContribKind[] = [];
    if (ctx.role === "ADMINISTRATEUR" || ctx.role === "MODERATEUR" || ctx.isResponsable) kinds.push("tache");
    if (ctx.role === "ADMINISTRATEUR") kinds.push("responsable");
    return kinds;
  }
  return [];
}

export function parseContribType(raw: string | null | undefined): ContribKind | null {
  return CONTRIB_KINDS.find((kind) => kind === raw) ?? null;
}

/** Type présélectionné par l'onglet d'où l'on vient : depuis Questions, Problèmes ou Choix, l'étape de choix est sautée. */
export function kindForTab(tab: string | null | undefined): ContribKind | null {
  switch (tab) {
    case "questions":
      return "question";
    case "problemes":
      return "probleme";
    case "choix":
      return "choix";
    default:
      return null;
  }
}

/** Onglet qui montre la contribution une fois publiée. */
export function tabOfKind(kind: ContribKind): SujetTab {
  switch (kind) {
    case "question":
      return "questions";
    case "probleme":
      return "problemes";
    case "choix":
      return "choix";
    case "tache":
    case "responsable":
      return "taches";
    default:
      return "debat";
  }
}

export const PUBLISHED_MESSAGES: Record<ContribKind, string> = {
  pour: "Votre raison est publiée.",
  contre: "Votre raison est publiée.",
  question: "Votre question est publiée.",
  probleme: "Votre problème est publié.",
  choix: "Votre choix est publié.",
  tache: "La tâche est créée.",
  responsable: "Le responsable est désigné.",
};

export interface ContribRow {
  key: ContribKind;
  label: string;
  href: string;
}

const ONGLETS = new Set(["resume", "debat", "questions", "problemes", "choix", "taches"]);
export const parseOngletParam = (raw: string | null | undefined): SujetTab | null => (raw && ONGLETS.has(raw) ? (raw as SujetTab) : null);

export function contribHref(sujetId: string, options: { onglet?: SujetTab | null; type?: ContribKind | null } = {}): string {
  const query = new URLSearchParams();
  if (options.onglet) query.set("onglet", options.onglet);
  if (options.type) query.set("type", options.type);
  const text = query.toString();
  return `/sujets/${encodeURIComponent(sujetId)}/ajouter${text ? `?${text}` : ""}`;
}

export function buildContribRows(sujetId: string, kinds: ContribKind[], onglet: SujetTab | null): ContribRow[] {
  return kinds.map((key) => ({ key, label: CONTRIB_LABELS[key], href: contribHref(sujetId, { onglet, type: key }) }));
}

/** Boîte ou page : directement le formulaire (type demandé, sinon présélection de l'onglet, sinon unique choix possible) ou la liste. */
export function selectedKind(kinds: ContribKind[], type: ContribKind | null, onglet: SujetTab | null): ContribKind | null {
  if (type && kinds.includes(type)) return type;
  const fromTab = kindForTab(onglet);
  if (fromTab && kinds.includes(fromTab)) return fromTab;
  if (kinds.length === 1) return kinds[0] ?? null;
  return null;
}

/** Le contexte d'adresse que la boîte doit reconnaître : `/sujets/<id>/ajouter`. */
export function parseContribHref(href: string): { sujetId: string } | null {
  let url: URL;
  try {
    url = new URL(href, "http://laccord.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://laccord.invalid") return null;
  const match = /^\/sujets\/([^/]+)\/ajouter\/?$/.exec(url.pathname);
  return match ? { sujetId: decodeURIComponent(match[1]!) } : null;
}
