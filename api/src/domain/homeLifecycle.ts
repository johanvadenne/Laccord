import type { AnnouncementLevel, MembershipRole, MembershipStatus } from "./types";

/**
 * Tranche 8 : calcul PUR de l'écran d'accueil (doc/interface-ecran-accueil.md).
 * Le dépôt (`HomeRepository`) lit des « faits » en un nombre constant de
 * requêtes ; tout ce qui suit est déterministe, sans accès base, avec une
 * horloge injectée (`now`) — jamais `new Date()`.
 *
 * Une **action attendue** est dérivée, jamais stockée :
 *  - vote d'intérêt ouvert où l'utilisateur n'a pas voté ;
 *  - vote final ouvert où il n'a pas voté ;
 *  - désignation de responsable en attente de sa réponse ;
 *  - demande d'adhésion à valider (administrateur actif uniquement) ;
 *  - annonce publiée avec confirmation de lecture que l'utilisateur n'a pas encore confirmée (R-1042).
 * Aucun contenu de vote n'entre ici (R-80, R-1623) : seulement des titres de
 * sujets (visibles de tous les membres), des échéances et des compteurs.
 */

export const HOME_TIME_ZONE = "Europe/Paris";

// ---------------------------------------------------------------------------
// Faits lus par le dépôt
// ---------------------------------------------------------------------------

export interface HomeMembershipFact {
  membershipId: string;
  groupId: string;
  groupName: string;
  groupType: string;
  role: MembershipRole;
  /** Statut stocké (la suspension par sanction arrive séparément dans `suspendedGroupIds`). */
  status: MembershipStatus;
  createdAt: Date;
  refuseAt: Date | null;
  refusVuAt: Date | null;
}

export interface HomeSujetActionFact {
  groupId: string;
  sujetId: string;
  projectId: string;
  title: string;
  deadline: Date | null;
}

export interface HomeResponsabiliteFact {
  groupId: string;
  sujetId: string;
  projectId: string;
  title: string;
}

/** Annonce en cours, avec confirmation de lecture, que l'utilisateur (hors auteur) n'a pas encore confirmée. */
export interface HomeAnnouncementFact {
  groupId: string;
  announcementId: string;
  projectId: string | null;
  titre: string;
  niveau: AnnouncementLevel;
}

/** Tranche 10 (R-1058) : événement publié avec date limite de réponse, que l'utilisateur n'a pas encore répondu. */
export interface HomeEventResponseFact {
  groupId: string;
  eventId: string;
  projectId: string | null;
  titre: string;
  /** `repondreAvant` : l'action disparaît à cet instant (échéance == now : fermée). */
  deadline: Date;
}

/** Tranche 11 (R-1097) : sondage en cours que l'utilisateur (hors auteur) n'a pas encore répondu. */
export interface HomePollFact {
  groupId: string;
  pollId: string;
  projectId: string | null;
  question: string;
  /** Fin effective du sondage : l'action disparaît à cet instant (fin == now : fermé). */
  deadline: Date;
}

export interface HomeFacts {
  /** Toutes les adhésions de l'utilisateur, quel que soit leur statut. */
  memberships: HomeMembershipFact[];
  /** Groupes où une sanction de suspension est active à `now`. */
  suspendedGroupIds: string[];
  pins: Array<{ groupId: string; position: number }>;
  /** Notifications non lues par groupe (nouveautés, R-232). */
  unreadByGroup: Array<{ groupId: string; count: number }>;
  /** Dernière notification (lue ou non) de chaque groupe : « dernier événement ». */
  latestNotificationByGroup: Array<{ groupId: string; titre: string; createdAt: Date }>;
  openVoteInteret: HomeSujetActionFact[];
  openVoteFinal: HomeSujetActionFact[];
  pendingResponsabilites: HomeResponsabiliteFact[];
  /** Tranche 9 : annonces à confirmer (R-1042). */
  pendingAnnouncements: HomeAnnouncementFact[];
  /** Tranche 10 : événements à répondre avant leur date limite. */
  pendingEventResponses: HomeEventResponseFact[];
  /** Tranche 10 : propositions d'événement en attente, par groupe où l'utilisateur est administrateur ou modérateur actif. */
  pendingEventProposals: Array<{ groupId: string; count: number }>;
  /** Tranche 11 : sondages à répondre avant leur fin. */
  pendingPolls: HomePollFact[];
  /** Demandes d'adhésion En attente, pour les groupes dont l'utilisateur est administrateur actif. */
  pendingRequestsByGroup: Array<{ groupId: string; count: number }>;
}

// ---------------------------------------------------------------------------
// Sortie
// ---------------------------------------------------------------------------

export type HomeActionKind = "VOTE_FINAL" | "VOTE_INTERET" | "RESPONSABLE" | "ADHESION" | "ANNONCE_LECTURE" | "EVENEMENT_REPONSE" | "EVENEMENT_VALIDATION" | "SONDAGE_REPONSE";

export interface HomeAction {
  kind: HomeActionKind;
  groupId: string;
  sujetId: string | null;
  projectId: string | null;
  title: string;
  deadline: Date | null;
  /** 1 pour un sujet ; le nombre de demandes pour `ADHESION`. */
  count: number;
  /** Tranche 9 : annonce à confirmer ; `urgent` = niveau Urgent (passe devant toute autre action). */
  announcementId?: string | null;
  urgent?: boolean;
  /** Tranche 10 : événement à répondre. */
  eventId?: string | null;
  /** Tranche 11 : sondage à répondre. */
  pollId?: string | null;
}

export type HomeGroupStatus = "ACTIF" | "SUSPENDU" | "EN_ATTENTE" | "REFUSE";

export interface HomeIndicator {
  type: "ACTION" | "NOUVEAUTE" | "AUCUN";
  compte: number;
  /** Texte de la bulle (R-231 : « 99+ » au-delà de 99). */
  affichage: string;
  /** Équivalent texte accessible, jamais porté par la couleur seule. */
  texte: string;
}

export interface HomeInfoLine {
  type: "ACTION" | "EVENEMENT" | "AUCUNE" | "ATTENTE" | "REFUS" | "SUSPENSION";
  texte: string;
  echeance: Date | null;
}

export interface HomeGroupItem {
  groupId: string;
  name: string;
  type: string;
  role: MembershipRole;
  status: HomeGroupStatus;
  epingle: boolean;
  positionEpingle: number | null;
  nouveautes: number;
  actionsAttendues: number;
  indicateur: HomeIndicator;
  ligneInfo: HomeInfoLine;
  derniereActiviteAt: Date | null;
}

// ---------------------------------------------------------------------------
// Texte des échéances
// ---------------------------------------------------------------------------

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: HOME_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const longDateFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: HOME_TIME_ZONE, day: "numeric", month: "long" });

/** Numéro de jour calendaire (à Paris) : deux instants du même jour local donnent le même numéro. */
function calendarDay(date: Date): number {
  const [year, month, day] = dayFormatter.format(date).split("-").map(Number);
  return Math.floor(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) / 86_400_000);
}

/**
 * « se termine aujourd'hui / demain / dans N jours (jusqu'à 7) / le 30 octobre ».
 * Basé sur les jours calendaires à Paris (pas sur des tranches de 24 h) pour
 * que « demain » soit toujours le lendemain tel que le lit l'habitant.
 */
export function describeDeadline(deadline: Date, now: Date): string {
  const days = calendarDay(deadline) - calendarDay(now);
  if (days <= 0) return "se termine aujourd'hui";
  if (days === 1) return "se termine demain";
  if (days <= 7) return `se termine dans ${days} jours`;
  return `se termine le ${longDateFormatter.format(deadline)}`;
}

// ---------------------------------------------------------------------------
// Indicateurs (R-230, R-231)
// ---------------------------------------------------------------------------

function bubbleText(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/**
 * R-230 : un groupe avec actions ET nouveautés n'affiche que l'indicateur
 * d'action. R-231 : « 99+ » au-delà de 99 (le texte accessible garde le
 * nombre exact).
 */
export function buildIndicator(actions: number, nouveautes: number): HomeIndicator {
  if (actions > 0) {
    return {
      type: "ACTION",
      compte: actions,
      affichage: bubbleText(actions),
      texte: actions === 1 ? "1 action attendue" : `${actions} actions attendues`,
    };
  }
  if (nouveautes > 0) {
    return {
      type: "NOUVEAUTE",
      compte: nouveautes,
      affichage: bubbleText(nouveautes),
      texte: nouveautes === 1 ? "1 nouveauté" : `${nouveautes} nouveautés`,
    };
  }
  return { type: "AUCUN", compte: 0, affichage: "", texte: "" };
}

// ---------------------------------------------------------------------------
// Actions attendues
// ---------------------------------------------------------------------------

const KIND_PRIORITY: Record<HomeActionKind, number> = { VOTE_FINAL: 0, VOTE_INTERET: 1, RESPONSABLE: 2, ADHESION: 3, ANNONCE_LECTURE: 4, EVENEMENT_REPONSE: 5, EVENEMENT_VALIDATION: 6, SONDAGE_REPONSE: 7 };

/** R-211 : la plus urgente d'abord (échéance la plus proche ; sans échéance en dernier ; puis type, puis titre). */
export function compareActionsByUrgency(a: HomeAction, b: HomeAction): number {
  // Une annonce urgente non confirmée passe devant toute autre action.
  if (Boolean(a.urgent) !== Boolean(b.urgent)) return a.urgent ? -1 : 1;
  const aTime = a.deadline ? a.deadline.getTime() : Number.POSITIVE_INFINITY;
  const bTime = b.deadline ? b.deadline.getTime() : Number.POSITIVE_INFINITY;
  if (aTime !== bTime) return aTime < bTime ? -1 : 1;
  if (a.kind !== b.kind) return KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
  return a.title.localeCompare(b.title, "fr");
}

/** Une échéance passée n'est plus une action attendue (R-233). */
function isStillOpen(deadline: Date | null, now: Date): boolean {
  return deadline === null || deadline.getTime() > now.getTime();
}

/**
 * Toutes les actions attendues d'un utilisateur, groupées par groupe. Les
 * groupes où il n'est pas membre actif (en attente, suspendu, refusé…) n'en
 * reçoivent jamais : il ne peut pas y agir.
 */
export function deriveActions(facts: HomeFacts, now: Date): Map<string, HomeAction[]> {
  const actionable = new Set<string>();
  const adminGroups = new Set<string>();
  const managerGroups = new Set<string>();
  const suspended = new Set(facts.suspendedGroupIds);
  for (const m of facts.memberships) {
    if (m.status === "ACTIF" && !suspended.has(m.groupId)) {
      actionable.add(m.groupId);
      if (m.role === "ADMINISTRATEUR") adminGroups.add(m.groupId);
      if (m.role === "ADMINISTRATEUR" || m.role === "MODERATEUR") managerGroups.add(m.groupId);
    }
  }

  const byGroup = new Map<string, HomeAction[]>();
  const push = (action: HomeAction) => {
    if (!actionable.has(action.groupId)) return;
    const list = byGroup.get(action.groupId) ?? [];
    list.push(action);
    byGroup.set(action.groupId, list);
  };

  for (const f of facts.openVoteFinal) {
    if (isStillOpen(f.deadline, now)) {
      push({ kind: "VOTE_FINAL", groupId: f.groupId, sujetId: f.sujetId, projectId: f.projectId, title: f.title, deadline: f.deadline, count: 1 });
    }
  }
  for (const f of facts.openVoteInteret) {
    if (isStillOpen(f.deadline, now)) {
      push({ kind: "VOTE_INTERET", groupId: f.groupId, sujetId: f.sujetId, projectId: f.projectId, title: f.title, deadline: f.deadline, count: 1 });
    }
  }
  for (const f of facts.pendingResponsabilites) {
    push({ kind: "RESPONSABLE", groupId: f.groupId, sujetId: f.sujetId, projectId: f.projectId, title: f.title, deadline: null, count: 1 });
  }
  for (const f of facts.pendingRequestsByGroup) {
    if (f.count > 0 && adminGroups.has(f.groupId)) {
      push({ kind: "ADHESION", groupId: f.groupId, sujetId: null, projectId: null, title: "", deadline: null, count: f.count });
    }
  }

  for (const f of facts.pendingAnnouncements) {
    push({
      kind: "ANNONCE_LECTURE",
      groupId: f.groupId,
      sujetId: null,
      projectId: f.projectId,
      title: f.titre,
      deadline: null,
      count: 1,
      announcementId: f.announcementId,
      urgent: f.niveau === "URGENT",
    });
  }

  // Tranche 10 : événement avec date limite de réponse non répondu (R-1058), tant que la date limite n'est pas atteinte.
  for (const f of facts.pendingEventResponses) {
    if (!isStillOpen(f.deadline, now)) continue;
    push({ kind: "EVENEMENT_REPONSE", groupId: f.groupId, sujetId: null, projectId: f.projectId, title: f.titre, deadline: f.deadline, count: 1, eventId: f.eventId });
  }
  // Propositions à valider : une action pour les administrateurs et modérateurs actifs (R-1088).
  for (const f of facts.pendingEventProposals) {
    if (f.count > 0 && managerGroups.has(f.groupId)) {
      push({ kind: "EVENEMENT_VALIDATION", groupId: f.groupId, sujetId: null, projectId: null, title: "", deadline: null, count: f.count });
    }
  }

  // Tranche 11 (R-1097) : sondage en cours non répondu, tant que sa fin n'est pas atteinte.
  for (const f of facts.pendingPolls) {
    if (!isStillOpen(f.deadline, now)) continue;
    push({ kind: "SONDAGE_REPONSE", groupId: f.groupId, sujetId: null, projectId: f.projectId, title: f.question, deadline: f.deadline, count: 1, pollId: f.pollId });
  }

  for (const list of byGroup.values()) list.sort(compareActionsByUrgency);
  return byGroup;
}

/** Texte de la ligne d'information pour une action (exemples de la section 3 de la fiche). */
export function describeAction(action: HomeAction, now: Date): string {
  switch (action.kind) {
    case "VOTE_FINAL":
      return action.deadline
        ? `Vote : ${action.title}, ${describeDeadline(action.deadline, now)}`
        : `Vote : ${action.title}`;
    case "VOTE_INTERET":
      return `Votre avis : faut-il débattre de ${action.title} ?`;
    case "RESPONSABLE":
      return `Vous êtes proposé comme responsable : ${action.title}`;
    case "ANNONCE_LECTURE":
      return action.urgent ? `Annonce urgente : ${action.title}` : `Annonce à lire et confirmer : ${action.title}`;
    case "EVENEMENT_REPONSE":
      return action.deadline ? `Événement : répondez à « ${action.title} », ${describeDeadline(action.deadline, now)}` : `Événement : répondez à « ${action.title} »`;
    case "SONDAGE_REPONSE":
      return action.deadline ? `Sondage : répondez à « ${action.title} », ${describeDeadline(action.deadline, now)}` : `Sondage : répondez à « ${action.title} »`;
    case "EVENEMENT_VALIDATION":
      return action.count === 1 ? "1 événement proposé à valider" : `${action.count} événements proposés à valider`;
    case "ADHESION":
      return action.count === 1 ? "1 demande d'adhésion à valider" : `${action.count} demandes d'adhésion à valider`;
  }
}

/** Actions attendues d'un groupe regroupées par projet (page du groupe) ; les demandes d'adhésion n'appartiennent à aucun projet. */
export function groupActionsByProject(actions: HomeAction[]): Map<string, HomeAction[]> {
  const byProject = new Map<string, HomeAction[]>();
  for (const action of actions) {
    if (!action.projectId) continue;
    const list = byProject.get(action.projectId) ?? [];
    list.push(action);
    byProject.set(action.projectId, list);
  }
  return byProject;
}

export function totalActions(actions: HomeAction[]): number {
  return actions.reduce((sum, a) => sum + a.count, 0);
}

// ---------------------------------------------------------------------------
// Écran d'accueil
// ---------------------------------------------------------------------------

function displayStatus(m: HomeMembershipFact, suspended: Set<string>): HomeGroupStatus | null {
  if (m.status === "ACTIF") return suspended.has(m.groupId) ? "SUSPENDU" : "ACTIF";
  if (m.status === "SUSPENDU") return "SUSPENDU";
  if (m.status === "EN_ATTENTE") return "EN_ATTENTE";
  // Demande refusée : un seul message, puis le bloc disparaît (fiche, section 8).
  if (m.status === "PARTI" && m.refuseAt && !m.refusVuAt) return "REFUSE";
  return null;
}

/**
 * Construit la liste triée des groupes de l'accueil. Ordre (fiche, section 4) :
 *  1. épinglés, dans l'ordre choisi ;
 *  2. groupes avec une action attendue, du plus urgent au moins urgent ;
 *  3. autres groupes, par activité la plus récente ;
 *  puis (hors tri de la fiche) les demandes en attente, puis les refus à acquitter.
 */
export function computeHome(facts: HomeFacts, now: Date): HomeGroupItem[] {
  const suspended = new Set(facts.suspendedGroupIds);
  const pinPosition = new Map(facts.pins.map((p) => [p.groupId, p.position]));
  const unread = new Map(facts.unreadByGroup.map((u) => [u.groupId, u.count]));
  const latest = new Map(facts.latestNotificationByGroup.map((n) => [n.groupId, n]));
  const actionsByGroup = deriveActions(facts, now);

  interface Row {
    item: HomeGroupItem;
    urgency: Date | null;
    hasAction: boolean;
  }
  const rows: Row[] = [];

  for (const m of facts.memberships) {
    const status = displayStatus(m, suspended);
    if (status === null) continue;
    const latestEvent = latest.get(m.groupId);
    const base = {
      groupId: m.groupId,
      name: m.groupName,
      type: m.groupType,
      role: m.role,
      status,
      derniereActiviteAt: latestEvent?.createdAt ?? m.createdAt,
    } as const;

    if (status === "EN_ATTENTE" || status === "REFUSE" || status === "SUSPENDU") {
      const ligneInfo: HomeInfoLine =
        status === "EN_ATTENTE"
          ? { type: "ATTENTE", texte: "En attente de validation par l'administrateur", echeance: null }
          : status === "REFUSE"
            ? { type: "REFUS", texte: "Votre demande d'adhésion à ce groupe a été refusée.", echeance: null }
            : { type: "SUSPENSION", texte: "Votre participation est suspendue pour le moment.", echeance: null };
      // SEC-6 : un membre suspendu ne peut ni marquer des nouveautés lues (403 côté API) ni épingler ;
      // on n'affiche donc ni indicateur de nouveautés (non actionnable) ni épingle pour son bloc.
      rows.push({
        item: {
          ...base,
          epingle: false,
          positionEpingle: null,
          nouveautes: 0,
          actionsAttendues: 0,
          indicateur: buildIndicator(0, 0),
          ligneInfo,
          derniereActiviteAt: status === "EN_ATTENTE" || status === "REFUSE" ? m.createdAt : base.derniereActiviteAt,
        },
        urgency: null,
        hasAction: false,
      });
      continue;
    }

    const actions = actionsByGroup.get(m.groupId) ?? [];
    const top = actions[0];
    const nouveautes = unread.get(m.groupId) ?? 0;
    const actionsAttendues = totalActions(actions);
    const ligneInfo: HomeInfoLine = top
      ? { type: "ACTION", texte: describeAction(top, now), echeance: top.deadline }
      : latestEvent
        ? { type: "EVENEMENT", texte: latestEvent.titre, echeance: null }
        : { type: "AUCUNE", texte: "Aucune nouveauté", echeance: null };
    const position = pinPosition.get(m.groupId);
    rows.push({
      item: {
        ...base,
        epingle: position !== undefined,
        positionEpingle: position ?? null,
        nouveautes,
        actionsAttendues,
        indicateur: buildIndicator(actionsAttendues, nouveautes),
        ligneInfo,
      },
      urgency: top?.deadline ?? null,
      hasAction: actions.length > 0,
    });
  }

  const tier = (row: Row): number => {
    if (row.item.status === "EN_ATTENTE") return 3;
    if (row.item.status === "REFUSE") return 4;
    if (row.item.epingle) return 0;
    if (row.hasAction) return 1;
    return 2;
  };

  rows.sort((a, b) => {
    const ta = tier(a);
    const tb = tier(b);
    if (ta !== tb) return ta - tb;
    if (ta === 0) return (a.item.positionEpingle ?? 0) - (b.item.positionEpingle ?? 0);
    if (ta === 1) {
      const au = a.urgency ? a.urgency.getTime() : Number.POSITIVE_INFINITY;
      const bu = b.urgency ? b.urgency.getTime() : Number.POSITIVE_INFINITY;
      if (au !== bu) return au < bu ? -1 : 1;
      return a.item.name.localeCompare(b.item.name, "fr");
    }
    const aAct = a.item.derniereActiviteAt?.getTime() ?? 0;
    const bAct = b.item.derniereActiviteAt?.getTime() ?? 0;
    if (aAct !== bAct) return bAct - aAct;
    return a.item.name.localeCompare(b.item.name, "fr");
  });

  return rows.map((r) => r.item);
}
