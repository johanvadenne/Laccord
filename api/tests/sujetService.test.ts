import { describe, expect, it } from "vitest";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const service = createSujetService({ groupRepo, projectRepo, sujetRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "pending1", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: "admin1" });

  // 10 membres actifs au total pour des calculs de seuil ronds.
  for (let i = 0; i < 6; i++) {
    await groupRepo.createMembership({ userId: `extra${i}`, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  }
  sujetRepo.activeMembersByGroup[group.id] = 10;

  return { groupRepo, projectRepo, sujetRepo, service, groupId: group.id, projectId: project.id };
}

describe("proposeSujet — statut selon le rôle de l'auteur", () => {
  it("a plain member's proposal goes to EN_ATTENTE_VALIDATION", async () => {
    const { service, groupId, projectId } = await setup();
    const result = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "member1",
      title: "Zone d'apiculture",
      description: "Devrait-on créer une zone d'apiculture près du lac ?",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("EN_ATTENTE_VALIDATION");
  });

  it("an administrator's proposal is published directly as PROPOSE", async () => {
    const { service, groupId, projectId } = await setup();
    const result = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "admin1",
      title: "Zone d'apiculture",
      description: "Devrait-on créer une zone d'apiculture près du lac ?",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("PROPOSE");
  });

  it("a moderator's proposal is published directly as PROPOSE", async () => {
    const { service, groupId, projectId } = await setup();
    const result = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "modo1",
      title: "Fête de quartier",
      description: "Faut-il organiser une fête de quartier ?",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("PROPOSE");
  });

  it("forbids a non-active member (pending) from proposing a sujet", async () => {
    const { service, groupId, projectId } = await setup();
    const result = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "pending1",
      title: "Titre",
      description: "Description",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("rejects an empty title", async () => {
    const { service, groupId, projectId } = await setup();
    const result = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "member1",
      title: "   ",
      description: "Description",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_INPUT");
  });
});

describe("visibilité « En attente de validation » (auteur, admin, modo uniquement)", () => {
  it("is visible to its author", async () => {
    const { service, groupId, projectId } = await setup();
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "member1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");

    const result = await service.getSujet({ sujetId: proposed.value.id, requestingUserId: "member1", now: new Date() });
    expect(result.ok).toBe(true);
  });

  it("is visible to an administrator", async () => {
    const { service, groupId, projectId } = await setup();
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "member1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");

    const result = await service.getSujet({ sujetId: proposed.value.id, requestingUserId: "admin1", now: new Date() });
    expect(result.ok).toBe(true);
  });

  it("is hidden from another plain member", async () => {
    const { service, groupId, projectId } = await setup();
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "member1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");

    const result = await service.getSujet({ sujetId: proposed.value.id, requestingUserId: "member2", now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("validateSujet / refuseSujet — R-142 (motif obligatoire au refus)", () => {
  async function proposeAsMember(service: ReturnType<typeof createSujetService>, groupId: string, projectId: string) {
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "member1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");
    return proposed.value;
  }

  it("an administrator can validate a pending proposal to PROPOSE", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposeAsMember(service, groupId, projectId);

    const result = await service.validateSujet({ now: new Date(), sujetId: sujet.id, requestingUserId: "admin1" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("PROPOSE");
  });

  it("a plain member cannot validate a proposal", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposeAsMember(service, groupId, projectId);

    const result = await service.validateSujet({ now: new Date(), sujetId: sujet.id, requestingUserId: "member2" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refusing without a motif is rejected", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposeAsMember(service, groupId, projectId);

    const result = await service.refuseSujet({ now: new Date(), sujetId: sujet.id, requestingUserId: "admin1", motif: "  " });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("MOTIF_REQUIRED");
  });

  it("refusing with a motif moves the sujet to REFUSE", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposeAsMember(service, groupId, projectId);

    const result = await service.refuseSujet({ now: new Date(),
      sujetId: sujet.id,
      requestingUserId: "admin1",
      motif: "Hors périmètre du groupe",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("REFUSE");
      expect(result.value.refusMotif).toBe("Hors périmètre du groupe");
    }
  });
});

describe("openVoteInteret / openDebatDirectly — Administrateur uniquement, depuis PROPOSE", () => {
  async function proposedByAdmin(service: ReturnType<typeof createSujetService>, groupId: string, projectId: string) {
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "admin1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");
    return proposed.value;
  }

  it("lets an administrator open the vote d'intérêt, locking a 7-day deadline", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposedByAdmin(service, groupId, projectId);
    const now = new Date("2026-01-01T10:00:00Z");

    const result = await service.openVoteInteret({ sujetId: sujet.id, requestingUserId: "admin1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("VOTE_INTERET");
      expect(result.value.voteInteretDeadlineAt?.toISOString()).toBe("2026-01-08T10:00:00.000Z");
    }
  });

  it("forbids a moderator from opening the vote d'intérêt", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposedByAdmin(service, groupId, projectId);

    const result = await service.openVoteInteret({ sujetId: sujet.id, requestingUserId: "modo1", now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a plain member from opening the vote d'intérêt", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposedByAdmin(service, groupId, projectId);

    const result = await service.openVoteInteret({ sujetId: sujet.id, requestingUserId: "member1", now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("lets an administrator open the débat directly, locking a 21-day deadline", async () => {
    const { service, groupId, projectId } = await setup();
    const sujet = await proposedByAdmin(service, groupId, projectId);
    const now = new Date("2026-01-01T10:00:00Z");

    const result = await service.openDebatDirectly({ sujetId: sujet.id, requestingUserId: "admin1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("DEBAT");
      expect(result.value.debatDeadlineAt?.toISOString()).toBe("2026-01-22T10:00:00.000Z");
    }
  });
});

describe("voteInteret — participation visible, répartition cachée, vote modifiable (R-611/612)", () => {
  async function openedForVote(service: ReturnType<typeof createSujetService>, groupId: string, projectId: string, now: Date) {
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "admin1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");
    const opened = await service.openVoteInteret({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
    if (!opened.ok) throw new Error("setup failed");
    return opened.value;
  }

  it("records a vote and allows changing it before the deadline", async () => {
    const { service, groupId, projectId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, now);

    const first = await service.voteInteret({ sujetId: sujet.id, requestingUserId: "member1", valeur: "NON", now });
    expect(first.ok).toBe(true);

    const changed = await service.voteInteret({ sujetId: sujet.id, requestingUserId: "member1", valeur: "OUI", now });
    expect(changed.ok).toBe(true);
    if (changed.ok) expect(changed.value.valeur).toBe("OUI");
  });

  it("hides the Oui/Non breakdown while the vote is open, but shows participant count", async () => {
    const { service, groupId, projectId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, now);
    await service.voteInteret({ sujetId: sujet.id, requestingUserId: "member1", valeur: "OUI", now });

    const summary = await service.getVoteInteretSummary({ sujetId: sujet.id, requestingUserId: "member2", now });
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.value.participantCount).toBe(1);
      expect(summary.value.breakdown).toBeNull();
    }
  });

  it("forbids a non-active member from voting", async () => {
    const { service, groupId, projectId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, now);

    const result = await service.voteInteret({ sujetId: sujet.id, requestingUserId: "pending1", valeur: "OUI", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("transition paresseuse VOTE_INTERET -> DEBAT / PAS_RETENU (horloge injectée)", () => {
  async function openedForVote(service: ReturnType<typeof createSujetService>, groupId: string, projectId: string, now: Date) {
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "admin1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");
    const opened = await service.openVoteInteret({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
    if (!opened.ok) throw new Error("setup failed");
    return opened.value;
  }

  it("moves to DEBAT once read after the deadline, when threshold and majority are met", async () => {
    const { service, groupId, projectId } = await setup();
    const opensAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, opensAt);

    // 10 membres actifs ; 1 vote Oui (10% de participation, majorité de Oui).
    await service.voteInteret({ sujetId: sujet.id, requestingUserId: "member1", valeur: "OUI", now: opensAt });

    const afterDeadline = new Date(opensAt.getTime() + 8 * 24 * 60 * 60 * 1000); // 8 jours plus tard
    const result = await service.getSujet({ sujetId: sujet.id, requestingUserId: "member1", now: afterDeadline });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("DEBAT");
  });

  it("sets debatOuvertAt/debatDeadlineAt (21-day display hint) when it moves to DEBAT via the vote d'interet", async () => {
    const { service, groupId, projectId } = await setup();
    const opensAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, opensAt);
    await service.voteInteret({ sujetId: sujet.id, requestingUserId: "member1", valeur: "OUI", now: opensAt });

    const afterDeadline = new Date(opensAt.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.getSujet({ sujetId: sujet.id, requestingUserId: "member1", now: afterDeadline });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("DEBAT");
      expect(result.value.debatOuvertAt?.toISOString()).toBe(afterDeadline.toISOString());
      expect(result.value.debatDeadlineAt?.toISOString()).toBe(
        new Date(afterDeadline.getTime() + 21 * 24 * 60 * 60 * 1000).toISOString(),
      );
    }
  });

  it("moves to PAS_RETENU once read after the deadline, when the threshold is not met", async () => {
    const { service, groupId, projectId } = await setup();
    const opensAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, opensAt);
    // Aucun vote : participation nulle.

    const afterDeadline = new Date(opensAt.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.getSujet({ sujetId: sujet.id, requestingUserId: "member1", now: afterDeadline });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("PAS_RETENU");
  });

  it("does not transition before the deadline", async () => {
    const { service, groupId, projectId } = await setup();
    const opensAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, opensAt);

    const beforeDeadline = new Date(opensAt.getTime() + 1 * 24 * 60 * 60 * 1000);
    const result = await service.getSujet({ sujetId: sujet.id, requestingUserId: "member1", now: beforeDeadline });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("VOTE_INTERET");
  });

  it("reveals the Oui/Non breakdown once the vote is resolved (read after the deadline)", async () => {
    const { service, groupId, projectId } = await setup();
    const opensAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, opensAt);
    await service.voteInteret({ sujetId: sujet.id, requestingUserId: "member1", valeur: "OUI", now: opensAt });

    const afterDeadline = new Date(opensAt.getTime() + 8 * 24 * 60 * 60 * 1000);
    await service.getSujet({ sujetId: sujet.id, requestingUserId: "member1", now: afterDeadline });

    const summary = await service.getVoteInteretSummary({ sujetId: sujet.id, requestingUserId: "member2", now: afterDeadline });
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.value.breakdown).toEqual({ oui: 1, non: 0 });
    }
  });

  it("a vote attempted after the deadline (transition not yet resolved) is refused, not silently accepted", async () => {
    const { service, groupId, projectId } = await setup();
    const opensAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await openedForVote(service, groupId, projectId, opensAt);

    const afterDeadline = new Date(opensAt.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.voteInteret({
      sujetId: sujet.id,
      requestingUserId: "member1",
      valeur: "OUI",
      now: afterDeadline,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_OPEN");
  });
});

describe("avis général Pour/Contre/Sans avis (R-630 à R-634)", () => {
  async function inDebat(service: ReturnType<typeof createSujetService>, groupId: string, projectId: string, now: Date) {
    const proposed = await service.proposeSujet({ now: new Date(),
      groupId,
      projectId,
      requestingUserId: "admin1",
      title: "Titre",
      description: "Description",
    });
    if (!proposed.ok) throw new Error("setup failed");
    const opened = await service.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
    if (!opened.ok) throw new Error("setup failed");
    return opened.value;
  }

  it("the breakdown is hidden until the requesting user has given their own avis", async () => {
    const { service, groupId, projectId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const sujet = await inDebat(service, groupId, projectId, now);
    await service.giveAvis({ sujetId: sujet.id, requestingUserId: "member1", valeur: "POUR", now });

    const summary = await service.getAvisSummary({ sujetId: sujet.id, requestingUserId: "member2", now });
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.value.hasGiven).toBe(false);
      expect(summary.value.breakdown).toBeNull();
    }
  });

  it("the breakdown becomes visible once the user has given their own avis (even Sans avis)", async () => {
    const { service, groupId, projectId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const sujet = await inDebat(service, groupId, projectId, now);
    await service.giveAvis({ sujetId: sujet.id, requestingUserId: "member1", valeur: "POUR", now });
    await service.giveAvis({ sujetId: sujet.id, requestingUserId: "member2", valeur: "SANS_AVIS", now });

    const summary = await service.getAvisSummary({ sujetId: sujet.id, requestingUserId: "member2", now });
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.value.hasGiven).toBe(true);
      expect(summary.value.breakdown).toEqual({ pour: 1, contre: 0, sansAvis: 1 });
    }
  });

  it("is modifiable while the débat is open", async () => {
    const { service, groupId, projectId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const sujet = await inDebat(service, groupId, projectId, now);
    await service.giveAvis({ sujetId: sujet.id, requestingUserId: "member1", valeur: "POUR", now });
    const changed = await service.giveAvis({ sujetId: sujet.id, requestingUserId: "member1", valeur: "CONTRE", now });
    expect(changed.ok).toBe(true);
    if (changed.ok) expect(changed.value.valeur).toBe("CONTRE");
  });
});
