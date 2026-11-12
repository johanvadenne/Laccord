import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createPointAccordService } from "../src/domain/pointAccordService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryPointAccordRepo } from "./support/memoryPointAccordRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

const MEMBERS_POUR = ["pour1", "pour2", "pour3", "pour4", "pour5", "pour6"];
const MEMBERS_CONTRE = ["contre1", "contre2", "contre3", "contre4", "contre5", "contre6"];

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();
  const pointAccordRepo = new MemoryPointAccordRepo();
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo });
  const service = createPointAccordService({ groupRepo, sujetRepo, argumentRepo, pointAccordRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "author1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  for (const id of [...MEMBERS_POUR, ...MEMBERS_CONTRE, "noavis1"]) {
    await groupRepo.createMembership({ userId: id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  }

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
  const sujetId = debat.value.id;

  // Chaque membre donne son avis Pour/Contre sur le sujet (déterminant le camp, R-640).
  for (const id of MEMBERS_POUR) await sujetService.giveAvis({ sujetId, requestingUserId: id, valeur: "POUR", now });
  for (const id of MEMBERS_CONTRE) await sujetService.giveAvis({ sujetId, requestingUserId: id, valeur: "CONTRE", now });
  await sujetService.giveAvis({ sujetId, requestingUserId: "noavis1", valeur: "SANS_AVIS", now });

  const argument = await argumentService.createArgument({
    sujetId,
    requestingUserId: "author1",
    orientation: "POUR",
    text: "Un grillage protège les enfants",
    now,
  });
  if (!argument.ok) throw new Error("setup failed");

  return { groupRepo, sujetRepo, argumentRepo, pointAccordRepo, argumentService, service, sujetId, now, argumentId: argument.value.id };
}

async function reactAll(
  argumentService: ReturnType<typeof createArgumentService>,
  argumentId: string,
  userIds: string[],
  type: "D_ACCORD" | "PAS_D_ACCORD",
) {
  for (const id of userIds) {
    await argumentService.reactToArgument({ now: new Date(), argumentId, requestingUserId: id, type });
  }
}

describe("point d'accord — R-642 : le bloc n'apparaît pas tant qu'aucun argument ne remplit les conditions", () => {
  it("returns an empty list when thresholds are not reached", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.top).toEqual([]);
  });
});

describe("R-640 : camp dérivé du SujetAvis, min. 5 réactions et 60% D'accord dans CHAQUE camp", () => {
  it("does not flag as En cours when only one camp reaches the threshold", async () => {
    const { argumentService, service, sujetId, argumentId, now } = await setup();
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD"); // 5 Pour, 100%
    // Contre : aucune réaction.
    const result = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.top).toEqual([]);
  });

  it("flags as En cours once both camps reach 60% with at least 5 reactions", async () => {
    const { argumentService, service, sujetId, argumentId, now } = await setup();
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");

    const result = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.top).toHaveLength(1);
      expect(result.value.top[0]?.argumentId).toBe(argumentId);
      expect(result.value.top[0]?.statut).toBe("EN_COURS");
    }
  });

  it("excludes reactions from a member with no Pour/Contre avis (Sans avis) from both camps", async () => {
    const { argumentService, service, sujetId, argumentId, now } = await setup();
    // 4 Pour D'accord + 1 Sans-avis D'accord ne doivent PAS suffire à atteindre 5 dans le camp Pour.
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 4), "D_ACCORD");
    await argumentService.reactToArgument({ now: new Date(), argumentId, requestingUserId: "noavis1", type: "D_ACCORD" });
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");

    const result = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.top).toEqual([]);
  });
});

describe("validation manuelle (admin/modérateur uniquement) et verrouillage", () => {
  it("forbids a regular member from validating", async () => {
    const { argumentService, service, sujetId, argumentId, now } = await setup();
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");
    void sujetId;
    const result = await service.validate({ argumentId, requestingUserId: "author1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a suspended admin from validating (active-member guard)", async () => {
    const { argumentService, service, sujetId, argumentId, now, groupRepo, sujetRepo } = await setup();
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");
    const sujet = await sujetRepo.findSujetById(sujetId);
    if (!sujet) throw new Error("setup failed");
    const membership = await groupRepo.findMembership("admin1", sujet.groupId, now);
    if (!membership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(membership.id, "SUSPENDU");

    const result = await service.validate({ argumentId, requestingUserId: "admin1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("allows an admin to validate an En cours point d'accord", async () => {
    const { argumentService, service, argumentId, now } = await setup();
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");
    const result = await service.validate({ argumentId, requestingUserId: "admin1", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.statut).toBe("VALIDE");
  });

  it("refuses to validate when not yet En cours", async () => {
    const { service, argumentId, now } = await setup();
    const result = await service.validate({ argumentId, requestingUserId: "admin1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_EN_COURS");
  });

  it("freezes the snapshot once validated, even if new reactions arrive later", async () => {
    const { argumentService, service, sujetId, argumentId, now } = await setup();
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");
    await service.validate({ argumentId, requestingUserId: "admin1", now });

    // De nouvelles réactions "Pas d'accord" arrivent après validation.
    await argumentService.reactToArgument({ now: new Date(), argumentId, requestingUserId: MEMBERS_POUR[5]!, type: "PAS_D_ACCORD" });
    await argumentService.reactToArgument({ now: new Date(), argumentId, requestingUserId: MEMBERS_CONTRE[5]!, type: "PAS_D_ACCORD" });

    const result = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const view = result.value.top.find((v) => v.argumentId === argumentId);
      expect(view?.statut).toBe("VALIDE");
      expect(view?.pour).toEqual({ dAccord: 5, pasDAccord: 0 });
      expect(view?.contre).toEqual({ dAccord: 5, pasDAccord: 0 });
    }
  });
});

describe("R-641 : maximum 3 affichés, endpoint pour voir les autres", () => {
  it("caps the main list to 3 and exposes the rest via listOthersForSujet", async () => {
    const { argumentService, service, sujetId, argumentId, sujetRepo, groupRepo } = await setup();
    void groupRepo;
    void sujetRepo;
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");

    const now = new Date("2026-01-01T11:00:00Z");
    for (let i = 0; i < 3; i++) {
      const extra = await argumentService.createArgument({
        sujetId,
        requestingUserId: "author1",
        orientation: "CONTRE",
        text: `Autre argument ${i}`,
        now,
      });
      if (!extra.ok) throw new Error("setup failed");
      await reactAll(argumentService, extra.value.id, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
      await reactAll(argumentService, extra.value.id, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");
    }

    const top = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(top.ok).toBe(true);
    if (top.ok) {
      expect(top.value.top).toHaveLength(3);
      expect(top.value.othersCount).toBe(1);
    }

    const others = await service.listOthersForSujet({ sujetId, requestingUserId: "author1", now });
    expect(others.ok).toBe(true);
    if (others.ok) expect(others.value).toHaveLength(1);
  });
});

describe("R-640 (corrigé) : le camp d'une réaction est figé à sa création, pas recalculé depuis l'avis courant", () => {
  it("keeps a reaction counted in its original camp after the reactor switches sides, even once the point d'accord is validated", async () => {
    const { argumentService, service, sujetRepo, argumentRepo, sujetId, argumentId, now } = await setup();

    // 5 membres "Pour" et 5 membres "Contre" réagissent D'accord : le point
    // d'accord devient éligible (R-640) puis est validé par un modérateur —
    // son snapshot est désormais figé.
    await reactAll(argumentService, argumentId, MEMBERS_POUR.slice(0, 5), "D_ACCORD");
    await reactAll(argumentService, argumentId, MEMBERS_CONTRE.slice(0, 5), "D_ACCORD");

    const validated = await service.validate({ argumentId, requestingUserId: "admin1", now });
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.value.statut).toBe("VALIDE");
      expect(validated.value.pour).toEqual({ dAccord: 5, pasDAccord: 0 });
      expect(validated.value.contre).toEqual({ dAccord: 5, pasDAccord: 0 });
    }

    // Tentative de manipulation : un membre qui avait réagi en étant "Pour"
    // change ensuite son avis général pour "Contre". Avant la correction,
    // ceci aurait fait basculer rétroactivement sa réaction déjà posée vers
    // le camp "Contre" (recalculée depuis son avis courant), ce qui aurait pu
    // invalider un consensus déjà validé sans qu'aucune nouvelle réaction
    // n'ait réellement été posée.
    const manipulator = MEMBERS_POUR[0]!;
    await sujetRepo.upsertAvis({ sujetId, userId: manipulator, valeur: "CONTRE", now });

    const afterSwitch = await service.listTopForSujet({ sujetId, requestingUserId: "author1", now });
    expect(afterSwitch.ok).toBe(true);
    if (afterSwitch.ok) {
      const view = afterSwitch.value.top.find((v) => v.argumentId === argumentId);
      // Le snapshot Validé reste inchangé (R-645, comportement déjà garanti) ET,
      // plus important ici, même en recalculant à partir des réactions brutes
      // (listReactionsForArgument), la réaction du manipulateur reste dans le
      // camp "Pour" où elle a été posée.
      expect(view?.statut).toBe("VALIDE");
      expect(view?.pour).toEqual({ dAccord: 5, pasDAccord: 0 });
      expect(view?.contre).toEqual({ dAccord: 5, pasDAccord: 0 });
    }

    // Vérification directe, au niveau du dépôt : le camp figé sur la réaction
    // elle-même n'a pas changé malgré le nouvel avis du réacteur.
    const rawReactions = await argumentRepo.listReactionsForArgument(argumentId);
    const manipulatorReaction = rawReactions.find((r) => r.userId === manipulator);
    expect(manipulatorReaction?.camp).toBe("POUR");
  });
});
