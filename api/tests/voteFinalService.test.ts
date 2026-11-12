import { describe, expect, it, vi } from "vitest";
import { VoteSealingBlockedError } from "../src/domain/voteSecret";
import { createArgumentService } from "../src/domain/argumentService";
import { createChoixService } from "../src/domain/choixService";
import { createCompteRenduService } from "../src/domain/compteRenduService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { MemoryRealtime } from "./support/memoryRealtime";
import { createPointAccordService } from "../src/domain/pointAccordService";
import { createProblemeService } from "../src/domain/problemeService";
import { createQuestionService } from "../src/domain/questionService";
import { createSujetService } from "../src/domain/sujetService";
import { ProjectClosedError } from "../src/domain/repositories";
import { createVoteFinalService } from "../src/domain/voteFinalService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryCompteRenduRepo } from "./support/memoryCompteRenduRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryPointAccordRepo } from "./support/memoryPointAccordRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryQuestionRepo } from "./support/memoryQuestionRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";
import { MemoryVoteFinalRepo } from "./support/memoryVoteFinalRepo";

const NOW = new Date("2026-01-01T10:00:00Z");

async function setup(activeMemberCount = 20, realtime?: MemoryRealtime) {
  const groupRepoForInvalidation = new MemoryGroupRepo();
  const homeInvalidator = realtime ? createHomeInvalidator({ groupRepo: groupRepoForInvalidation, realtime }) : undefined;
  const groupRepo = groupRepoForInvalidation;
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();
  const questionRepo = new MemoryQuestionRepo();
  const problemeRepo = new MemoryProblemeRepo();
  const choixRepo = new MemoryChoixRepo();
  const pointAccordRepo = new MemoryPointAccordRepo();
  const compteRenduRepo = new MemoryCompteRenduRepo();
  const voteFinalRepo = new MemoryVoteFinalRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo });
  const questionService = createQuestionService({ groupRepo, sujetRepo, questionRepo });
  const problemeService = createProblemeService({ groupRepo, sujetRepo, problemeRepo });
  const choixService = createChoixService({ groupRepo, sujetRepo, choixRepo });
  const pointAccordService = createPointAccordService({ groupRepo, sujetRepo, argumentRepo, pointAccordRepo });
  const compteRenduService = createCompteRenduService({
    groupRepo,
    sujetRepo,
    compteRenduRepo,
    questionRepo,
    problemeRepo,
    choixRepo,
    argumentService,
    questionService,
    problemeService,
    choixService,
    pointAccordService,
    homeInvalidator,
  });
  const voteFinalService = createVoteFinalService({ groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo, homeInvalidator });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  const voterIds: string[] = [];
  for (let i = 0; i < activeMemberCount; i += 1) {
    const id = `voter${i}`;
    voterIds.push(id);
    await groupRepo.createMembership({ userId: id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  }
  await groupRepo.createMembership({ userId: "suspendu1", groupId: group.id, role: "MEMBRE", status: "SUSPENDU" });
  // countActiveMembers (quorum/avertissement) : admin1 + les `activeMemberCount` votants (le compte Suspendu n'est jamais Actif).
  sujetRepo.activeMembersByGroup[group.id] = activeMemberCount + 1;

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: "admin1",
    title: "Rénover la place",
    description: "Faut-il rénover la place centrale ?",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now: NOW });
  if (!debat.ok) throw new Error("setup failed");
  const sujetId = debat.value.id;
  const closed = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
  if (!closed.ok) throw new Error("setup failed");
  const approved = await compteRenduService.approveAndPublish({ compteRenduId: closed.value.id, requestingUserId: "admin1", now: NOW });
  if (!approved.ok) throw new Error("setup failed");

  return { groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo, voteFinalService, sujetId, voterIds, group };
}

describe("voteFinalService — invalidation de l'accueil", () => {
  it("l'ouverture du vote final previent tous les membres actifs, le vote ne previent que le votant", async () => {
    const realtime = new MemoryRealtime();
    const { voteFinalService, sujetId, voterIds } = await setup(3, realtime);
    expect(realtime.published.filter((e) => e.kind === "home").map((e) => e.targetUserIds.length)).toContain(4);
    realtime.published.length = 0;
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW });
    expect(realtime.published.map((e) => e.targetUserIds)).toEqual([[voterIds[0]]]);
  });
});

describe("voteFinalService.castVote (secret, R-80/81)", () => {
  it("renvoie PROJECT_CLOSED si le dépôt refuse l écriture parce que le projet vient d être clos (garde atomique)", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup();
    voteFinalRepo.castVote = async () => {
      throw new ProjectClosedError();
    };
    const result = await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("PROJECT_CLOSED");
  });

  it("refuses a non-active member", async () => {
    const { voteFinalService, sujetId } = await setup();
    const result = await voteFinalService.castVote({ sujetId, requestingUserId: "suspendu1", valeur: "POUR", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("accepts a vote and never reveals the breakdown while the vote is open", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup();
    const result = await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.participantCount).toBe(1);
      expect(result.value.ownVote).toBe("POUR");
    }
  });

  it("is modifiable until the deadline", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup();
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW });
    const changed = await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "CONTRE", now: NOW });
    expect(changed.ok).toBe(true);
    if (changed.ok) expect(changed.value.participantCount).toBe(1);
  });
});

describe("voteFinalService — secret pendant le vote, même par lecture directe", () => {
  it("getResults shows participation only, no tally, while the vote is still open", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup();
    for (const id of voterIds.slice(0, 6)) {
      await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    }
    const result = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.revealed).toBe(false);
      expect(result.value.tally).toBeNull();
      expect(result.value.participantCount).toBe(6);
    }
  });
});

describe("voteFinalService — clôture, quorum et majorité (20 votants actifs)", () => {
  it("reveals a Validé verdict once the deadline passes with majority Pour and quorum reached", async () => {
    const { voteFinalService, sujetRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    for (const id of voterIds.slice(6, 8)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "CONTRE", now: NOW });
    // 8 votes exprimés sur 20 => 40% quorum, 6 Pour > 2 Contre => Validé.
    const after = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: after });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.revealed).toBe(true);
      expect(result.value.verdict).toBe("VALIDE");
      expect(result.value.tally).toEqual({ pour: 6, contre: 2, abstention: 0 });
    }
    const sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.status).toBe("VALIDE");
  });

  it("refuses au vote (quorum non atteint) when participation is below 20%", async () => {
    const { voteFinalService, sujetRepo, sujetId, voterIds } = await setup(20);
    // Seulement 2 votes sur 20 => 10% < 20%.
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW });
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[1]!, valeur: "CONTRE", now: NOW });
    const after = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: after });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.verdict).toBe("REFUSE_AU_VOTE");
      expect(result.value.motif).toBe("QUORUM_NON_ATTEINT");
    }
    const sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.status).toBe("REFUSE_AU_VOTE");
  });

  it("prolongs once on an exact tie with quorum reached, then refuses if the tie persists", async () => {
    const { voteFinalService, sujetRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 4)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    for (const id of voterIds.slice(4, 8)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "CONTRE", now: NOW });
    const afterFirstDeadline = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);
    const firstResult = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: afterFirstDeadline });
    expect(firstResult.ok).toBe(true);
    if (firstResult.ok) expect(firstResult.value.revealed).toBe(false); // prolongé, toujours ouvert

    let sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.status).toBe("VOTE_FINAL");
    expect(sujet?.voteFinalProlongeAt).not.toBeNull();

    // Toujours égalité après la prolongation.
    const afterProlongation = new Date((sujet!.voteFinalDeadline as Date).getTime() + 1000);
    const secondResult = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: afterProlongation });
    expect(secondResult.ok).toBe(true);
    if (secondResult.ok) {
      expect(secondResult.value.revealed).toBe(true);
      expect(secondResult.value.verdict).toBe("REFUSE_AU_VOTE");
      expect(secondResult.value.motif).toBe("EGALITE_PERSISTANTE");
    }
    sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.status).toBe("REFUSE_AU_VOTE");
  });
});

describe("voteFinalService — commentaires anonymes et masquage (R-940 à R-945)", () => {
  it("hides individual comments for a camp with fewer than 5 voters", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup(20);
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", commentaire: "Oui !", now: NOW });
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[1]!, valeur: "CONTRE", commentaire: "Non !", now: NOW });
    for (const id of voterIds.slice(2, 10)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    const after = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: after });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.commentsByReponse?.CONTRE.count).toBe(1);
      expect(result.value.commentsByReponse?.CONTRE.comments).toBeNull();
      expect(result.value.commentsByReponse?.POUR.comments).not.toBeNull();
    }
  });

  it("lets an administrator mask a comment, shown as masked to everyone afterwards", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 5)) {
      await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", commentaire: `commentaire-${id}`, now: NOW });
    }
    // Les bulletins n'existent qu'apres le scellement a la cloture : on cloture d'abord (premiere lecture apres l'echeance).
    const after = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: after });
    const voteToMask = (await voteFinalRepo.listBallots(sujetId))[0]!;
    const masked = await voteFinalService.maskComment({ voteId: voteToMask.id, requestingUserId: "admin1", motif: "Injurieux", now: after });
    expect(masked.ok).toBe(true);

    const result = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: after });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const maskedEntry = result.value.commentsByReponse?.POUR.comments?.find((c) => c.id === voteToMask.id);
      expect(maskedEntry?.masked).toBe(true);
      expect(maskedEntry?.text).toMatch(/masqué/);
    }
  });

  it("refuses a member (non-admin) from masking a comment", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", commentaire: "x", now: NOW });
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000) });
    const vote = (await voteFinalRepo.listBallots(sujetId))[0]!;
    const result = await voteFinalService.maskComment({ voteId: vote.id, requestingUserId: voterIds[1]!, motif: "Injurieux", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses masking the same comment twice (concurrency guard)", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", commentaire: "x", now: NOW });
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000) });
    const vote = (await voteFinalRepo.listBallots(sujetId))[0]!;
    await voteFinalService.maskComment({ voteId: vote.id, requestingUserId: "admin1", motif: "Injurieux", now: NOW });
    const second = await voteFinalService.maskComment({ voteId: vote.id, requestingUserId: "admin1", motif: "Encore", now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_MASKED");
  });
});

describe("voteFinalService — avertissement faible participation (R-980 à R-982b)", () => {
  it("warns below 10 active members", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup(8);
    const result = await voteFinalService.getParticipation({ sujetId, requestingUserId: voterIds[0]!, now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.warnLowParticipation).toBe(true);
  });

  it("does not warn at 10 or more", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup(20);
    const result = await voteFinalService.getParticipation({ sujetId, requestingUserId: voterIds[0]!, now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.warnLowParticipation).toBe(false);
  });
});

describe("voteFinalService — secret du vote final (tranche 14)", () => {
  const AFTER = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);

  it("pendant le vote, la personne retrouve son propre choix ; apres la cloture plus aucun lien personne - valeur (ownVote null)", async () => {
    const { voteFinalService, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    const open = await voteFinalService.getParticipation({ sujetId, requestingUserId: voterIds[0]!, now: NOW });
    expect(open.ok && open.value.ownVote).toBe("POUR");
    const closed = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER });
    expect(closed.ok).toBe(true);
    if (closed.ok) {
      expect(closed.value.revealed).toBe(true);
      expect(closed.value.tally).toEqual({ pour: 6, contre: 0, abstention: 0 });
      expect(closed.value.participantCount).toBe(6);
      expect(closed.value.ownVote).toBeNull();
      expect("ownPositionPercentage" in closed.value).toBe(false); // R-950 retire : le secret supprime le lien personne - valeur
    }
  });

  it("un vote apres la cloture est refuse (NOT_OPEN) et ne cree aucune participation", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER });
    const late = await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[10]!, valeur: "CONTRE", now: AFTER });
    expect(late.ok).toBe(false);
    if (!late.ok) expect(late.error).toBe("NOT_OPEN");
    expect(voteFinalRepo.participations.filter((p) => p.userId === voterIds[10])).toHaveLength(0);
  });

  it("un depot qui repond SEALED (cloture concurrente) donne NOT_OPEN", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    voteFinalRepo.castVote = async () => "SEALED";
    const r = await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("NOT_OPEN");
  });

  it("les resultats ne sont publies qu'apres le scellement : avant l'echeance aucun bulletin n'existe", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", commentaire: "c", now: NOW });
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: NOW });
    expect(voteFinalRepo.ballots).toHaveLength(0);
    expect(voteFinalRepo.seals).toHaveLength(0);
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER });
    expect(voteFinalRepo.ballots).toHaveLength(6);
    expect(voteFinalRepo.seals).toHaveLength(1);
  });

  it("prolongation (egalite avec quorum) : aucun scellement, les votes restent modifiables", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 4)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    for (const id of voterIds.slice(4, 8)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "CONTRE", now: NOW });
    await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER });
    expect(voteFinalRepo.seals).toHaveLength(0);
    expect(voteFinalRepo.ballots).toHaveLength(0);
    const changed = await voteFinalService.castVote({ sujetId, requestingUserId: voterIds[4]!, valeur: "POUR", now: AFTER });
    expect(changed.ok).toBe(true);
  });
});

describe("voteFinalService — conversion en attente et depouillement bloque (503)", () => {
  const AFTER = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);

  it("des anciens votes non convertis : vote, participation et resultats repondent CONVERSION_PENDING, rien n'est scelle", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    voteFinalRepo.legacyPendingSujets.add(sujetId);
    for (const call of [
      () => voteFinalService.castVote({ sujetId, requestingUserId: voterIds[0]!, valeur: "POUR", now: NOW }),
      () => voteFinalService.getParticipation({ sujetId, requestingUserId: voterIds[0]!, now: AFTER }),
      () => voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER }),
    ]) {
      const r = await call();
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("CONVERSION_PENDING");
    }
    expect(voteFinalRepo.seals).toHaveLength(0);
  });

  it("enveloppe illisible au scellement : SEALING_PENDING (jamais une exception), journal sans identifiant de personne, reprise ensuite", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    const real = voteFinalRepo.sealIfDecided.bind(voteFinalRepo);
    voteFinalRepo.sealIfDecided = async () => {
      throw new VoteSealingBlockedError(sujetId);
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("SEALING_PENDING");
    expect(log.mock.calls.flat().join(" ")).not.toContain(voterIds[0]!);
    log.mockRestore();
    voteFinalRepo.sealIfDecided = real;
    const again = await voteFinalService.getResults({ sujetId, requestingUserId: voterIds[0]!, now: AFTER });
    expect(again.ok && again.value.revealed).toBe(true);
  });
});

describe("voteFinalService.sweepDue — depouillement planifie (aucune consultation necessaire)", () => {
  const AFTER = new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000);

  it("scelle et cloture les votes dont l'echeance est passee, meme si personne ne consulte le sujet ; idempotent", async () => {
    const { voteFinalService, voteFinalRepo, sujetRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    expect(await voteFinalService.sweepDue({ now: NOW })).toBe(0); // pas encore echu
    expect(voteFinalRepo.seals).toHaveLength(0);
    expect(await voteFinalService.sweepDue({ now: AFTER })).toBe(1);
    expect(voteFinalRepo.seals).toHaveLength(1);
    expect((await sujetRepo.findSujetById(sujetId))?.status).toBe("VALIDE");
    expect(await voteFinalService.sweepDue({ now: AFTER })).toBe(0); // deja clos
    expect(voteFinalRepo.seals).toHaveLength(1);
  });

  it("un sujet bloque (enveloppe illisible, conversion en attente) n'empeche pas les autres et sera repris", async () => {
    const { voteFinalService, voteFinalRepo, sujetId, voterIds } = await setup(20);
    for (const id of voterIds.slice(0, 6)) await voteFinalService.castVote({ sujetId, requestingUserId: id, valeur: "POUR", now: NOW });
    voteFinalRepo.legacyPendingSujets.add(sujetId);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await voteFinalService.sweepDue({ now: AFTER })).toBe(0);
    log.mockRestore();
    expect(voteFinalRepo.seals).toHaveLength(0);
    voteFinalRepo.legacyPendingSujets.clear();
    expect(await voteFinalService.sweepDue({ now: AFTER })).toBe(1);
  });
});

describe("tache planifiee du vote final", () => {
  it("relance la conversion PUIS le depouillement, dans cet ordre", async () => {
    const { runVoteFinalSweep } = await import("../src/lib/voteFinalQueue");
    const order: string[] = [];
    const out = await runVoteFinalSweep(
      {
        voteFinalRepo: { convertLegacyVotes: async () => (order.push("conversion"), { converted: 1, sealed: 2, failed: 0, skippedOrphans: 0 }) },
        voteFinalService: { sweepDue: async () => (order.push("depouillement"), 3) },
      },
      NOW,
    );
    expect(order).toEqual(["conversion", "depouillement"]);
    expect(out).toEqual({ converted: 3, closed: 3 });
  });
});
