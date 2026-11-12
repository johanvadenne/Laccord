import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createProjectService } from "../src/domain/projectService";
import { createRealisationService } from "../src/domain/realisationService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryRealisationRepo } from "./support/memoryRealisationRepo";
import { MemoryRealtime } from "./support/memoryRealtime";
import { MemorySujetRepo } from "./support/memorySujetRepo";

/** Chaque transition qui fait apparaitre ou disparaitre une action attendue previent l'accueil des bonnes personnes. */
const NOW = new Date("2026-10-15T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo({ projectRepo });
  const realisationRepo = new MemoryRealisationRepo();
  const realtime = new MemoryRealtime();
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const group = await groupRepo.createGroup({ name: "Village" });
  for (const [userId, role, status] of [
    ["admin1", "ADMINISTRATEUR", "ACTIF"],
    ["m1", "MEMBRE", "ACTIF"],
    ["m2", "MEMBRE", "ACTIF"],
    ["pending1", "MEMBRE", "EN_ATTENTE"],
  ] as const) {
    await groupRepo.createMembership({ userId, groupId: group.id, role, status });
  }
  const project = await projectRepo.createProject({ groupId: group.id, name: "P", createdByUserId: "admin1" });
  const sujet = await sujetRepo.createSujet({
    projectId: project.id, groupId: group.id, title: "T", description: "D", authorUserId: "admin1", status: "PROPOSE",
  });
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });
  const projectService = createProjectService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });
  const realisationService = createRealisationService({ groupRepo, sujetRepo, realisationRepo, homeInvalidator });
  const groupService = createGroupService({ repo: groupRepo, homeInvalidator });
  return { groupRepo, sujetRepo, realtime, group, project, sujet, sujetService, projectService, realisationService, groupService };
}

const sorted = (ids: string[] | undefined) => [...(ids ?? [])].sort();

describe("invalidation de l'accueil par les services", () => {
  it("ouvrir le vote d'interet previent tous les membres actifs", async () => {
    const { sujetService, sujet, realtime, group } = await setup();
    const r = await sujetService.openVoteInteret({ sujetId: sujet.id, requestingUserId: "admin1", now: NOW });
    expect(r.ok).toBe(true);
    expect(realtime.published).toHaveLength(1);
    expect(realtime.published[0]?.kind).toBe("home");
    expect(sorted(realtime.published[0]?.targetUserIds)).toEqual(["admin1", "m1", "m2"]);
    expect(realtime.published[0]?.payload).toEqual({ groupId: group.id });
  });

  it("un echec metier n'emet rien", async () => {
    const { sujetService, sujet, realtime } = await setup();
    const r = await sujetService.openVoteInteret({ sujetId: sujet.id, requestingUserId: "m1", now: NOW });
    expect(r.ok).toBe(false);
    expect(realtime.published).toHaveLength(0);
  });

  it("ouvrir le debat directement retire l'eventuel vote : previent les membres", async () => {
    const { sujetService, sujet, realtime } = await setup();
    await sujetService.openDebatDirectly({ sujetId: sujet.id, requestingUserId: "admin1", now: NOW });
    expect(realtime.published).toHaveLength(1);
  });

  it("voter ne previent que le votant (sa propre action disparait)", async () => {
    const { sujetService, sujet, realtime } = await setup();
    await sujetService.openVoteInteret({ sujetId: sujet.id, requestingUserId: "admin1", now: NOW });
    realtime.published.length = 0;
    const r = await sujetService.voteInteret({ sujetId: sujet.id, requestingUserId: "m1", valeur: "OUI", now: NOW });
    expect(r.ok).toBe(true);
    expect(realtime.published.map((e) => e.targetUserIds)).toEqual([["m1"]]);
  });

  it("cloturer et rouvrir un projet previennent les membres actifs", async () => {
    const { projectService, project, realtime } = await setup();
    await projectService.closeProject({ projectId: project.id, requestingUserId: "admin1", now: NOW });
    await projectService.reopenProject({ projectId: project.id, requestingUserId: "admin1", now: NOW });
    expect(realtime.published).toHaveLength(2);
    expect(sorted(realtime.published[0]?.targetUserIds)).toEqual(["admin1", "m1", "m2"]);
  });

  it("designer un responsable previent le designe seul, sa reponse aussi", async () => {
    const { realisationService, sujetRepo, sujet, realtime } = await setup();
    await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["PROPOSE"], "VALIDE");
    const d = await realisationService.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "m1", now: NOW });
    if (!d.ok) throw new Error("setup");
    expect(realtime.published.map((e) => e.targetUserIds)).toEqual([["m1"]]);
    await realisationService.respondToResponsable({ responsableId: d.value.id, requestingUserId: "m1", accept: true, now: NOW });
    expect(realtime.published.map((e) => e.targetUserIds)).toEqual([["m1"], ["m1"]]);
  });

  it("une demande d'adhesion, son annulation, son acceptation et son refus previennent les administrateurs seuls", async () => {
    const { groupService, groupRepo, group, realtime } = await setup();
    const invitation = await groupService.createInvitation({ groupId: group.id, requestingUserId: "admin1", now: NOW });
    if (!invitation.ok) throw new Error("setup");
    const joined = await groupService.joinViaInvitation({ token: invitation.value.token, userId: "newbie", now: NOW });
    if (!joined.ok) throw new Error("setup");
    expect(realtime.published.map((e) => e.targetUserIds)).toEqual([["admin1"]]);
    await groupService.cancelMembershipRequest({ groupId: group.id, userId: "newbie", now: NOW });
    expect(realtime.published).toHaveLength(2);
    const pending = (await groupRepo.listMembershipsForGroupByStatus(group.id, "EN_ATTENTE")).find((m) => m.userId === "pending1")!;
    await groupService.refuseMembership({ groupId: group.id, membershipId: pending.id, requestingUserId: "admin1", now: NOW });
    expect(realtime.published).toHaveLength(3);
    expect(realtime.published.every((e) => sorted(e.targetUserIds).join() === "admin1")).toBe(true);
  });

  it("valider une demande previent les administrateurs", async () => {
    const { groupService, groupRepo, group, realtime } = await setup();
    const pending = (await groupRepo.listMembershipsForGroupByStatus(group.id, "EN_ATTENTE"))[0]!;
    await groupService.validateMembership({ groupId: group.id, membershipId: pending.id, requestingUserId: "admin1", now: NOW });
    expect(realtime.published.some((e) => e.kind === "home" && e.targetUserIds.includes("admin1"))).toBe(true);
  });
});
