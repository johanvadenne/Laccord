import {
  compareActionsByUrgency,
  computeHome,
  deriveActions,
  describeAction,
  type HomeAction,
  type HomeActionKind,
  type HomeFacts,
} from "./homeLifecycle";

/**
 * Tranche 18 : liste transversale « À faire maintenant » (GET /accueil/a-faire).
 *
 * Fonction PURE (aucun accès base, horloge injectée) : elle réutilise
 * `deriveActions` et `computeHome` de l'accueil, donc la liste ne peut pas
 * contredire la pastille (`total` = somme des `actionsAttendues`). Aucun
 * contenu de vote n'y figure (R-80, R-1623) : titres de sujets, échéances et
 * compteurs seulement. Les groupes où la personne n'est pas membre actif non
 * suspendu n'apparaissent jamais (règle de `deriveActions`).
 */

export interface TodoAction {
  /** Stable : type + objet ciblé (groupe pour les actions agrégées). */
  id: string;
  kind: HomeActionKind;
  groupId: string;
  groupName: string;
  projectId: string | null;
  /** Rempli par le service (une lecture pour tous les projets). */
  projectName: string | null;
  sujetId: string | null;
  announcementId: string | null;
  eventId: string | null;
  pollId: string | null;
  title: string;
  libelle: string;
  echeance: Date | null;
  count: number;
  /** Annonce de niveau Urgent à confirmer (passe devant toute autre action). */
  urgent: boolean;
}

export interface TodoNouveaute {
  groupId: string;
  groupName: string;
  count: number;
}

export interface TodoList {
  actions: TodoAction[];
  total: number;
  nouveautes: TodoNouveaute[];
}

/** Identifiant stable d'une action : le type et l'objet visé. */
export function todoActionId(action: HomeAction): string {
  switch (action.kind) {
    case "VOTE_FINAL":
    case "VOTE_INTERET":
    case "RESPONSABLE":
      return `${action.kind}:${action.sujetId ?? ""}`;
    case "ANNONCE_LECTURE":
      return `${action.kind}:${action.announcementId ?? ""}`;
    case "EVENEMENT_REPONSE":
      return `${action.kind}:${action.eventId ?? ""}`;
    case "SONDAGE_REPONSE":
      return `${action.kind}:${action.pollId ?? ""}`;
    case "ADHESION":
    case "EVENEMENT_VALIDATION":
      return `${action.kind}:${action.groupId}`;
  }
}

/**
 * Ordre de l'accueil entre groupes : à urgence égale (urgent, échéance, type),
 * les groupes épinglés d'abord puis l'ordre de `computeHome` ; le titre puis
 * l'identifiant départagent en dernier (ordre total, donc déterministe).
 */
function compareTodo(rank: ReadonlyMap<string, number>) {
  return (a: TodoAction, b: TodoAction, rawA: HomeAction, rawB: HomeAction): number => {
    const byUrgency = compareActionsByUrgency({ ...rawA, title: "" }, { ...rawB, title: "" });
    if (byUrgency !== 0) return byUrgency;
    const byGroup = (rank.get(a.groupId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.groupId) ?? Number.MAX_SAFE_INTEGER);
    if (byGroup !== 0) return byGroup;
    const byTitle = a.title.localeCompare(b.title, "fr");
    if (byTitle !== 0) return byTitle;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

export function buildTodoList(facts: HomeFacts, now: Date): TodoList {
  const home = computeHome(facts, now);
  const rank = new Map(home.map((item, index) => [item.groupId, index]));
  const names = new Map(home.map((item) => [item.groupId, item.name]));
  const compare = compareTodo(rank);

  const rows: Array<{ todo: TodoAction; raw: HomeAction }> = [];
  for (const [groupId, list] of deriveActions(facts, now)) {
    for (const raw of list) {
      rows.push({
        raw,
        todo: {
          id: todoActionId(raw),
          kind: raw.kind,
          groupId,
          groupName: names.get(groupId) ?? "",
          projectId: raw.projectId,
          projectName: null,
          sujetId: raw.sujetId,
          announcementId: raw.announcementId ?? null,
          eventId: raw.eventId ?? null,
          pollId: raw.pollId ?? null,
          title: raw.title,
          libelle: describeAction(raw, now),
          echeance: raw.deadline,
          count: raw.count,
          urgent: raw.urgent === true,
        },
      });
    }
  }
  rows.sort((a, b) => compare(a.todo, b.todo, a.raw, b.raw));
  const actions = rows.map((r) => r.todo);

  const nouveautes: TodoNouveaute[] = home
    .filter((item) => item.status === "ACTIF" && item.nouveautes > 0)
    .map((item) => ({ groupId: item.groupId, groupName: item.name, count: item.nouveautes }));

  return { actions, total: actions.reduce((sum, a) => sum + a.count, 0), nouveautes };
}
