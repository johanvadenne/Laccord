import type { TodoActionDto } from "@laccord/api/contract";

/**
 * Présentation de la liste « À faire maintenant » (tranche 18) : libellés, icônes, cibles des boutons, phrases d'échéance et fusion en
 * direct (R-222). Aucune logique de droit ici : le serveur décide de ce qui est listé ; ces fonctions ne font que le dire en français.
 */
export type TodoKind = TodoActionDto["kind"];
export type TodoIcon = "vote" | "calendar" | "message" | "chart" | "megaphone" | "user-check" | "calendar-check" | "clipboard-check";

export const KIND_META: Record<TodoKind, { label: string; icon: TodoIcon }> = {
  VOTE_FINAL: { label: "Vote final", icon: "vote" },
  VOTE_INTERET: { label: "Votre avis", icon: "message" },
  RESPONSABLE: { label: "Tâche à accepter", icon: "clipboard-check" },
  ADHESION: { label: "Demandes", icon: "user-check" },
  ANNONCE_LECTURE: { label: "À confirmer", icon: "megaphone" },
  EVENEMENT_REPONSE: { label: "Événement", icon: "calendar" },
  EVENEMENT_VALIDATION: { label: "À valider", icon: "calendar-check" },
  SONDAGE_REPONSE: { label: "Sondage", icon: "chart" },
};

export function kindLabel(action: Pick<TodoActionDto, "kind" | "urgent">): string {
  if (action.kind === "ANNONCE_LECTURE" && action.urgent) return "Annonce urgente";
  return KIND_META[action.kind].label;
}

/** Titre de la carte : le texte du membre tel quel, ou une phrase pour les actions agrégées (le serveur n'envoie alors pas de titre). */
export function cardTitle(action: Pick<TodoActionDto, "kind" | "title" | "count">): string {
  if (action.kind === "ADHESION") return action.count === 1 ? "Une demande d'adhésion" : `${action.count} demandes d'adhésion`;
  if (action.kind === "EVENEMENT_VALIDATION") return action.count === 1 ? "Un événement proposé" : `${action.count} événements proposés`;
  return action.title;
}

/** Contexte : « Projet · Groupe », ou le groupe seul. */
export function cardContext(action: Pick<TodoActionDto, "projectName" | "groupName">): string {
  return [action.projectName, action.groupName].filter((part): part is string => !!part).join(" · ");
}

/** Lien du bouton principal (ou du lien « Répondre » de repli). Jamais de segment nul ni non encodé : à défaut d'identifiant, repli sur une page sûre du groupe, ou `null` (le bouton est alors masqué). */
export function primaryHref(action: TodoActionDto): string | null {
  const seg = (v: string | null): string | null => (v ? encodeURIComponent(v) : null);
  const g = seg(action.groupId);
  const s = seg(action.sujetId);
  switch (action.kind) {
    case "VOTE_FINAL":
      return s ? `/sujets/${s}/vote-final` : null;
    case "VOTE_INTERET":
      return s ? `/sujets/${s}` : null;
    case "RESPONSABLE":
      return s ? `/sujets/${s}/realisation` : null;
    case "ADHESION":
      return g ? `/groupes/${g}/membres` : null;
    case "ANNONCE_LECTURE": {
      const a = seg(action.announcementId);
      return g && a ? `/groupes/${g}/annonces/${a}` : g ? `/groupes/${g}` : null;
    }
    case "EVENEMENT_REPONSE": {
      const e = seg(action.eventId);
      return g && e ? `/groupes/${g}/evenements/${e}` : g ? `/groupes/${g}/agenda` : null;
    }
    case "EVENEMENT_VALIDATION":
      return g ? `/groupes/${g}/agenda` : null;
    case "SONDAGE_REPONSE": {
      const q = seg(action.pollId);
      return g && q ? `/groupes/${g}/sondages/${q}` : g ? `/groupes/${g}/sondages` : null;
    }
  }
}

/** Libellé du bouton principal (4 mots au plus). Les types « Je viens » et « J'ai lu » sont des formulaires, gérés par la page. */
export function primaryLabel(kind: TodoKind): string {
  switch (kind) {
    case "VOTE_FINAL":
      return "Voter";
    case "VOTE_INTERET":
      return "Donner mon avis";
    case "RESPONSABLE":
      return "Voir et accepter";
    case "ADHESION":
      return "Voir les demandes";
    case "ANNONCE_LECTURE":
      return "J'ai lu";
    case "EVENEMENT_REPONSE":
      return "Je viens";
    case "EVENEMENT_VALIDATION":
      return "Voir les propositions";
    case "SONDAGE_REPONSE":
      return "Répondre";
  }
}

/** Partie du nom du bouton lue en plus (« Voter : fermer la rue »), invisible à l'écran. */
export function accessibleSuffix(action: Pick<TodoActionDto, "kind" | "title">): string {
  if (action.kind === "ADHESION" || action.kind === "EVENEMENT_VALIDATION") return "";
  return action.title;
}

const TIME_ZONE = "Europe/Paris";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, weekday: "long" });
const dateFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric", month: "long" });
const hourFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, hour: "numeric", hour12: false });
const minuteFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, minute: "numeric" });

function calendarDay(date: Date): number {
  const [y, m, d] = dayKey.format(date).split("-").map(Number);
  return Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/** « 18 h » ou « 18 h 30 » (heure de Paris). */
export function timeText(date: Date): string {
  const hour = Number.parseInt(hourFmt.format(date), 10);
  const minute = Number.parseInt(minuteFmt.format(date), 10);
  return minute === 0 ? `${hour} h` : `${hour} h ${String(minute).padStart(2, "0")}`;
}

/** « aujourd'hui », « demain », « jeudi » (dans la semaine) ou « le 15 novembre ». */
export function dayText(date: Date, now: Date): string {
  const diff = calendarDay(date) - calendarDay(now);
  if (diff <= 0) return "aujourd'hui";
  if (diff === 1) return "demain";
  if (diff <= 6) return weekdayFmt.format(date);
  return `le ${dateFmt.format(date)}`;
}

const shortDate = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric", month: "short" });

/**
 * Échéance COURTE affichée sur la carte : « Aujourd'hui, 18 h », « Demain, 18 h », « Jusqu'à jeudi », « Jusqu'au 12 nov. »
 * (l'heure n'est donnée que pour aujourd'hui et demain). La phrase complète reste lue par les lecteurs d'écran (`whenFullText`).
 */
export function whenText(action: TodoActionDto, now: Date): string | null {
  const full = whenFullText(action, now);
  if (full === null) return null;
  const deadline = action.echeance ? new Date(action.echeance) : null;
  if (!deadline) return full;
  const diff = calendarDay(deadline) - calendarDay(now);
  if (action.kind === "EVENEMENT_REPONSE") {
    if (diff <= 0) return `Avant ${timeText(deadline)}`;
    if (diff === 1) return `Avant demain, ${timeText(deadline)}`;
    return diff <= 6 ? `Avant ${weekdayFmt.format(deadline)}` : `Avant le ${shortDate.format(deadline)}`;
  }
  if (diff <= 0) return `Aujourd'hui, ${timeText(deadline)}`;
  if (diff === 1) return `Demain, ${timeText(deadline)}`;
  return diff <= 6 ? `Jusqu'à ${weekdayFmt.format(deadline)}` : `Jusqu'au ${shortDate.format(deadline)}`;
}

/** Phrase complète (lue par les lecteurs d'écran) : « Se termine demain à 18 h ». `now` est l'instant de la réponse du serveur. */
export function whenFullText(action: TodoActionDto, now: Date): string | null {
  const deadline = action.echeance ? new Date(action.echeance) : null;
  switch (action.kind) {
    case "VOTE_FINAL":
    case "VOTE_INTERET":
    case "SONDAGE_REPONSE":
      return deadline ? `Se termine ${dayText(deadline, now)} à ${timeText(deadline)}` : null;
    case "EVENEMENT_REPONSE": {
      if (!deadline) return null;
      const day = dayText(deadline, now);
      return day === "aujourd'hui" ? `Répondez avant ${timeText(deadline)}` : `Répondez avant ${day} à ${timeText(deadline)}`;
    }
    // Le type (« Tâche à accepter », « À confirmer ») dit déjà ce qu'on attend : pas de second texte (barème de mots).
    case "RESPONSABLE":
    case "ANNONCE_LECTURE":
      return null;
    case "ADHESION":
    case "EVENEMENT_VALIDATION":
      return "À valider";
  }
}

/** « Une chose vous attend. » / « 5 choses vous attendent. » / « Rien ne vous attend pour le moment. » */
export function summaryText(total: number): string {
  if (total <= 0) return "Rien ne vous attend pour le moment.";
  if (total === 1) return "Une chose vous attend.";
  return `${total} choses vous attendent.`;
}

/** Prénom pour « Bonjour {prénom} » : premier mot du nom d'affichage, ou rien. */
export function greetingName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

export interface TodoMergeResult {
  /** Cartes affichées : l'ordre actuel est conservé, le contenu est celui des données fraîches. */
  items: TodoActionDto[];
  /** `true` si la liste (ajout, retrait) ou son ordre diffère des données fraîches : à appliquer au retour sur l'écran ou sur demande. */
  listChanged: boolean;
}

/**
 * R-222 pour la liste « À faire » : une carte ne bouge jamais sous le doigt. Le contenu d'une carte déjà affichée est remplacé tout de suite ;
 * l'ajout, le retrait et le réordonnancement attendent le retour sur l'écran ou l'action « Actualiser la liste ».
 */
export function mergeTodoUpdate(current: TodoActionDto[], fresh: TodoActionDto[]): TodoMergeResult {
  const freshById = new Map(fresh.map((a) => [a.id, a]));
  const items = current.map((a) => freshById.get(a.id) ?? a);
  const sameMembers = current.length === fresh.length && current.every((a) => freshById.has(a.id));
  const sameOrder = sameMembers && current.every((a, index) => fresh[index]?.id === a.id);
  return { items, listChanged: !sameOrder };
}

export function sameTodo(a: TodoActionDto, b: TodoActionDto): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.libelle === b.libelle &&
    a.echeance === b.echeance &&
    a.count === b.count &&
    a.groupName === b.groupName &&
    a.projectName === b.projectName &&
    a.urgent === b.urgent
  );
}

/** Faut-il annoncer « Liste mise à jour » ? Seulement si ce qu'on voit a changé. */
export function hasVisibleTodoChange(before: TodoActionDto[], after: TodoActionDto[]): boolean {
  if (before.length !== after.length) return true;
  return before.some((a, index) => {
    const next = after[index];
    return !next || !sameTodo(a, next);
  });
}

/**
 * Course : un instantané plus ancien que celui DÉJÀ AFFICHÉ (état local, pas la donnée initiale du serveur) est ignoré.
 * `currentGeneratedAt` est l'instant de l'instantané affiché ; `freshGeneratedAt` celui de la réponse reçue.
 */
export function isStaleSnapshot(freshGeneratedAt: string, currentGeneratedAt: string | null, fallbackNow: number = Date.now()): boolean {
  const fresh = Date.parse(freshGeneratedAt);
  const current = currentGeneratedAt ? Date.parse(currentGeneratedAt) : 0;
  return (Number.isNaN(fresh) ? fallbackNow : fresh) < (Number.isNaN(current) ? 0 : current);
}
