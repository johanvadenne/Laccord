import { describe, expect, it } from "vitest";
import { createQuestionService } from "../src/domain/questionService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryQuestionRepo } from "./support/memoryQuestionRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const questionRepo = new MemoryQuestionRepo();
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const service = createQuestionService({ groupRepo, sujetRepo, questionRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  for (const id of ["member1", "member2", "member3", "member4", "member5"]) {
    await groupRepo.createMembership({ userId: id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  }
  await groupRepo.createMembership({ userId: "pending1", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: "admin1",
    title: "Titre",
    description: "Description",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
  if (!debat.ok) throw new Error("setup failed");

  return { groupRepo, sujetRepo, questionRepo, service, sujetId: debat.value.id, now };
}

describe("createQuestion — pendant le débat uniquement", () => {
  it("creates a question for an active member", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createQuestion({
      sujetId,
      requestingUserId: "member1",
      title: "Où sera installée la zone ?",
      now,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("OUVERTE");
  });

  it("forbids a non-active member from posing a question", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createQuestion({ sujetId, requestingUserId: "pending1", title: "?", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("intérêt, réponses et soutien", () => {
  it("marking interest, responding and supporting works for active members", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");

    const interest = await service.markInterest({ questionId: question.value.id, requestingUserId: "member2", now });
    expect(interest.ok).toBe(true);

    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Au nord du lac.",
      now,
    });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error("setup failed");

    const support = await service.supportResponse({
      responseId: response.value.id,
      requestingUserId: "member2",
      now,
    });
    expect(support.ok).toBe(true);
  });

  it("supporting the same response twice does not duplicate (unicité)", async () => {
    const { service, sujetId, now, questionRepo } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    await service.supportResponse({ responseId: response.value.id, requestingUserId: "member2", now });
    await service.supportResponse({ responseId: response.value.id, requestingUserId: "member2", now });

    const tally = await questionRepo.countSupportByResponse(question.value.id);
    expect(tally[response.value.id]).toBe(1);
  });
});

describe("retenir une réponse (R-727) — auteur uniquement, clôture Répondue", () => {
  it("lets the question's author retain a response", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    const retained = await service.retainResponse({
      questionId: question.value.id,
      responseId: response.value.id,
      requestingUserId: "member1",
      now,
    });
    expect(retained.ok).toBe(true);
    if (retained.ok) {
      expect(retained.value.status).toBe("REPONDUE");
      expect(retained.value.retainedResponseId).toBe(response.value.id);
      expect(retained.value.closedAt).not.toBeNull();
    }
  });

  it("forbids anyone but the question's author from retaining a response", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    const retained = await service.retainResponse({
      questionId: question.value.id,
      responseId: response.value.id,
      requestingUserId: "member2",
      now,
    });
    expect(retained.ok).toBe(false);
    if (!retained.ok) expect(retained.error).toBe("FORBIDDEN");
  });

  it("R-700 : once closed, responding again is refused (lecture seule)", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");
    await service.retainResponse({
      questionId: question.value.id,
      responseId: response.value.id,
      requestingUserId: "member1",
      now,
    });

    const secondResponse = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member4",
      text: "Autre réponse.",
      now,
    });
    expect(secondResponse.ok).toBe(false);
    if (!secondResponse.ok) expect(secondResponse.error).toBe("CLOSED");
  });
});

describe("clôture automatique par seuil de soutien (évaluation paresseuse, R-727/spec Question)", () => {
  it("closes automatically and retains the response once support threshold is read/acted upon", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    // Intéressés : member1 (auteur, pas automatiquement compté), member3 (répondant), member2,4,5 (intérêt).
    await service.markInterest({ questionId: question.value.id, requestingUserId: "member2", now });
    await service.markInterest({ questionId: question.value.id, requestingUserId: "member4", now });
    await service.markInterest({ questionId: question.value.id, requestingUserId: "member5", now });
    // intéressés = {member3, member2, member4, member5} = 4 -> seuil = max(3, ceil(2)) = 3.

    await service.supportResponse({ responseId: response.value.id, requestingUserId: "member2", now });
    await service.supportResponse({ responseId: response.value.id, requestingUserId: "member4", now });
    const lastSupport = await service.supportResponse({
      responseId: response.value.id,
      requestingUserId: "member5",
      now,
    });
    expect(lastSupport.ok).toBe(true);

    const refreshed = await service.getQuestion({ now: new Date(), questionId: question.value.id, requestingUserId: "member1" });
    expect(refreshed.ok).toBe(true);
    if (refreshed.ok) {
      expect(refreshed.value.status).toBe("REPONDUE");
      expect(refreshed.value.retainedResponseId).toBe(response.value.id);
    }
  });
});

describe("clôture manuelle par un modérateur/administrateur après inactivité (R-780/781)", () => {
  it("forbids closing manually before the inactivity delay", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");

    const result = await service.closeManually({
      questionId: question.value.id,
      requestingUserId: "admin1",
      outcome: "SANS_REPONSE",
      now: new Date(now.getTime() + 1000),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_INACTIVE");
  });

  it("lets a moderator close manually as Sans réponse after the inactivity delay", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");

    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.closeManually({
      questionId: question.value.id,
      requestingUserId: "modo1",
      outcome: "SANS_REPONSE",
      comment: "Aucune réponse n'a été apportée.",
      now: later,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("SANS_REPONSE");
      expect(result.value.closureComment).toBe("Aucune réponse n'a été apportée.");
    }
  });

  it("forbids a plain member from closing manually", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");

    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.closeManually({
      questionId: question.value.id,
      requestingUserId: "member2",
      outcome: "SANS_REPONSE",
      now: later,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("R-01 : appartenance active requise pour retenir une réponse (pas seulement en être l'auteur)", () => {
  it("forbids the question's author from retaining a response once their membership is suspended", async () => {
    const { service, groupRepo, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    const authorMembership = (await groupRepo.listMembershipsForUser("member1"))[0];
    if (!authorMembership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(authorMembership.id, "SUSPENDU");

    const retained = await service.retainResponse({
      questionId: question.value.id,
      responseId: response.value.id,
      requestingUserId: "member1",
      now,
    });
    expect(retained.ok).toBe(false);
    if (!retained.ok) expect(retained.error).toBe("FORBIDDEN");
  });

  it("forbids the question's author from retaining a response once they have left the group (PARTI)", async () => {
    const { service, groupRepo, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    const authorMembership = (await groupRepo.listMembershipsForUser("member1"))[0];
    if (!authorMembership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(authorMembership.id, "PARTI");

    const retained = await service.retainResponse({
      questionId: question.value.id,
      responseId: response.value.id,
      requestingUserId: "member1",
      now,
    });
    expect(retained.ok).toBe(false);
    if (!retained.ok) expect(retained.error).toBe("FORBIDDEN");
  });
});

describe("intégrité : on ne peut pas soutenir sa propre réponse", () => {
  it("forbids the author of a response from supporting it themselves", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");

    const result = await service.supportResponse({
      responseId: response.value.id,
      requestingUserId: "member3",
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("CANNOT_SUPPORT_OWN_RESPONSE");
  });
});

describe("ownInterest/ownSupport — exposés pour l'état visuel des boutons", () => {
  it("reports ownInterest true for a member who marked interest, false otherwise", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    await service.markInterest({ questionId: question.value.id, requestingUserId: "member2", now });

    const asInterested = await service.getQuestion({ now: new Date(), questionId: question.value.id, requestingUserId: "member2" });
    expect(asInterested.ok).toBe(true);
    if (asInterested.ok) expect(asInterested.value.ownInterest).toBe(true);

    const asBystander = await service.getQuestion({ now: new Date(), questionId: question.value.id, requestingUserId: "member4" });
    expect(asBystander.ok).toBe(true);
    if (asBystander.ok) expect(asBystander.value.ownInterest).toBe(false);
  });

  it("reports ownSupport true for a member who supported a response, false otherwise", async () => {
    const { service, sujetId, now } = await setup();
    const question = await service.createQuestion({ sujetId, requestingUserId: "member1", title: "?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await service.respondToQuestion({
      questionId: question.value.id,
      requestingUserId: "member3",
      text: "Réponse.",
      now,
    });
    if (!response.ok) throw new Error("setup failed");
    await service.supportResponse({ responseId: response.value.id, requestingUserId: "member2", now });

    const asSupporter = await service.listResponsesWithSupport({ now: new Date(), questionId: question.value.id, requestingUserId: "member2" });
    expect(asSupporter.ok).toBe(true);
    if (asSupporter.ok) expect(asSupporter.value[0]?.ownSupport).toBe(true);

    const asBystander = await service.listResponsesWithSupport({ now: new Date(), questionId: question.value.id, requestingUserId: "member4" });
    expect(asBystander.ok).toBe(true);
    if (asBystander.ok) expect(asBystander.value[0]?.ownSupport).toBe(false);
  });
});
