import type { HomeInvalidator } from "./homeInvalidation";
import { isActiveAdminOrModerator, isActiveMember } from "./permissions";
import { addToResume, emptyResume, type ProjectResume } from "./projectLifecycle";
import type { GroupRepository, ProjectRepository, SujetRepository } from "./repositories";
import { fail, ok, type Project, type Result } from "./types";

export type ProjectError = "FORBIDDEN" | "INVALID_NAME" | "NOT_FOUND";
export type ProjectClosureError = "FORBIDDEN" | "NOT_FOUND" | "ALREADY_CLOSED" | "NOT_CLOSED";

export interface ProjectOverview {
  project: Project;
  resume: ProjectResume;
}

export interface ProjectService {
  getProject(input: {
    projectId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Project, "FORBIDDEN" | "NOT_FOUND">>;

  createProject(input: {
    groupId: string;
    requestingUserId: string;
    name: string;
    pourquoi?: string | null;
    quoi?: string | null;
    qui?: string | null;
    quand?: string | null;
    now: Date;
  }): Promise<Result<Project, ProjectError>>;

  listProjectsForGroup(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Project[], "FORBIDDEN">>;

  /** Tranche 8 : projets du groupe (en cours et clos) avec leur résumé de sujets, en deux requêtes constantes. */
  listProjectOverviewsForGroup(input: {
    groupId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<ProjectOverview[], "FORBIDDEN">>;

  /** Tranche 8 (R-321) : administrateur ou modérateur actif uniquement. */
  closeProject(input: { projectId: string; requestingUserId: string; now: Date }): Promise<Result<Project, ProjectClosureError>>;

  /** Tranche 8 (R-322) : administrateur ou modérateur actif uniquement. */
  reopenProject(input: { projectId: string; requestingUserId: string; now: Date }): Promise<Result<Project, ProjectClosureError>>;
}

export function createProjectService(deps: {
  groupRepo: GroupRepository;
  projectRepo: ProjectRepository;
  sujetRepo: SujetRepository;
  /** Tranche 8 : optionnel — clore ou rouvrir un projet change les actions attendues de ses membres. */
  homeInvalidator?: HomeInvalidator;
}): ProjectService {
  const { groupRepo, projectRepo, sujetRepo, homeInvalidator } = deps;

  async function requireAdminOrModeratorOfProject(
    projectId: string,
    requestingUserId: string,
    now: Date,
  ): Promise<Result<Project, ProjectClosureError>> {
    const project = await projectRepo.findProjectById(projectId);
    if (!project) return fail("NOT_FOUND", "Projet introuvable.");
    const membership = await groupRepo.findMembership(requestingUserId, project.groupId, now);
    if (!isActiveAdminOrModerator(membership)) {
      return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut clore ou rouvrir un projet.");
    }
    return ok(project);
  }

  return {
    async getProject({ projectId, requestingUserId, now }) {
      const project = await projectRepo.findProjectById(projectId);
      if (!project) return fail("NOT_FOUND", "Projet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, project.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ce projet.");
      }
      return ok(project);
    },

    async createProject({ groupId, requestingUserId, name, pourquoi, quoi, qui, quand, now }) {
      // R-30 : un projet est créé par un administrateur ou un modérateur uniquement.
      const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
      if (!isActiveAdminOrModerator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut créer un projet.");
      }

      const trimmed = name.trim();
      if (trimmed.length === 0) {
        return fail("INVALID_NAME", "Le nom du projet est obligatoire.");
      }

      const project = await projectRepo.createProject({
        groupId,
        name: trimmed,
        pourquoi: pourquoi ?? null,
        quoi: quoi ?? null,
        qui: qui ?? null,
        quand: quand ?? null,
        createdByUserId: requestingUserId,
      });
      return ok(project);
    },

    async listProjectsForGroup({ groupId, requestingUserId, now }) {
      // Accès : toujours tout le groupe dans cette tranche (R-31/R-32 différées).
      const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ses projets.");
      }
      const projects = await projectRepo.listProjectsForGroup(groupId);
      return ok(projects);
    },

    async listProjectOverviewsForGroup({ groupId, requestingUserId, now }) {
      const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter ses projets.");
      }
      const [projects, counts] = await Promise.all([
        projectRepo.listProjectsForGroup(groupId),
        sujetRepo.countSujetsByProjectAndStatus(groupId),
      ]);
      const resumes = new Map<string, ProjectResume>();
      for (const row of counts) {
        const resume = resumes.get(row.projectId) ?? emptyResume();
        addToResume(resume, row.status, row.count);
        resumes.set(row.projectId, resume);
      }
      return ok(projects.map((project) => ({ project, resume: resumes.get(project.id) ?? emptyResume() })));
    },

    async closeProject({ projectId, requestingUserId, now }) {
      const allowed = await requireAdminOrModeratorOfProject(projectId, requestingUserId, now);
      if (!allowed.ok) return allowed;
      const closed = await projectRepo.closeProjectIfOpen(projectId, requestingUserId, now);
      if (!closed) return fail("ALREADY_CLOSED", "Ce projet est déjà clos.");
      await homeInvalidator?.invalidate({ groupId: closed.groupId });
      return ok(closed);
    },

    async reopenProject({ projectId, requestingUserId, now }) {
      const allowed = await requireAdminOrModeratorOfProject(projectId, requestingUserId, now);
      if (!allowed.ok) return allowed;
      const reopened = await projectRepo.reopenProjectIfClosed(projectId);
      if (!reopened) return fail("NOT_CLOSED", "Ce projet n'est pas clos.");
      await homeInvalidator?.invalidate({ groupId: reopened.groupId });
      return ok(reopened);
    },
  };
}
