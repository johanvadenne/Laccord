import {
  computeHome,
  deriveActions,
  describeAction,
  groupActionsByProject,
  totalActions,
  type HomeGroupItem,
} from "./homeLifecycle";
import { buildTodoList, type TodoList } from "./todoList";
import { isActiveMember, isProjectClosed } from "./permissions";
import type { GroupRepository, HomeRepository, ProjectRepository } from "./repositories";
import { fail, ok, type Result } from "./types";

/** Une action attendue dans un projet (carte « À faire pour vous »). */
export interface ProjectAction {
  kind: "VOTE_FINAL" | "VOTE_INTERET" | "RESPONSABLE";
  sujetId: string;
  title: string;
  libelle: string;
  /** Bouton d'action de la fiche (section 4) : « Voter », « Donner mon avis », « Voir et accepter ». */
  bouton: string;
  echeance: Date | null;
}

const ACTION_BUTTONS = {
  VOTE_FINAL: "Voter",
  VOTE_INTERET: "Donner mon avis",
  RESPONSABLE: "Voir et accepter",
} as const;

/** Résumé des actions attendues d'un projet, pour sa carte dans la page du groupe. */
export interface ProjectActionSummary {
  actionsAttendues: number;
  /** Texte de l'action la plus urgente du projet, `null` s'il n'y en a pas. */
  ligneAction: string | null;
}

export interface HomeService {
  /** L'écran d'accueil de l'utilisateur : ses groupes uniquement, triés (R-220), indicateurs R-230/R-231. */
  getHome(input: { userId: string; now: Date }): Promise<HomeGroupItem[]>;

  /**
   * Tranche 18 : liste transversale « À faire maintenant » (toutes les actions, tous groupes actifs), triée.
   * Deux lectures au plus : les faits de l'accueil, puis les noms des projets cités.
   */
  getTodo(input: { userId: string; now: Date }): Promise<TodoList>;

  /** « À faire pour vous » : actions de l'utilisateur dans un projet, la plus urgente d'abord. Vide pour un projet clos. */
  getProjectActions(input: {
    projectId: string;
    userId: string;
    now: Date;
  }): Promise<Result<ProjectAction[], "FORBIDDEN" | "NOT_FOUND">>;

  /** Actions attendues de l'utilisateur dans un groupe, par projet (carte projet). Réservé aux membres actifs. */
  getProjectActionSummaries(input: {
    groupId: string;
    userId: string;
    now: Date;
  }): Promise<Result<Map<string, ProjectActionSummary>, "FORBIDDEN">>;
}

export function createHomeService(deps: {
  homeRepo: HomeRepository;
  groupRepo: GroupRepository;
  projectRepo: ProjectRepository;
}): HomeService {
  const { homeRepo, groupRepo, projectRepo } = deps;

  /** Actions d'un utilisateur dans un groupe (mêmes règles que l'accueil : échéances passées ignorées, etc.). */
  async function actionsInGroup(userId: string, groupId: string, membership: NonNullable<Awaited<ReturnType<GroupRepository["findMembership"]>>>, now: Date) {
    const actionFacts = await homeRepo.loadGroupActionFacts(userId, groupId, now);
    return (
      deriveActions(
        {
          memberships: [
            {
              membershipId: membership.id,
              groupId,
              groupName: "",
              groupType: "",
              role: membership.role,
              status: "ACTIF",
              createdAt: membership.createdAt,
              refuseAt: null,
              refusVuAt: null,
            },
          ],
          suspendedGroupIds: [],
          pins: [],
          unreadByGroup: [],
          latestNotificationByGroup: [],
          pendingRequestsByGroup: [],
          ...actionFacts,
        },
        now,
      ).get(groupId) ?? []
    );
  }

  return {
    async getHome({ userId, now }) {
      const facts = await homeRepo.loadHomeFacts(userId, now);
      return computeHome(facts, now);
    },

    async getTodo({ userId, now }) {
      const facts = await homeRepo.loadHomeFacts(userId, now);
      const todo = buildTodoList(facts, now);
      const projectIds = todo.actions.flatMap((a) => (a.projectId ? [a.projectId] : []));
      const names = await homeRepo.loadProjectNames(projectIds);
      return { ...todo, actions: todo.actions.map((a) => ({ ...a, projectName: a.projectId ? (names.get(a.projectId) ?? null) : null })) };
    },

    async getProjectActions({ projectId, userId, now }) {
      const project = await projectRepo.findProjectById(projectId);
      if (!project) return fail("NOT_FOUND", "Projet introuvable.");
      const membership = await groupRepo.findMembership(userId, project.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ce projet.");
      }
      if (isProjectClosed(project)) return ok([]);
      const actions = await actionsInGroup(userId, project.groupId, membership, now);
      const inProject = groupActionsByProject(actions).get(projectId) ?? [];
      const result: ProjectAction[] = [];
      for (const action of inProject) {
        if (action.kind === "ADHESION" || action.kind === "ANNONCE_LECTURE" || action.kind === "EVENEMENT_REPONSE" || action.kind === "EVENEMENT_VALIDATION" || action.kind === "SONDAGE_REPONSE" || action.sujetId === null) continue;
        result.push({
          kind: action.kind,
          sujetId: action.sujetId,
          title: action.title,
          libelle: describeAction(action, now),
          bouton: ACTION_BUTTONS[action.kind],
          echeance: action.deadline,
        });
      }
      return ok(result);
    },

    async getProjectActionSummaries({ groupId, userId, now }) {
      const membership = await groupRepo.findMembership(userId, groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ses projets.");
      }
      const actions = await actionsInGroup(userId, groupId, membership, now);
      const summaries = new Map<string, ProjectActionSummary>();
      for (const [projectId, list] of groupActionsByProject(actions)) {
        const top = list[0];
        summaries.set(projectId, {
          actionsAttendues: totalActions(list),
          ligneAction: top ? describeAction(top, now) : null,
        });
      }
      return ok(summaries);
    },
  };
}
