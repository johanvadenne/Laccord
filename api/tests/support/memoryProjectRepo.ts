import { randomUUID } from "node:crypto";
import type { ProjectRepository } from "../../src/domain/repositories";
import type { Project } from "../../src/domain/types";

export class MemoryProjectRepo implements ProjectRepository {
  projects: Project[] = [];

  async createProject(data: {
    groupId: string;
    name: string;
    pourquoi?: string | null;
    quoi?: string | null;
    qui?: string | null;
    quand?: string | null;
    createdByUserId: string;
  }): Promise<Project> {
    const project: Project = {
      id: randomUUID(),
      groupId: data.groupId,
      name: data.name,
      pourquoi: data.pourquoi ?? null,
      quoi: data.quoi ?? null,
      qui: data.qui ?? null,
      quand: data.quand ?? null,
      createdByUserId: data.createdByUserId,
      status: "EN_COURS",
      closedAt: null,
      closedByUserId: null,
      createdAt: new Date(),
    };
    this.projects.push(project);
    return project;
  }

  async findProjectById(id: string): Promise<Project | null> {
    return this.projects.find((p) => p.id === id) ?? null;
  }

  async findProjectsByIds(groupId: string, ids: string[]): Promise<Project[]> {
    return this.projects.filter((p) => p.groupId === groupId && ids.includes(p.id));
  }

  async listProjectsForGroup(groupId: string): Promise<Project[]> {
    return this.projects.filter((p) => p.groupId === groupId);
  }

  async closeProjectIfOpen(id: string, closedByUserId: string, now: Date): Promise<Project | null> {
    const project = this.projects.find((p) => p.id === id);
    if (!project || project.status !== "EN_COURS") return null;
    project.status = "CLOS";
    project.closedAt = now;
    project.closedByUserId = closedByUserId;
    return project;
  }

  async reopenProjectIfClosed(id: string): Promise<Project | null> {
    const project = this.projects.find((p) => p.id === id);
    if (!project || project.status !== "CLOS") return null;
    project.status = "EN_COURS";
    project.closedAt = null;
    project.closedByUserId = null;
    return project;
  }
}
