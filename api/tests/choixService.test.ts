import { describe, expect, it } from "vitest";
import { createChoixService } from "../src/domain/choixService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const choixRepo = new MemoryChoixRepo();
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const service = createChoixService({ groupRepo, sujetRepo, choixRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  for (const id of ["member1", "member2", "member3", "member4", "member5"]) {
    await groupRepo.createMembership({ userId: id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  }
  await groupRepo.createMembership({ userId: "suspended1", groupId: group.id, role: "MEMBRE", status: "SUSPENDU" });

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

  return { groupRepo, sujetRepo, choixRepo, service, sujetId: debat.value.id, now };
}

const FAR_FUTURE = new Date("2026-02-01T00:00:00Z");

describe("createChoix — validation du nombre d'options (2 à 4)", () => {
  it("creates a choix with 2 options", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Près du lac ou près de l'école ?",
      options: ["Près du lac", "Près de l'école"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.options.length).toBe(2);
  });

  it("creates a choix with 4 options", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["A", "B", "C", "D"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects fewer than 2 options", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["A"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_OPTION_COUNT");
  });

  it("rejects more than 4 options", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["A", "B", "C", "D", "E"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_OPTION_COUNT");
  });
});

describe("avantages/inconvénients — réactions et balance symétrique (réutilise la logique de la tranche 2a)", () => {
  it("shows the non-empty side even when the other has zero elements (regression guard)", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const lacOptionId = created.value.options[0]!.id;

    const avantage = await service.addAvantageInconvenient({
      choixOptionId: lacOptionId,
      requestingUserId: "member2",
      type: "AVANTAGE",
      text: "Proche de la nature",
      now,
    });
    expect(avantage.ok).toBe(true);

    const balance = await service.getBalance({ now: new Date(), choixId: created.value.choix.id, requestingUserId: "member1" });
    expect(balance.ok).toBe(true);
    if (balance.ok) {
      const lacBalance = balance.value[lacOptionId]!;
      expect(lacBalance.avantage.totalCount).toBe(1);
      expect(lacBalance.avantage.shown.length).toBe(1);
      expect(lacBalance.inconvenient.totalCount).toBe(0);
    }
  });

  it("reacting to one's own avantage/inconvenient is forbidden", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const optionId = created.value.options[0]!.id;
    const item = await service.addAvantageInconvenient({ choixOptionId: optionId, requestingUserId: "member1", type: "AVANTAGE", text: "x", now });
    if (!item.ok) throw new Error("setup failed");
    const react = await service.reactToAvantageInconvenient({ itemId: item.value.id, requestingUserId: "member1", type: "D_ACCORD", now });
    expect(react.ok).toBe(false);
    if (!react.ok) expect(react.error).toBe("CANNOT_REACT_TO_OWN_ITEM");
  });

  it("counts D'accord/Pas d'accord reactions", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const optionId = created.value.options[0]!.id;
    const item = await service.addAvantageInconvenient({ choixOptionId: optionId, requestingUserId: "member1", type: "AVANTAGE", text: "x", now });
    if (!item.ok) throw new Error("setup failed");
    await service.reactToAvantageInconvenient({ itemId: item.value.id, requestingUserId: "member2", type: "D_ACCORD", now });
    await service.reactToAvantageInconvenient({ itemId: item.value.id, requestingUserId: "member3", type: "PAS_D_ACCORD", now });
    const balance = await service.getBalance({ now: new Date(), choixId: created.value.choix.id, requestingUserId: "member1" });
    if (!balance.ok) throw new Error("setup failed");
    const found = balance.value[optionId]!.avantage.shown.find((i) => i.id === item.value.id);
    expect(found?.dAccordCount).toBe(1);
    expect(found?.pasDAccordCount).toBe(1);
  });
});

describe("avis rapide — répartition cachée avant d'avoir répondu (même règle que les autres avis)", () => {
  it("hides breakdown until the member has given their own avis rapide", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const lacId = created.value.options[0]!.id;

    const before = await service.getAvisRapideSummary({ now: new Date(), choixId, requestingUserId: "member2" });
    expect(before.ok).toBe(true);
    if (before.ok) {
      expect(before.value.hasGiven).toBe(false);
      expect(before.value.breakdown).toBeNull();
    }

    await service.giveAvisRapide({ choixId, requestingUserId: "member2", optionId: lacId, jeNeSaisPas: false, now });
    const after = await service.getAvisRapideSummary({ now: new Date(), choixId, requestingUserId: "member2" });
    expect(after.ok).toBe(true);
    if (after.ok) {
      expect(after.value.hasGiven).toBe(true);
      expect(after.value.breakdown?.perOption[lacId]).toBe(1);
    }
  });

  it("rejects giving both an option and jeNeSaisPas", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const lacId = created.value.options[0]!.id;
    const result = await service.giveAvisRapide({
      choixId: created.value.choix.id,
      requestingUserId: "member1",
      optionId: lacId,
      jeNeSaisPas: true,
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_INPUT");
  });
});

describe("démarrer le vote avant la date prévue — auteur ou admin/modérateur uniquement", () => {
  it("allows the author to start early", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const result = await service.startVote({ choixId: created.value.choix.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("VOTE");
  });

  it("allows an admin/moderator to start early even if not the author", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const result = await service.startVote({ choixId: created.value.choix.id, requestingUserId: "modo1", now });
    expect(result.ok).toBe(true);
  });

  it("forbids a regular member who is not the author", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const result = await service.startVote({ choixId: created.value.choix.id, requestingUserId: "member2", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a suspended author from starting the vote (active-member guard, lesson from slice 2a)", async () => {
    const { service, sujetId, now, groupRepo, sujetRepo } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const sujet = await sujetRepo.findSujetById(sujetId);
    if (!sujet) throw new Error("setup failed");
    const membership = await groupRepo.findMembership("member1", sujet.groupId, now);
    if (!membership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(membership.id, "PARTI");

    const result = await service.startVote({ choixId: created.value.choix.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("vote simple (2 options) — résultats cachés pendant le vote, révélés à la clôture (R-757)", () => {
  it("hides results while voting, reveals them once closed", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: now,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const lacId = created.value.options[0]!.id;
    const ecoleId = created.value.options[1]!.id;

    await service.startVote({ choixId, requestingUserId: "member1", now });

    await service.castVote({ choixId, requestingUserId: "member1", optionIds: [lacId], lesDeuxConvient: false, aucuneConvient: false, now });
    await service.castVote({ choixId, requestingUserId: "member2", optionIds: [lacId], lesDeuxConvient: false, aucuneConvient: false, now });
    await service.castVote({ choixId, requestingUserId: "member3", optionIds: [ecoleId], lesDeuxConvient: false, aucuneConvient: false, now });

    const duringVote = await service.getResults({ choixId, requestingUserId: "member1", now });
    expect(duringVote.ok).toBe(true);
    if (duringVote.ok) {
      expect(duringVote.value.revealed).toBe(false);
      expect(duringVote.value.participantCount).toBe(3);
      expect(duringVote.value.tally).toBeNull();
    }

    const afterDeadline = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const revealed = await service.getResults({ choixId, requestingUserId: "member1", now: afterDeadline });
    expect(revealed.ok).toBe(true);
    if (revealed.ok) {
      expect(revealed.value.revealed).toBe(true);
      expect(revealed.value.outcome).toEqual({ kind: "OPTION_RETENUE", optionId: lacId });
    }
  });

  it("vote is modifiable until the deadline (R-758)", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({ sujetId, requestingUserId: "member1", title: "Où ?", options: ["Lac", "École"], voteDebutAt: now, now });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const lacId = created.value.options[0]!.id;
    const ecoleId = created.value.options[1]!.id;
    await service.startVote({ choixId, requestingUserId: "member1", now });

    await service.castVote({ choixId, requestingUserId: "member1", optionIds: [lacId], lesDeuxConvient: false, aucuneConvient: false, now });
    const changed = await service.castVote({ choixId, requestingUserId: "member1", optionIds: [ecoleId], lesDeuxConvient: false, aucuneConvient: false, now });
    expect(changed.ok).toBe(true);
  });

  it("rejects a simple vote with both an option and lesDeuxConvient set", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({ sujetId, requestingUserId: "member1", title: "Où ?", options: ["Lac", "École"], voteDebutAt: now, now });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const lacId = created.value.options[0]!.id;
    await service.startVote({ choixId, requestingUserId: "member1", now });
    const result = await service.castVote({ choixId, requestingUserId: "member1", optionIds: [lacId], lesDeuxConvient: true, aucuneConvient: false, now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_INPUT");
  });

  it("is Non déterminé on a tie", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({ sujetId, requestingUserId: "member1", title: "Où ?", options: ["Lac", "École"], voteDebutAt: now, now });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const lacId = created.value.options[0]!.id;
    const ecoleId = created.value.options[1]!.id;
    await service.startVote({ choixId, requestingUserId: "member1", now });
    await service.castVote({ choixId, requestingUserId: "member1", optionIds: [lacId], lesDeuxConvient: false, aucuneConvient: false, now });
    await service.castVote({ choixId, requestingUserId: "member2", optionIds: [ecoleId], lesDeuxConvient: false, aucuneConvient: false, now });

    const afterDeadline = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const revealed = await service.getResults({ choixId, requestingUserId: "member1", now: afterDeadline });
    expect(revealed.ok).toBe(true);
    if (revealed.ok) expect(revealed.value.outcome).toEqual({ kind: "NON_DETERMINE" });
    const choix = await service.getChoix({ choixId, requestingUserId: "member1", now: afterDeadline });
    if (choix.ok) expect(choix.value.status).toBe("NON_DETERMINE");
  });
});

describe("vote par approbation (3-4 options)", () => {
  it("counts each checked option and forbids combining with aucuneConvient", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École", "Mairie"],
      voteDebutAt: now,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const [lac, ecole, mairie] = created.value.options.map((o) => o.id);
    await service.startVote({ choixId, requestingUserId: "member1", now });

    const invalid = await service.castVote({
      choixId,
      requestingUserId: "member1",
      optionIds: [lac!],
      lesDeuxConvient: false,
      aucuneConvient: true,
      now,
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error).toBe("INVALID_INPUT");

    await service.castVote({ choixId, requestingUserId: "member1", optionIds: [lac!, ecole!], lesDeuxConvient: false, aucuneConvient: false, now });
    await service.castVote({ choixId, requestingUserId: "member2", optionIds: [lac!], lesDeuxConvient: false, aucuneConvient: false, now });
    await service.castVote({ choixId, requestingUserId: "member3", optionIds: [mairie!], lesDeuxConvient: false, aucuneConvient: false, now });

    const afterDeadline = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const revealed = await service.getResults({ choixId, requestingUserId: "member1", now: afterDeadline });
    expect(revealed.ok).toBe(true);
    if (revealed.ok) {
      expect(revealed.value.tally?.perOption[lac!]).toBe(2);
      expect(revealed.value.outcome).toEqual({ kind: "OPTION_RETENUE", optionId: lac });
    }
  });
});

describe("permissions négatives", () => {
  it("forbids a suspended member from voting", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createChoix({ sujetId, requestingUserId: "member1", title: "Où ?", options: ["Lac", "École"], voteDebutAt: now, now });
    if (!created.ok) throw new Error("setup failed");
    const choixId = created.value.choix.id;
    const lacId = created.value.options[0]!.id;
    await service.startVote({ choixId, requestingUserId: "member1", now });
    const result = await service.castVote({ choixId, requestingUserId: "suspended1", optionIds: [lacId], lesDeuxConvient: false, aucuneConvient: false, now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});
