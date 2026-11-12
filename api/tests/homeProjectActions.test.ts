import { describe, expect, it } from "vitest";
import { createHomeService } from "../src/domain/homeService";
import type { HomeActionFacts, HomeRepository } from "../src/domain/repositories";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";

/**
 * Tranche 8 (fiche page projet, section 4) : « À faire pour vous » — actions
 * attendues de l'utilisateur dans un projet, triées par urgence, avec le
 * libellé de l'échéance et le bouton d'action.
 */
const now = new Date("2026-10-15T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  await groupRepo.createMembership({ userId: "u1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "pending", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });
  const project = await projectRepo.createProject({ groupId: group.id, name: "Lac", createdByUserId: "u1" });
  const other = await projectRepo.createProject({ groupId: group.id, name: "Voirie", createdByUserId: "u1" });
  const closed = await projectRepo.createProject({ groupId: group.id, name: "Fête", createdByUserId: "u1" });
  await projectRepo.closeProjectIfOpen(closed.id, "u1", now);

  const facts: HomeActionFacts = {
    openVoteInteret: [
      { groupId: group.id, sujetId: "s1", projectId: project.id, title: "l'espace détente", deadline: new Date("2026-10-25T10:00:00Z") },
      { groupId: group.id, sujetId: "s3", projectId: other.id, title: "Trottoirs", deadline: null },
      { groupId: group.id, sujetId: "s4", projectId: closed.id, title: "Buvette", deadline: null },
    ],
    openVoteFinal: [
      { groupId: group.id, sujetId: "s2", projectId: project.id, title: "zone d'apiculture", deadline: new Date("2026-10-16T16:00:00Z") },
    ],
    pendingResponsabilites: [{ groupId: group.id, sujetId: "s5", projectId: project.id, title: "aménagement du lac" }],
    pendingAnnouncements: [],
    pendingEventResponses: [],
    pendingEventProposals: [],
    pendingPolls: [],
  };
  const homeRepo: HomeRepository = {
    loadHomeFacts: async () => {
      throw new Error("non utilisé ici");
    },
    loadGroupActionFacts: async () => facts,
    loadProjectNames: async () => new Map(),
  };
  const service = createHomeService({ homeRepo, groupRepo, projectRepo });
  return { service, project, other, closed };
}

describe("getProjectActions", () => {
  it("liste les actions du projet demandé seulement, la plus urgente d'abord, avec libellé et bouton", async () => {
    const { service, project } = await setup();
    const result = await service.getProjectActions({ projectId: project.id, userId: "u1", now });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((a) => [a.kind, a.sujetId, a.libelle, a.bouton])).toEqual([
      ["VOTE_FINAL", "s2", "Vote : zone d'apiculture, se termine demain", "Voter"],
      ["VOTE_INTERET", "s1", "Votre avis : faut-il débattre de l'espace détente ?", "Donner mon avis"],
      ["RESPONSABLE", "s5", "Vous êtes proposé comme responsable : aménagement du lac", "Voir et accepter"],
    ]);
  });

  it("un projet clos n'attend plus rien de personne (lecture seule)", async () => {
    const { service, closed } = await setup();
    const result = await service.getProjectActions({ projectId: closed.id, userId: "u1", now });
    expect(result.ok && result.value).toEqual([]);
  });

  it("refuse un non-membre et une demande en attente (FORBIDDEN), et un projet inconnu (NOT_FOUND)", async () => {
    const { service, project } = await setup();
    for (const userId of ["stranger", "pending"]) {
      const result = await service.getProjectActions({ projectId: project.id, userId, now });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("FORBIDDEN");
    }
    const unknown = await service.getProjectActions({ projectId: "inconnu", userId: "u1", now });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toBe("NOT_FOUND");
  });
});
