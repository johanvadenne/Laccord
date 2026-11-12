import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const service = createArgumentService({ groupRepo, sujetRepo, argumentRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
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

  return { groupRepo, sujetRepo, argumentRepo, service, sujetId: debat.value.id, now };
}

describe("createArgument — orientation Pour/Contre, pendant le débat uniquement", () => {
  it("creates a Pour argument for an active member", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "Ça protège les abeilles",
      now,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.orientation).toBe("POUR");
      expect(result.value.text).toBe("Ça protège les abeilles");
    }
  });

  it("rejects text longer than 200 characters", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "a".repeat(201),
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_INPUT");
  });

  it("forbids a non-active member from creating an argument", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createArgument({
      sujetId,
      requestingUserId: "pending1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("creation is only allowed while the sujet is in Débat", async () => {
    const { groupRepo, sujetRepo, service } = await setup();
    const project = await (async () => {
      const projectRepo = new MemoryProjectRepo();
      return projectRepo.createProject({ groupId: "g", name: "x", createdByUserId: "u" });
    })();
    const sujetHorsDebat = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: "other-group",
      title: "Titre",
      description: "Description",
      authorUserId: "member1",
      status: "PROPOSE",
    });
    await groupRepo.createMembership({ userId: "u1", groupId: "other-group", role: "MEMBRE", status: "ACTIF" });

    const result = await service.createArgument({
      sujetId: sujetHorsDebat.id,
      requestingUserId: "u1",
      orientation: "POUR",
      text: "texte",
      now: new Date(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_IN_DEBAT");
  });
});

describe("réactions D'accord / Pas d'accord — binaires, uniques par utilisateur", () => {
  it("reacting twice with the same user updates rather than duplicating", async () => {
    const { service, sujetId, now, argumentRepo } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    await service.reactToArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member2",
      type: "D_ACCORD",
    });
    await service.reactToArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member2",
      type: "PAS_D_ACCORD",
    });

    const counts = await argumentRepo.countReactions(created.value.id);
    expect(counts.dAccord).toBe(0);
    expect(counts.pasDAccord).toBe(1);
  });

  it("locks the argument for edition once it has received a reaction (R-656/657)", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await service.reactToArgument({ now: new Date(), argumentId: created.value.id, requestingUserId: "member2", type: "D_ACCORD" });

    const edit = await service.editArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte modifié",
      detail: null,
    });
    expect(edit.ok).toBe(false);
    if (!edit.ok) expect(edit.error).toBe("LOCKED");
  });

  it("allows editing before any reaction or reply", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const edit = await service.editArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte modifié",
      detail: "un détail",
    });
    expect(edit.ok).toBe(true);
    if (edit.ok) expect(edit.value.text).toBe("texte modifié");
  });

  it("forbids anyone but the author from editing", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const edit = await service.editArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member2",
      text: "texte modifié",
      detail: null,
    });
    expect(edit.ok).toBe(false);
    if (!edit.ok) expect(edit.error).toBe("FORBIDDEN");
  });
});

describe("retrait d'un argument (R-659)", () => {
  it("deletes the argument outright when it has no reaction nor reply", async () => {
    const { service, sujetId, now, argumentRepo } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const result = await service.withdrawArgument({ argumentId: created.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
    const stillThere = await argumentRepo.findArgumentById(created.value.id);
    expect(stillThere).toBeNull();
  });

  it("does not silently lose a reaction created between the check and the deletion (TOCTOU)", async () => {
    const { service, sujetId, now, argumentRepo } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    // Simule une réaction créée par un autre membre juste avant le recomptage
    // final effectué par le dépôt (donc "entre" la décision de l'appelant et
    // l'écriture). Avant la correction, cette réaction aurait été supprimée
    // silencieusement par un deleteArgument() non protégé.
    argumentRepo.onBeforeFinalRecount = async () => {
      await argumentRepo.upsertReaction({ argumentId: created.value.id, userId: "member2", type: "D_ACCORD", camp: null });
    };

    const result = await service.withdrawArgument({ argumentId: created.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      // L'argument n'a pas été supprimé : il a basculé sur le chemin "retrait
      // avec texte effacé", et la réaction concurrente est toujours là.
      expect("deleted" in result.value && result.value.deleted).not.toBe(true);
    }
    const stillThere = await argumentRepo.findArgumentById(created.value.id);
    expect(stillThere).not.toBeNull();
    expect(stillThere?.withdrawnTextCleared).toBe(true);
    const counts = await argumentRepo.countReactions(created.value.id);
    expect(counts.dAccord).toBe(1);
  });

  it("keeps the row with its text cleared when it has received reactions", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await service.reactToArgument({ now: new Date(), argumentId: created.value.id, requestingUserId: "member2", type: "D_ACCORD" });

    const result = await service.withdrawArgument({ argumentId: created.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
    if (result.ok && !("deleted" in result.value)) {
      expect(result.value.withdrawnTextCleared).toBe(true);
      expect(result.value.text).toBeNull();
    }
  });
});

describe("préciser un argument verrouillé (R-658)", () => {
  it("creates a new, linked argument", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await service.reactToArgument({ now: new Date(), argumentId: created.value.id, requestingUserId: "member2", type: "D_ACCORD" });

    const precision = await service.preciseArgument({
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte précisé",
      now,
    });
    expect(precision.ok).toBe(true);
    if (precision.ok) {
      expect(precision.value.linkedFromArgumentId).toBe(created.value.id);
      expect(precision.value.orientation).toBe("POUR");
    }
  });

  it("exposes a precisedByArgumentId marker on the original argument once precised (R-658)", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await service.reactToArgument({ now: new Date(), argumentId: created.value.id, requestingUserId: "member2", type: "D_ACCORD" });

    const precision = await service.preciseArgument({
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte précisé",
      now,
    });
    if (!precision.ok) throw new Error("setup failed");

    const side = await service.listArgumentsBySide({ now: new Date(), sujetId, requestingUserId: "member1", orientation: "POUR" });
    expect(side.ok).toBe(true);
    if (side.ok) {
      const original = side.value.find((a) => a.id === created.value.id);
      const newVersion = side.value.find((a) => a.id === precision.value.id);
      expect(original?.precisedByArgumentId).toBe(precision.value.id);
      expect(newVersion?.precisedByArgumentId).toBeNull();
    }
  });

  it("forbids precising an argument that is not yet locked", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const precision = await service.preciseArgument({
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte précisé",
      now,
    });
    expect(precision.ok).toBe(false);
    if (!precision.ok) expect(precision.error).toBe("NOT_LOCKED");
  });
});

describe("balance Pour/Contre — même nombre de chaque côté au départ (R-651)", () => {
  it("returns the 3 most supported arguments per side when both sides have at least 3", async () => {
    const { service, sujetId, now } = await setup();
    // 5 arguments Pour avec des soutiens croissants, 4 arguments Contre.
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const created = await service.createArgument({
        sujetId,
        requestingUserId: "member1",
        orientation: "POUR",
        text: `Pour ${i}`,
        now,
      });
      if (!created.ok) throw new Error("setup failed");
      ids.push(created.value.id);
    }
    for (let i = 0; i < 4; i++) {
      await service.createArgument({ sujetId, requestingUserId: "member1", orientation: "CONTRE", text: `Contre ${i}`, now });
    }

    // Pour 4 reçoit le plus de soutiens, puis Pour 3, etc.
    await service.reactToArgument({ now: new Date(), argumentId: ids[4]!, requestingUserId: "member2", type: "D_ACCORD" });
    await service.reactToArgument({ now: new Date(), argumentId: ids[4]!, requestingUserId: "admin1", type: "D_ACCORD" });
    await service.reactToArgument({ now: new Date(), argumentId: ids[3]!, requestingUserId: "member2", type: "D_ACCORD" });

    const balance = await service.getBalance({ now: new Date(), sujetId, requestingUserId: "member1" });
    expect(balance.ok).toBe(true);
    if (balance.ok) {
      expect(balance.value.pour.shown).toHaveLength(3);
      expect(balance.value.pour.shown[0]?.id).toBe(ids[4]);
      expect(balance.value.pour.remainingCount).toBe(2);
      expect(balance.value.contre.shown).toHaveLength(3);
      expect(balance.value.contre.remainingCount).toBe(1);
    }
  });

  it("synchronizes both sides on the poorer side's total when they are unequal (régression du bug 4 Pour / 1 Contre)", async () => {
    const { service, sujetId, now } = await setup();
    // Reproduit exactement le scénario signalé par l'évaluateur : 4 raisons
    // Pour, 1 seule raison Contre. Les deux côtés doivent afficher le même
    // nombre d'éléments au départ (ici 1, le total du côté le plus pauvre),
    // pas BALANCE_SIDE_PREVIEW_COUNT appliqué indépendamment à chaque côté.
    const pourIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      const created = await service.createArgument({
        sujetId,
        requestingUserId: "member1",
        orientation: "POUR",
        text: `Pour ${i}`,
        now,
      });
      if (!created.ok) throw new Error("setup failed");
      pourIds.push(created.value.id);
    }
    const contre = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "CONTRE",
      text: "Contre 0",
      now,
    });
    if (!contre.ok) throw new Error("setup failed");

    const balance = await service.getBalance({ now: new Date(), sujetId, requestingUserId: "member1" });
    expect(balance.ok).toBe(true);
    if (balance.ok) {
      expect(balance.value.pour.totalCount).toBe(4);
      expect(balance.value.contre.totalCount).toBe(1);
      // Même nombre affiché de chaque côté (ici 1 = min(3, 4, 1)), avec
      // "voir les 3 autres" côté Pour.
      expect(balance.value.pour.shown).toHaveLength(1);
      expect(balance.value.pour.remainingCount).toBe(3);
      expect(balance.value.contre.shown).toHaveLength(1);
      expect(balance.value.contre.remainingCount).toBe(0);
    }
  });

  it("shows the single Pour argument without hiding it when Contre is empty (régression du bug 1 Pour / 0 Contre)", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "Seule raison pour l'instant",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const balance = await service.getBalance({ now: new Date(), sujetId, requestingUserId: "member1" });
    expect(balance.ok).toBe(true);
    if (balance.ok) {
      // Le côté Contre est vide : rien à équilibrer, le côté Pour doit
      // afficher sa seule raison, pas être réduit à 0 par Math.min(.., 0).
      expect(balance.value.pour.totalCount).toBe(1);
      expect(balance.value.pour.shown).toHaveLength(1);
      expect(balance.value.pour.shown[0]?.id).toBe(created.value.id);
      expect(balance.value.pour.remainingCount).toBe(0);
      expect(balance.value.contre.totalCount).toBe(0);
      expect(balance.value.contre.shown).toHaveLength(0);
      expect(balance.value.contre.remainingCount).toBe(0);
    }
  });

  it("shows the single Contre argument without hiding it when Pour is empty (symétrique, 0 Pour / 1 Contre)", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "CONTRE",
      text: "Seule raison pour l'instant",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const balance = await service.getBalance({ now: new Date(), sujetId, requestingUserId: "member1" });
    expect(balance.ok).toBe(true);
    if (balance.ok) {
      expect(balance.value.contre.totalCount).toBe(1);
      expect(balance.value.contre.shown).toHaveLength(1);
      expect(balance.value.contre.shown[0]?.id).toBe(created.value.id);
      expect(balance.value.contre.remainingCount).toBe(0);
      expect(balance.value.pour.totalCount).toBe(0);
      expect(balance.value.pour.shown).toHaveLength(0);
      expect(balance.value.pour.remainingCount).toBe(0);
    }
  });

  it("still synchronizes on the common minimum when both sides are non-empty but unequal (1 Pour / 3 Contre)", async () => {
    const { service, sujetId, now } = await setup();
    const pour = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "Pour 0",
      now,
    });
    if (!pour.ok) throw new Error("setup failed");
    for (let i = 0; i < 3; i++) {
      await service.createArgument({ sujetId, requestingUserId: "member1", orientation: "CONTRE", text: `Contre ${i}`, now });
    }

    const balance = await service.getBalance({ now: new Date(), sujetId, requestingUserId: "member1" });
    expect(balance.ok).toBe(true);
    if (balance.ok) {
      expect(balance.value.pour.totalCount).toBe(1);
      expect(balance.value.contre.totalCount).toBe(3);
      // Les deux côtés sont non vides : la synchronisation sur le minimum
      // commun (1) doit s'appliquer, contrairement au cas où un côté est vide.
      expect(balance.value.pour.shown).toHaveLength(1);
      expect(balance.value.pour.remainingCount).toBe(0);
      expect(balance.value.contre.shown).toHaveLength(1);
      expect(balance.value.contre.remainingCount).toBe(2);
    }
  });
});

describe("R-01 : appartenance active requise pour les actions réservées à l'auteur", () => {
  async function suspendMembership(groupRepo: MemoryGroupRepo, userId: string) {
    const membership = (await groupRepo.listMembershipsForUser(userId))[0];
    if (!membership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(membership.id, "SUSPENDU");
  }

  it("forbids editArgument once the author's membership is suspended", async () => {
    const { service, groupRepo, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await suspendMembership(groupRepo, "member1");

    const edit = await service.editArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte modifié",
      detail: null,
    });
    expect(edit.ok).toBe(false);
    if (!edit.ok) expect(edit.error).toBe("FORBIDDEN");
  });

  it("forbids withdrawArgument once the author's membership has left the group (PARTI)", async () => {
    const { service, groupRepo, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const membership = (await groupRepo.listMembershipsForUser("member1"))[0];
    if (!membership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(membership.id, "PARTI");

    const result = await service.withdrawArgument({ argumentId: created.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids preciseArgument once the author's membership is suspended", async () => {
    const { service, groupRepo, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte initial",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await service.reactToArgument({ now: new Date(), argumentId: created.value.id, requestingUserId: "member2", type: "D_ACCORD" });
    await suspendMembership(groupRepo, "member1");

    const precision = await service.preciseArgument({
      argumentId: created.value.id,
      requestingUserId: "member1",
      text: "texte précisé",
      now,
    });
    expect(precision.ok).toBe(false);
    if (!precision.ok) expect(precision.error).toBe("FORBIDDEN");
  });
});

describe("intégrité : on ne peut pas réagir à sa propre contribution", () => {
  it("forbids the author of an argument from reacting to it themselves", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");

    const result = await service.reactToArgument({ now: new Date(),
      argumentId: created.value.id,
      requestingUserId: "member1",
      type: "D_ACCORD",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("CANNOT_REACT_TO_OWN_ARGUMENT");
  });
});

describe("ownReaction — exposé pour l'état visuel des boutons D'accord/Pas d'accord", () => {
  it("reports the requesting user's own reaction, and null for someone else", async () => {
    const { service, sujetId, now } = await setup();
    const created = await service.createArgument({
      sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await service.reactToArgument({ now: new Date(), argumentId: created.value.id, requestingUserId: "member2", type: "PAS_D_ACCORD" });

    const asReactor = await service.listArgumentsBySide({ now: new Date(), sujetId, requestingUserId: "member2", orientation: "POUR" });
    expect(asReactor.ok).toBe(true);
    if (asReactor.ok) expect(asReactor.value[0]?.ownReaction).toBe("PAS_D_ACCORD");

    const asBystander = await service.listArgumentsBySide({ now: new Date(), sujetId, requestingUserId: "admin1", orientation: "POUR" });
    expect(asBystander.ok).toBe(true);
    if (asBystander.ok) expect(asBystander.value[0]?.ownReaction).toBeNull();
  });
});

describe("listReplies - anonymat des repondants (R-120)", () => {
  async function withReplies(mode: "NOMINATIF" | "ANONYME" | "MIXTE", anonymousArgument: boolean) {
    const base = await setup();
    const group = base.groupRepo.groups[0]!;
    group.anonymatMode = mode;
    const sujet = base.sujetRepo.sujets.find((s) => s.id === base.sujetId);
    if (sujet) sujet.anonymatMode = mode;
    const created = await base.service.createArgument({ sujetId: base.sujetId, requestingUserId: "member1", orientation: "POUR", text: "Mon argument", estAnonyme: anonymousArgument, now: base.now });
    if (!created.ok) throw new Error("setup argument");
    await base.service.replyToArgument({ argumentId: created.value.id, requestingUserId: "member2", text: "Reponse de member2", now: base.now });
    await base.service.replyToArgument({ argumentId: created.value.id, requestingUserId: "member1", text: "L'auteur repond a sa contribution", now: base.now });
    return { ...base, argumentId: created.value.id };
  }
  it("sujet ANONYME : aucun identifiant de repondant pour les autres, ses propres reponses restent identifiees", async () => {
    const { service, argumentId, now } = await withReplies("ANONYME", true);
    const seenByAdmin = await service.listReplies({ argumentId, requestingUserId: "admin1", now });
    expect(seenByAdmin.ok && seenByAdmin.value.map((r) => r.authorUserId)).toEqual([null, null]);
    const seenByMember2 = await service.listReplies({ argumentId, requestingUserId: "member2", now });
    expect(seenByMember2.ok && seenByMember2.value.map((r) => r.authorUserId)).toEqual(["member2", null]);
  });
  it("sujet NOMINATIF : les identifiants restent exposes (comportement inchange)", async () => {
    const { service, argumentId, now } = await withReplies("NOMINATIF", false);
    const r = await service.listReplies({ argumentId, requestingUserId: "admin1", now });
    expect(r.ok && r.value.map((x) => x.authorUserId)).toEqual(["member2", "member1"]);
  });
  it("sujet MIXTE : l'auteur d'une contribution ANONYME qui repond a la sienne ne se devoile pas ; les autres repondants restent nominatifs", async () => {
    const { service, argumentId, now } = await withReplies("MIXTE", true);
    const r = await service.listReplies({ argumentId, requestingUserId: "admin1", now });
    expect(r.ok && r.value.map((x) => x.authorUserId)).toEqual(["member2", null]);
  });
});
