import type { RequestEvent } from "@sveltejs/kit";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { LEVELS, validityLabel } from "$lib/announcements";
import { formatDayMonth, formatEventDay, formatEventHour, formatWeekdayNumber, monthKeyOf, monthLabelFor, RESPONSE_LABELS } from "$lib/events";
import { calendarDay } from "$lib/dates";
import { deadlineText } from "$lib/polls";
import { announcementsHref, agendaHref, parseAgendaView, parseAnnouncementList, parseShowAll, TAB_ROWS, TAB_ROWS_ALL, type AgendaView, type AnnouncementList } from "$lib/groupTab";
import type { Chip, Row } from "$lib/tabList";

/**
 * Lectures des onglets Annonces et Agenda de la page du groupe (tranche 22). MÊMES appels d'API que les pages `/annonces`, `/agenda` et
 * `/sondages` ; seuls les champs AFFICHÉS sont renvoyés au navigateur (pas de texte d'annonce, pas de liste de réponses, pas d'adresse
 * e-mail). Les paramètres `liste`, `vue` et `tout` passent par une liste blanche (`groupTab.ts`) : une valeur inconnue donne la valeur
 * par défaut. Les droits restent ceux de l'API.
 */
type Event = RequestEvent;

/** Messages de succès d'une création, par valeur (liste blanche) du paramètre `publie`. */
export const CREATION_MESSAGES = {
  annonce: "Votre annonce est publiée.",
  programmee: "Votre annonce est programmée.",
  evenement: "L'événement est ajouté à l'agenda.",
  proposition: "Votre proposition est envoyée.",
  sondage: "Le sondage est publié.",
} as const;
export type CreationKind = keyof typeof CREATION_MESSAGES;

export function parseCreation(params: URLSearchParams): { message: string; highlightId: string | null } | null {
  const kind = params.get("publie");
  if (!kind || !Object.prototype.hasOwnProperty.call(CREATION_MESSAGES, kind)) return null;
  const id = params.get("nouvelle");
  return { message: CREATION_MESSAGES[kind as CreationKind], highlightId: id && isValidId(id) ? id : null };
}

const LEVEL_CHIP: Record<keyof typeof LEVELS, Chip> = {
  INFORMATION: { label: "Information", icon: "megaphone", tone: "neutral" },
  IMPORTANT: { label: "Important", icon: "alert", tone: "warn" },
  URGENT: { label: "Urgent", icon: "alert", tone: "action" },
};

export interface AnnouncementsTab {
  list: AnnouncementList;
  all: boolean;
  canSeeRetired: boolean;
  rows: Row[];
  total: number;
  hidden: number;
  allHref: string | null;
}

export async function loadAnnouncementsTab(event: Event, groupId: string, canPublish: boolean, highlightId: string | null): Promise<AnnouncementsTab> {
  const params = event.url.searchParams;
  const list = parseAnnouncementList(params.get("liste"), canPublish);
  const all = parseShowAll(params.get("tout"));
  const limit = all ? TAB_ROWS_ALL : TAB_ROWS;
  const result = await api.listAnnouncements(event, groupId, { section: list === "archives" ? "ARCHIVEES" : list === "retirees" ? "RETIREES" : "EN_COURS", limit });
  const rows: Row[] = result.items.slice(0, limit).map((a) => {
    const chips: Chip[] = [LEVEL_CHIP[a.niveau]];
    if (a.readConfirmationRequired && !a.confirmeParMoi && a.statut === "EN_COURS") chips.push({ label: "À confirmer", icon: "alert", tone: "action" });
    return {
      id: a.id,
      title: a.titre,
      meta: validityLabel(a),
      href: `/groupes/${encodeURIComponent(groupId)}/annonces/${encodeURIComponent(a.id)}`,
      chips,
      highlight: a.id === highlightId,
    };
  });
  const hidden = Math.max(0, result.total - rows.length);
  // Au-delà d'une page, la liste complète (filtres, recherche, pagination) reste la page `/annonces` : aucune fonction perdue.
  const allHref = hidden === 0 ? null : all ? `/groupes/${encodeURIComponent(groupId)}/annonces${list === "en-cours" ? "" : `?onglet=${list}`}` : announcementsHref(groupId, list, true);
  return { list, all, canSeeRetired: canPublish, rows, total: result.total, hidden, allHref };
}

export interface AgendaTab {
  view: AgendaView;
  all: boolean;
  rows: Row[];
  total: number;
  hidden: number;
  allHref: string | null;
  /** Vue Sondages : sondages terminés (repliés). */
  finishedRows: Row[];
  finishedTotal: number;
  finishedHidden: number;
}

function eventChips(e: { statutAffiche: string; complet: boolean; maReponse: { reponse: string } | null }, canDecide: boolean): Chip[] {
  const chips: Chip[] = [];
  // Pour qui doit décider, l'en-tête « À valider » le dit déjà : pas de puce en double.
  if (e.statutAffiche === "EN_ATTENTE_VALIDATION") {
    if (!canDecide) chips.push({ label: "En attente de validation", icon: "clock", tone: "action" });
  }
  else if (e.statutAffiche === "ANNULE") chips.push({ label: "Annulé", icon: "x", tone: "warn" });
  else if (e.statutAffiche === "REFUSE") chips.push({ label: "Refusé", icon: "x", tone: "warn" });
  else {
    // Les MÊMES mots que les boutons de réponse de la fiche (« Je viens », « Peut-être », « Je ne viens pas »).
    if (e.maReponse?.reponse === "VIENT") chips.push({ label: RESPONSE_LABELS.VIENT, icon: "circle-check", tone: "ok" });
    else if (e.maReponse?.reponse === "PEUT_ETRE") chips.push({ label: RESPONSE_LABELS.PEUT_ETRE, icon: "info", tone: "neutral" });
    else if (e.maReponse?.reponse === "NE_VIENT_PAS") chips.push({ label: RESPONSE_LABELS.NE_VIENT_PAS, icon: "minus", tone: "neutral" });
    else if (e.maReponse?.reponse === "EN_ATTENTE") chips.push({ label: "Liste d'attente", icon: "clock", tone: "neutral" });
    if (e.complet) chips.push({ label: "Complet", icon: "lock", tone: "warn" });
  }
  return chips;
}

/** Fin d'un sondage en cours, en peu de mots (« Fin dans 6 jours », « Fin le 18 novembre ») ; l'année n'est écrite que si ce n'est pas l'année en cours. */
export function tabDeadline(poll: { endsAt: string }, now: Date): string {
  const days = calendarDay(new Date(poll.endsAt)) - calendarDay(now);
  if (days <= 0) return `Fin aujourd'hui à ${formatEventHour(poll.endsAt)}`;
  if (days === 1) return `Fin demain à ${formatEventHour(poll.endsAt)}`;
  if (days <= 7) return `Fin dans ${days} jours`;
  return `Fin le ${formatDayMonth(poll.endsAt, now)}`;
}

export async function loadAgendaTab(event: Event, groupId: string, canDecide: boolean, highlightId: string | null): Promise<AgendaTab> {
  const params = event.url.searchParams;
  const view = parseAgendaView(params.get("vue"));
  const all = parseShowAll(params.get("tout"));
  const limit = all ? TAB_ROWS_ALL : TAB_ROWS;
  const href = (kind: "evenements" | "sondages", id: string) => `/groupes/${encodeURIComponent(groupId)}/${kind}/${encodeURIComponent(id)}`;
  const empty = { finishedRows: [] as Row[], finishedTotal: 0, finishedHidden: 0 };

  if (view === "sondages") {
    const now = new Date();
    const [running, finished] = await Promise.all([
      api.listPolls(event, groupId, { section: "EN_COURS", limit }),
      api.listPolls(event, groupId, { section: "TERMINES", limit: TAB_ROWS }),
    ]);
    const toRow = (p: (typeof running.items)[number], done: boolean): Row => ({
      id: p.id,
      title: p.question,
      meta: done ? deadlineText(p, now) : tabDeadline(p, now),
      href: href("sondages", p.id),
      chips: done ? [] : [p.aRepondu ? { label: "Répondu", icon: "circle-check", tone: "ok" } : { label: "À répondre", icon: "alert", tone: "action" }],
      highlight: p.id === highlightId,
    });
    const rows = running.items.slice(0, limit).map((p) => toRow(p, false));
    const hidden = Math.max(0, running.total - rows.length);
    return {
      view,
      all,
      rows,
      total: running.total,
      hidden,
      allHref: hidden === 0 ? null : all ? `/groupes/${encodeURIComponent(groupId)}/sondages` : agendaHref(groupId, "sondages", true),
      finishedRows: finished.items.slice(0, TAB_ROWS).map((p) => toRow(p, true)),
      finishedTotal: finished.total,
      finishedHidden: Math.max(0, finished.total - TAB_ROWS),
    };
  }

  const [propositions, upcoming] = await Promise.all([
    api.listEvents(event, groupId, { section: "PROPOSITIONS", limit: TAB_ROWS_ALL }),
    api.listEvents(event, groupId, { section: "A_VENIR", limit }),
  ]);
  const now = new Date();
  // Sous un en-tête de mois, la ligne dit « jeudi 12, 18 h » (le mois est déjà écrit) ; sous « À valider », la date complète.
  const toRow = (e: (typeof upcoming.items)[number], heading: string, monthHeading: boolean): Row => {
    return {
      id: e.id,
      title: e.titre,
      meta: `${monthHeading ? formatWeekdayNumber(e.startsAt) : formatEventDay(e.startsAt, now)}, ${formatEventHour(e.startsAt)}`,
      metaUgc: e.lieu ?? undefined,
      href: href("evenements", e.id),
      chips: eventChips(e, canDecide),
      heading,
      highlight: e.id === highlightId,
    };
  };
  const pending = propositions.items.map((e) => toRow(e, canDecide ? "À valider" : "Vos propositions", false));
  const coming = upcoming.items.map((e) => toRow(e, monthLabelFor(monthKeyOf(e.startsAt), now), true));
  const combined = [...pending, ...coming];
  const rows = combined.slice(0, limit);
  const total = propositions.items.length + upcoming.total;
  const hidden = Math.max(0, total - rows.length);
  return {
    view,
    all,
    rows,
    total,
    hidden,
    allHref: hidden === 0 ? null : all ? `/groupes/${encodeURIComponent(groupId)}/agenda` : agendaHref(groupId, "evenements", true),
    ...empty,
  };
}

/** Utilisé par les tests : les erreurs de l'API (403, 404) d'un onglet deviennent un état « accès refusé » côté page. */
export function isAccessDenied(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 403 || err.status === 404);
}
