/**
 * Fil d'Ariane (Accueil > Groupe > Projet > Sujet). Chaque page renvoie son
 * propre fil dans `data.breadcrumb` ; la mise en page le rend dans un
 * `<nav aria-label="Fil d'Ariane">` avec `aria-current="page"` sur le dernier
 * élément (qui n'a jamais de lien).
 */
export interface Crumb {
  label: string;
  /** Absent pour la page courante. */
  href?: string;
}

interface GroupRef {
  id: string;
  name: string;
}
interface ProjectRef {
  id: string;
  name: string;
}
interface SujetRef {
  id: string;
  title: string;
}

const HOME: Crumb = { label: "Accueil", href: "/a-faire" };

function groupCrumb(group: GroupRef, current: boolean): Crumb {
  const label = group.name.trim() || "Groupe";
  return current ? { label } : { label, href: `/groupes/${group.id}` };
}

/** Page du groupe (sans `subpage`) ou sous-page du groupe (paramètres, membres, nouveau projet…). */
export function crumbsForGroupPage(group: GroupRef, subpage?: string): Crumb[] {
  if (!subpage) return [HOME, groupCrumb(group, true)];
  return [HOME, groupCrumb(group, false), { label: subpage }];
}

/** Pages des annonces d'un groupe : Accueil > Groupe > Annonces > Annonce (> Modifier). `trail` complète le fil après le groupe. */
export function crumbsForAnnouncements(group: GroupRef, trail: Crumb[]): Crumb[] {
  return [HOME, groupCrumb(group, false), ...trail];
}

/** Pages des événements d'un groupe : Accueil > Groupe > Agenda > Événement (> Modifier). */
export function crumbsForEvents(group: GroupRef, trail: Crumb[]): Crumb[] {
  return [HOME, groupCrumb(group, false), ...trail];
}

/** Pages des sondages d'un groupe : Accueil > Groupe > Sondages > Sondage (> Nouveau). */
export function crumbsForPolls(group: GroupRef, trail: Crumb[]): Crumb[] {
  return [HOME, groupCrumb(group, false), ...trail];
}

/** Page d'un projet (sans `subpage`) ou sous-page (proposer un sujet, clôture…). */
export function crumbsForProjectPage(group: GroupRef, project: ProjectRef, subpage?: string): Crumb[] {
  const base = [HOME, groupCrumb(group, false)];
  if (!subpage) return [...base, { label: project.name }];
  return [...base, { label: project.name, href: `/projets/${project.id}` }, { label: subpage }];
}

/** Page d'un sujet (sans `subpage`) ou sous-page (compte rendu, vote final, tâche…). */
export function crumbsForSujetPage(group: GroupRef, project: ProjectRef, sujet: SujetRef, subpage?: string | null): Crumb[] {
  const base = [HOME, groupCrumb(group, false), { label: project.name, href: `/projets/${project.id}` }];
  if (!subpage) return [...base, { label: sujet.title }];
  return [...base, { label: sujet.title, href: `/sujets/${sujet.id}` }, { label: subpage }];
}

/** Libellé de la sous-page d'un sujet d'après l'adresse, `null` pour la page du sujet elle-même. */
export function subpageLabelForSujet(pathname: string): string | null {
  const match = pathname.match(/^\/sujets\/[^/]+\/([^/]+)(?:\/([^/]+))?/);
  if (!match) return null;
  switch (match[1]) {
    case "compte-rendu":
      return "Compte rendu";
    case "points-accord":
      return "Points d'accord";
    case "vote-final":
      return "Vote final";
    case "realisation":
      return match[2] ? "Tâche" : "Réalisation";
    case "choix":
      return "Choix à faire";
    case "problemes":
      return "Problème à résoudre";
    case "questions":
      return "Question";
    default:
      return null;
  }
}

/** Libellé de la sous-page d'un groupe d'après l'adresse, `null` pour la page du groupe elle-même. */
export function subpageLabelForGroup(pathname: string): string | null {
  const match = pathname.match(/^\/groupes\/[^/]+\/([^/]+)(?:\/([^/]+))?/);
  if (!match) return null;
  switch (match[1]) {
    case "inviter":
      return "Inviter des membres";
    case "membres":
      return "Demandes d'adhésion";
    case "parametres":
      return "Paramètres";
    case "moderation":
      return "Centre de modération";
    case "mes-sanctions":
      return "Mes sanctions";
    case "quitter":
      return "Quitter le groupe";
    case "annonces":
      return "Annonces";
    case "agenda":
      return "Agenda";
    case "evenements":
      return "Événements";
    case "projets":
      return match[2] === "nouveau" ? "Nouveau projet" : null;
    default:
      return null;
  }
}

/** Libellé de la sous-page d'un projet d'après l'adresse, `null` pour la page du projet elle-même. */
export function subpageLabelForProject(pathname: string): string | null {
  const match = pathname.match(/^\/projets\/[^/]+\/([^/]+)(?:\/([^/]+))?/);
  if (!match) return null;
  if (match[1] === "sujets" && match[2] === "nouveau") return "Proposer un sujet";
  if (match[1] === "cloturer") return "Clore le projet";
  if (match[1] === "rouvrir") return "Rouvrir le projet";
  return null;
}

/** Pages des paramètres : Accueil > Paramètres (> section). Sans `section`, c'est la page Paramètres elle-même. */
export function crumbsForSettings(section?: string): Crumb[] {
  if (!section) return [HOME, { label: "Paramètres" }];
  return [HOME, { label: "Paramètres", href: "/parametres" }, { label: section }];
}
