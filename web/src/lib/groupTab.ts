/**
 * Onglets de la page du groupe (tranche 19) : Projets, Annonces, Agenda, Membres. L'adresse `?onglet=` choisit l'onglet côté serveur.
 * Les anciennes adresses (notifications, e-mails, signets) restent valables : `?onglet=clos` -> Projets, filtre « Clos » ;
 * `?onglet=participants` -> Membres. Toute valeur inconnue retombe sur Projets.
 */
export type GroupTab = "projets" | "annonces" | "agenda" | "membres";
export type ProjectFilter = "en-cours" | "clos";

export const GROUP_TABS: ReadonlyArray<{ key: GroupTab; label: string }> = [
  { key: "projets", label: "Projets" },
  { key: "annonces", label: "Annonces" },
  { key: "agenda", label: "Agenda" },
  { key: "membres", label: "Membres" },
];

export function parseGroupTab(onglet: string | null, filtre: string | null = null): { tab: GroupTab; filter: ProjectFilter } {
  switch (onglet) {
    case "clos":
      return { tab: "projets", filter: "clos" };
    case "participants":
    case "membres":
      return { tab: "membres", filter: "en-cours" };
    case "annonces":
      return { tab: "annonces", filter: "en-cours" };
    case "agenda":
      return { tab: "agenda", filter: "en-cours" };
    default:
      return { tab: "projets", filter: filtre === "clos" ? "clos" : "en-cours" };
  }
}

/** Adresse d'un onglet (l'onglet Projets est la page du groupe elle-même). */
export function groupTabHref(groupId: string, tab: GroupTab, filter: ProjectFilter = "en-cours"): string {
  const base = `/groupes/${encodeURIComponent(groupId)}`;
  if (tab === "projets") return filter === "clos" ? `${base}?filtre=clos` : base;
  return `${base}?onglet=${tab}`;
}

/** Nom de l'onglet lu par un lecteur d'écran, avec son compteur : « Membres, 2 demandes ». */
export function tabAccessibleName(label: string, requests: number): string {
  if (label !== "Membres" || requests <= 0) return label;
  return `${label}, ${requests} ${requests === 1 ? "demande" : "demandes"}`;
}

/** Titre du bandeau des demandes : « 1 demande à traiter », « 2 demandes à traiter ». */
export function requestsTitle(count: number): string {
  return `${count} ${count === 1 ? "demande" : "demandes"} à traiter`;
}

// ---------------------------------------------------------------------------
// Tranche 22 : l'onglet Annonces (`liste`) et l'onglet Agenda (`vue`) sont de vraies adresses, choisies côté serveur par LISTE BLANCHE.
// Toute valeur inconnue retombe sur la valeur par défaut, sans erreur ni information en plus.
// ---------------------------------------------------------------------------
export type AnnouncementList = "en-cours" | "archives" | "retirees";
export type AgendaView = "evenements" | "sondages";

export const ANNOUNCEMENT_LISTS: readonly AnnouncementList[] = ["en-cours", "archives", "retirees"];
export const AGENDA_VIEWS: readonly AgendaView[] = ["evenements", "sondages"];

/** « Retirées » n'existe que pour qui peut publier (l'API ne les renvoie qu'à leur auteur et aux administrateurs) ; sinon valeur par défaut. */
export function parseAnnouncementList(value: string | null, canSeeRetired: boolean): AnnouncementList {
  if (value === "archives") return "archives";
  if (value === "retirees" && canSeeRetired) return "retirees";
  return "en-cours";
}

export function parseAgendaView(value: string | null): AgendaView {
  return value === "sondages" ? "sondages" : "evenements";
}

/** `tout=1` (et seulement `1`) déplie la liste : jamais d'autre valeur interprétée. */
export function parseShowAll(value: string | null): boolean {
  return value === "1";
}

export function announcementsHref(groupId: string, list: AnnouncementList = "en-cours", all = false): string {
  const query = new URLSearchParams({ onglet: "annonces" });
  if (list !== "en-cours") query.set("liste", list);
  if (all) query.set("tout", "1");
  return `/groupes/${encodeURIComponent(groupId)}?${query.toString()}`;
}

export function agendaHref(groupId: string, view: AgendaView = "evenements", all = false): string {
  const query = new URLSearchParams({ onglet: "agenda" });
  if (view !== "evenements") query.set("vue", view);
  if (all) query.set("tout", "1");
  return `/groupes/${encodeURIComponent(groupId)}?${query.toString()}`;
}

/** Nombre de lignes montrées avant « Voir les N autres » ; avec `tout=1`, la page de l'API (20) reste la limite. */
export const TAB_ROWS = 5;
export const TAB_ROWS_ALL = 20;

/** Titre de la page d'un onglet : « Annonces · Amis de Montclair · Laccord ». */
export function tabTitle(tabLabel: string, groupName: string): string {
  return groupName ? `${tabLabel} · ${groupName} · Laccord` : `${tabLabel} · Laccord`;
}
