import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createModerationService } from "../src/domain/moderationService";
import { createSujetService } from "../src/domain/sujetService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "admin2", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member3", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member4", groupId: group.id, role: "MEMBRE", status: "ACTIF" });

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

  const argument = await argumentService.createArgument({
    sujetId: debat.value.id,
    requestingUserId: "member1",
    orientation: "POUR",
    text: "Ça protège les abeilles",
    now,
  });
  if (!argument.ok) throw new Error("setup failed");

  return { groupRepo, moderationRepo, argumentRepo, moderationService, groupId: group.id, sujetId: debat.value.id, argumentId: argument.value.id, now };
}

describe("reportContent — signalement et masquage automatique (R-130/R-1250)", () => {
  it("creates a signalement for an active member", async () => {
    const { moderationService, argumentId, now } = await setup();
    const result = await moderationService.reportContent({
      contentType: "ARGUMENT",
      contentId: argumentId,
      requestingUserId: "member2",
      motif: "INSULTE",
      now,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.autoMasked).toBe(false);
      expect(result.value.signalement.statut).toBe("EN_ATTENTE");
    }
  });

  it("forbids a non-member from reporting", async () => {
    const { moderationService, argumentId, now } = await setup();
    const result = await moderationService.reportContent({
      contentType: "ARGUMENT",
      contentId: argumentId,
      requestingUserId: "stranger",
      motif: "INSULTE",
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("rejects a second report of the same content by the same reporter", async () => {
    const { moderationService, argumentId, now } = await setup();
    await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member2", motif: "INSULTE", now });
    const second = await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member2", motif: "AUTRE", now });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_REPORTED");
  });

  it("auto-masks only once the default threshold (3 distinct reporters) is reached", async () => {
    const { moderationService, argumentRepo, argumentId, now } = await setup();
    await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member2", motif: "INSULTE", now });
    let argument = await argumentRepo.findArgumentById(argumentId);
    expect(argument?.masqueAt).toBeNull();

    await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member3", motif: "HORS_SUJET", now });
    argument = await argumentRepo.findArgumentById(argumentId);
    expect(argument?.masqueAt).toBeNull();

    const third = await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member4", motif: "AUTRE", now });
    expect(third.ok).toBe(true);
    if (third.ok) expect(third.value.autoMasked).toBe(true);
    argument = await argumentRepo.findArgumentById(argumentId);
    expect(argument?.masqueAt).not.toBeNull();
    expect(argument?.masqueAutomatique).toBe(true);
  });

  it("rejects a 4th report from one of the first 3 reporters (unique constraint, not a double auto-mask)", async () => {
    const { moderationService, argumentId, now } = await setup();
    await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member2", motif: "INSULTE", now });
    await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member3", motif: "HORS_SUJET", now });
    await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member4", motif: "AUTRE", now });

    const fourth = await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member2", motif: "AUTRE", now });
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) expect(fourth.error).toBe("ALREADY_REPORTED");
  });
});

describe("treatSignalement — traitement individuel (R-130)", () => {
  async function reportOnce(setupResult: Awaited<ReturnType<typeof setup>>) {
    const { moderationService, argumentId, now } = setupResult;
    const reported = await moderationService.reportContent({ contentType: "ARGUMENT", contentId: argumentId, requestingUserId: "member2", motif: "INSULTE", now });
    if (!reported.ok) throw new Error("setup failed");
    return reported.value.signalement.id;
  }

  it("forbids a plain member from treating a signalement", async () => {
    const result = await setup();
    const signalementId = await reportOnce(result);
    const treated = await result.moderationService.treatSignalement({
      signalementId,
      requestingUserId: "member1",
      action: "MASQUE",
      now: result.now,
    });
    expect(treated.ok).toBe(false);
    if (!treated.ok) expect(treated.error).toBe("FORBIDDEN");
  });

  it("allows a moderator to mask the content and journals the action", async () => {
    const result = await setup();
    const signalementId = await reportOnce(result);
    const treated = await result.moderationService.treatSignalement({
      signalementId,
      requestingUserId: "modo1",
      action: "MASQUE",
      motif: "Propos insultants",
      now: result.now,
    });
    expect(treated.ok).toBe(true);
    const argument = await result.argumentRepo.findArgumentById(result.argumentId);
    expect(argument?.masqueAt).not.toBeNull();
    expect(argument?.masqueAutomatique).toBe(false);

    const journal = await result.moderationRepo.listJournalForGroup(result.groupId);
    expect(journal.some((j) => j.type === "SIGNALEMENT_TRAITE")).toBe(true);
  });

  it("rejects treating the same signalement twice (optimistic concurrency guard)", async () => {
    const result = await setup();
    const signalementId = await reportOnce(result);
    await result.moderationService.treatSignalement({ signalementId, requestingUserId: "modo1", action: "IGNORE", now: result.now });
    const second = await result.moderationService.treatSignalement({ signalementId, requestingUserId: "modo1", action: "MASQUE", now: result.now });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_TREATED");
  });
});

describe("revealIdentite — résolution Q-01, réservé à un administrateur, journalisé", () => {
  it("forbids a moderator from revealing identity", async () => {
    const result = await setup();
    const reported = await result.moderationService.reportContent({ contentType: "ARGUMENT", contentId: result.argumentId, requestingUserId: "member2", motif: "INSULTE", now: result.now });
    if (!reported.ok) throw new Error("setup failed");
    const revealed = await result.moderationService.revealIdentite({ signalementId: reported.value.signalement.id, requestingUserId: "modo1", now: result.now });
    expect(revealed.ok).toBe(false);
    if (!revealed.ok) expect(revealed.error).toBe("FORBIDDEN");
  });

  it("allows an administrator to reveal the real author and journals it", async () => {
    const result = await setup();
    const reported = await result.moderationService.reportContent({ contentType: "ARGUMENT", contentId: result.argumentId, requestingUserId: "member2", motif: "INSULTE", now: result.now });
    if (!reported.ok) throw new Error("setup failed");
    const revealed = await result.moderationService.revealIdentite({ signalementId: reported.value.signalement.id, requestingUserId: "admin1", now: result.now });
    expect(revealed.ok).toBe(true);
    if (revealed.ok) expect(revealed.value.authorUserId).toBe("member1");

    const journal = await result.moderationRepo.listJournalForGroup(result.groupId);
    expect(journal.some((j) => j.type === "IDENTITE_REVELEE")).toBe(true);
  });
});

describe("applySanction — modération graduée (R-131/§4.2)", () => {
  it("allows a moderator to apply an Avertissement", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "AVERTISSEMENT",
      motif: "Premier avertissement",
      requestingUserId: "modo1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);
  });

  it("allows a moderator to apply a Restriction scoped to a sujet", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId: result.sujetId,
      requestingUserId: "modo1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);
    if (sanction.ok) {
      expect(sanction.value.sujetId).toBe(result.sujetId);
      expect(sanction.value.expireAt).toEqual(new Date(result.now.getTime() + 7 * 24 * 60 * 60 * 1000));
    }
  });

  it("rejects a Restriction without a sujetId", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "motif",
      dureeJours: 7,
      requestingUserId: "modo1",
      now: result.now,
    });
    expect(sanction.ok).toBe(false);
    if (!sanction.ok) expect(sanction.error).toBe("RESTRICTION_REQUIRES_SUJET_AND_DUREE");
  });

  it("forbids a moderator from applying a Suspension", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "SUSPENSION",
      motif: "Récidive",
      dureeJours: 7,
      requestingUserId: "modo1",
      now: result.now,
    });
    expect(sanction.ok).toBe(false);
    if (!sanction.ok) expect(sanction.error).toBe("FORBIDDEN");
  });

  it("forbids a moderator from applying an Exclusion", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "EXCLUSION",
      motif: "Récidive grave",
      requestingUserId: "modo1",
      now: result.now,
    });
    expect(sanction.ok).toBe(false);
    if (!sanction.ok) expect(sanction.error).toBe("FORBIDDEN");
  });

  it("allows an administrator to suspend a member, who then becomes non-active group-wide", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "SUSPENSION",
      motif: "Récidive",
      dureeJours: 7,
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);

    const membershipDuring = await result.groupRepo.findMembership("member1", result.groupId, result.now);
    expect(membershipDuring?.status).toBe("SUSPENDU");

    const membershipAfterExpiry = await result.groupRepo.findMembership(
      "member1",
      result.groupId,
      new Date(result.now.getTime() + 8 * 24 * 60 * 60 * 1000),
    );
    expect(membershipAfterExpiry?.status).toBe("ACTIF");
  });

  it("allows an administrator to exclude a member permanently (reuses PARTI + exclu)", async () => {
    const result = await setup();
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "EXCLUSION",
      motif: "Récidive grave",
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);
    const membership = await result.groupRepo.findMembership("member1", result.groupId, result.now);
    expect(membership?.status).toBe("PARTI");
    expect(membership?.exclu).toBe(true);
  });
});

describe("applySanction EXCLUSION — jamais zéro administrateur", () => {
  it("refuse d'exclure le dernier administrateur actif (LAST_ADMIN) sans créer de sanction ni modifier le membre", async () => {
    const result = await setup();
    const first = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "admin2",
      niveau: "EXCLUSION",
      motif: "Abus",
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(first.ok).toBe(true);
    const before = (await result.moderationRepo.listSanctionsForGroup(result.groupId)).length;
    const second = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "admin1",
      niveau: "EXCLUSION",
      motif: "Auto-exclusion",
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("LAST_ADMIN");
    expect((await result.moderationRepo.listSanctionsForGroup(result.groupId)).length).toBe(before);
    expect((await result.groupRepo.findMembership("admin1", result.groupId, result.now))?.status).toBe("ACTIF");
  });
});

describe("contestSanction / examineContestation — R-1260 à R-1263", () => {
  async function sanctionMember1(result: Awaited<ReturnType<typeof setup>>) {
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId: result.sujetId,
      requestingUserId: "admin1",
      now: result.now,
    });
    if (!sanction.ok) throw new Error("setup failed");
    return sanction.value.id;
  }

  it("forbids anyone other than the sanctioned member from contesting", async () => {
    const result = await setup();
    const sanctionId = await sanctionMember1(result);
    const contested = await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member2", commentaire: "Ce n'était pas moi", now: result.now });
    expect(contested.ok).toBe(false);
    if (!contested.ok) expect(contested.error).toBe("FORBIDDEN");
  });

  it("allows the sanctioned member to contest once", async () => {
    const result = await setup();
    const sanctionId = await sanctionMember1(result);
    const contested = await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member1", commentaire: "Je conteste", now: result.now });
    expect(contested.ok).toBe(true);
    if (contested.ok) expect(contested.value.contestationStatut).toBe("EN_ATTENTE");
  });

  it("rejects a second contestation of the same sanction", async () => {
    const result = await setup();
    const sanctionId = await sanctionMember1(result);
    await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member1", commentaire: "Je conteste", now: result.now });
    const second = await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member1", commentaire: "Encore", now: result.now });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_CONTESTED");
  });

  it("requires an administrator different from the one who sanctioned, when several exist", async () => {
    const result = await setup();
    const sanctionId = await sanctionMember1(result);
    await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member1", commentaire: "Je conteste", now: result.now });

    const sameAdmin = await result.moderationService.examineContestation({
      sanctionId,
      requestingUserId: "admin1",
      decision: "MAINTENUE",
      reponse: "Je maintiens ma propre sanction",
      now: result.now,
    });
    expect(sameAdmin.ok).toBe(false);
    if (!sameAdmin.ok) expect(sameAdmin.error).toBe("FORBIDDEN");

    const otherAdmin = await result.moderationService.examineContestation({
      sanctionId,
      requestingUserId: "admin2",
      decision: "MAINTENUE",
      reponse: "Sanction maintenue après examen",
      now: result.now,
    });
    expect(otherAdmin.ok).toBe(true);
    if (otherAdmin.ok) expect(otherAdmin.value.contestationStatut).toBe("MAINTENUE");

    const journal = await result.moderationRepo.listJournalForGroup(result.groupId);
    const entry = journal.find((j) => j.type === "CONTESTATION_EXAMINEE");
    expect(entry).toBeTruthy();
  });

  it("allows the same (sole) administrator to re-examine when there is only one in the group", async () => {
    const sanctions: Sanction[] = [];
    const groupRepo = new MemoryGroupRepo({ sanctions });
    const moderationRepo = new MemoryModerationRepo({ sanctions });
    const projectRepo = new MemoryProjectRepo();
    const sujetRepo = new MemorySujetRepo();
    const argumentRepo = new MemoryArgumentRepo();
    const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
    const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });

    const group = await groupRepo.createGroup({ name: "Petit village" });
    await groupRepo.createMembership({ userId: "soleAdmin", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "soleAdmin" });
    const proposed = await sujetService.proposeSujet({ now: new Date(), groupId: group.id, projectId: project.id, requestingUserId: "soleAdmin", title: "T", description: "D" });
    if (!proposed.ok) throw new Error("setup failed");
    const now = new Date("2026-01-01T10:00:00Z");

    const sanction = await moderationService.applySanction({
      groupId: group.id,
      targetUserId: "member1",
      niveau: "AVERTISSEMENT",
      motif: "motif",
      requestingUserId: "soleAdmin",
      now,
    });
    if (!sanction.ok) throw new Error("setup failed");
    await moderationService.contestSanction({ sanctionId: sanction.value.id, requestingUserId: "member1", commentaire: "Je conteste", now });

    const examined = await moderationService.examineContestation({
      sanctionId: sanction.value.id,
      requestingUserId: "soleAdmin",
      decision: "ANNULEE",
      reponse: "Après réflexion, j'annule",
      now,
    });
    expect(examined.ok).toBe(true);
    if (examined.ok) {
      expect(examined.value.contestationStatut).toBe("ANNULEE");
    }
    const journal = await moderationRepo.listJournalForGroup(group.id);
    const entry = journal.find((j) => j.type === "CONTESTATION_EXAMINEE");
    expect(entry?.resumeJson).toMatchObject({ sameAdminAsApplied: true });
  });

  it("rejects reducing a sanction to a duration greater than or equal to the original", async () => {
    const result = await setup();
    const sanctionId = await sanctionMember1(result);
    await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member1", commentaire: "Je conteste", now: result.now });
    const reduced = await result.moderationService.examineContestation({
      sanctionId,
      requestingUserId: "admin2",
      decision: "REDUITE",
      reponse: "Réduction",
      nouvelleDureeJours: 7,
      now: result.now,
    });
    expect(reduced.ok).toBe(false);
    if (!reduced.ok) expect(reduced.error).toBe("INVALID_INPUT");
  });

  it("accepts reducing a sanction to a shorter duration", async () => {
    const result = await setup();
    const sanctionId = await sanctionMember1(result);
    await result.moderationService.contestSanction({ sanctionId, requestingUserId: "member1", commentaire: "Je conteste", now: result.now });
    const reduced = await result.moderationService.examineContestation({
      sanctionId,
      requestingUserId: "admin2",
      decision: "REDUITE",
      reponse: "Réduction à 3 jours",
      nouvelleDureeJours: 3,
      now: result.now,
    });
    expect(reduced.ok).toBe(true);
    if (reduced.ok) {
      expect(reduced.value.dureeJours).toBe(3);
      expect(reduced.value.expireAt).toEqual(new Date(result.now.getTime() + 3 * 24 * 60 * 60 * 1000));
    }
  });
});

describe("listSignalementsForGroup / getJournal — réservés aux admins/modérateurs (R-842)", () => {
  it("forbids a plain member from listing signalements", async () => {
    const result = await setup();
    const listed = await result.moderationService.listSignalementsForGroup({ groupId: result.groupId, requestingUserId: "member1", now: result.now });
    expect(listed.ok).toBe(false);
    if (!listed.ok) expect(listed.error).toBe("FORBIDDEN");
  });

  it("forbids a plain member from reading the moderation journal", async () => {
    const result = await setup();
    const journal = await result.moderationService.getJournal({ groupId: result.groupId, requestingUserId: "member1", now: result.now });
    expect(journal.ok).toBe(false);
    if (!journal.ok) expect(journal.error).toBe("FORBIDDEN");
  });

  it("allows a moderator to list signalements and read the journal", async () => {
    const result = await setup();
    await result.moderationService.reportContent({ contentType: "ARGUMENT", contentId: result.argumentId, requestingUserId: "member2", motif: "INSULTE", now: result.now });
    const listed = await result.moderationService.listSignalementsForGroup({ groupId: result.groupId, requestingUserId: "modo1", now: result.now });
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.value.length).toBe(1);

    const journal = await result.moderationService.getJournal({ groupId: result.groupId, requestingUserId: "modo1", now: result.now });
    expect(journal.ok).toBe(true);
  });
});
