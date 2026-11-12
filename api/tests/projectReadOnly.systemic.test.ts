import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createChoixService } from "../src/domain/choixService";
import { createCompteRenduService } from "../src/domain/compteRenduService";
import { createPointAccordService } from "../src/domain/pointAccordService";
import { createProblemeService } from "../src/domain/problemeService";
import { createProjectService } from "../src/domain/projectService";
import { createQuestionService } from "../src/domain/questionService";
import { createRealisationService } from "../src/domain/realisationService";
import { createSujetService } from "../src/domain/sujetService";
import { createVoteFinalService } from "../src/domain/voteFinalService";
import { COMPTE_RENDU_SECTION_KEYS, type CompteRenduContenu, type Result } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryCompteRenduRepo } from "./support/memoryCompteRenduRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryPointAccordRepo } from "./support/memoryPointAccordRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryQuestionRepo } from "./support/memoryQuestionRepo";
import { MemoryRealisationRepo } from "./support/memoryRealisationRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";
import { MemoryVoteFinalRepo } from "./support/memoryVoteFinalRepo";

/**
 * Tranche 8 (R-320) : un projet clos est en LECTURE SEULE. Ce test parcourt
 * CHAQUE méthode d'écriture des services qui touchent aux sujets d'un projet
 * (sujet, argument, question, problème, choix, point d'accord, compte rendu,
 * vote final, réalisation) :
 *  - avant la clôture, aucune ne répond PROJECT_CLOSED (contrôle) ;
 *  - après la clôture, toutes répondent PROJECT_CLOSED, y compris pour un
 *    administrateur ;
 *  - un non-membre reçoit toujours FORBIDDEN (la clôture n'est pas révélée) ;
 *  - après réouverture, plus aucune ne répond PROJECT_CLOSED.
 * Exceptions assumées (modération et masquage d'un commentaire de vote) :
 * voir permissions.ts.
 */
const now = new Date("2026-10-15T10:00:00Z");
const vide = (titre: string) => ({ titre, lignes: [] });

async function codeOf(promise: Promise<Result<unknown, string>>): Promise<string> {
  const result = await promise;
  return result.ok ? "OK" : result.error;
}

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo({ projectRepo });
  const argumentRepo = new MemoryArgumentRepo();
  const questionRepo = new MemoryQuestionRepo();
  const problemeRepo = new MemoryProblemeRepo();
  const choixRepo = new MemoryChoixRepo();
  const pointAccordRepo = new MemoryPointAccordRepo();
  const compteRenduRepo = new MemoryCompteRenduRepo();
  const voteFinalRepo = new MemoryVoteFinalRepo();
  const realisationRepo = new MemoryRealisationRepo();

  const projectService = createProjectService({ groupRepo, projectRepo, sujetRepo });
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
  });
  const voteFinalService = createVoteFinalService({ groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo });
  const realisationService = createRealisationService({ groupRepo, sujetRepo, realisationRepo });

  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "author1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "admin1" });
  const mkSujet = (title: string) =>
    sujetRepo.createSujet({ projectId: project.id, groupId: group.id, title, description: "d", authorUserId: "author1", status: "DEBAT" });
  const sujet = await mkSujet("Sujet principal");

  const argument = await argumentRepo.createArgument({ sujetId: sujet.id, authorUserId: "author1", orientation: "POUR", text: "Une raison" });
  const question = await questionRepo.createQuestion({ sujetId: sujet.id, authorUserId: "author1", title: "Une question ?", now });
  const response = await questionRepo.addResponse({ questionId: question.id, authorUserId: "author1", text: "Une réponse", now });
  const probleme = await problemeRepo.createProbleme({ sujetId: sujet.id, authorUserId: "author1", title: "Un problème", now });
  const solution = await problemeRepo.createSolution({ problemeId: probleme.id, authorUserId: "author1", title: "Une solution", now });
  const { choix, options } = await choixRepo.createChoix({
    sujetId: sujet.id,
    authorUserId: "author1",
    title: "Un choix",
    options: ["A", "B"],
    voteDebutAt: now,
    now,
  });
  const item = await choixRepo.addAvantageInconvenient({
    choixOptionId: options[0]!.id,
    authorUserId: "author1",
    type: "AVANTAGE",
    text: "Un avantage",
    now,
  });
  const responsable = await realisationRepo.createResponsable({ sujetId: sujet.id, userId: "member1", proposedByUserId: "admin1", now });
  const tache = await realisationRepo.createTache({
    sujetId: sujet.id,
    titre: "Une tâche",
    type: "SIMPLE",
    description: null,
    echeance: null,
    chercheDeLAide: true,
    createdByUserId: "author1",
    now,
  });
  const creneau = await realisationRepo.createCreneau({
    tacheId: tache.id,
    debut: new Date("2026-11-01T10:00:00Z"),
    fin: new Date("2026-11-01T12:00:00Z"),
    placesDisponibles: 4,
  });
  const aide = await realisationRepo.createTacheAide({ tacheId: tache.id, userId: "member1", now });
  const contenu: CompteRenduContenu = {
    enBref: [],
    sections: {
      leSujet: vide("Le sujet"),
      voteInteret: vide("Vote d'intérêt"),
      participation: vide("Participation"),
      pointsAccord: vide("Points d'accord"),
      argumentsPour: vide("Pour"),
      argumentsContre: vide("Contre"),
      pointsDesaccord: vide("Points de désaccord"),
      positionsMinoritaires: vide("Positions minoritaires"),
      questionsReponses: vide("Questions"),
      problemesSolutions: vide("Problèmes"),
      choixTranches: vide("Choix"),
      propositionVote: vide("Proposition"),
    },
    resultatVote: null,
  };
  const compteRendu = await compteRenduRepo.create({ sujetId: sujet.id, contenu, relectureDeadline: new Date("2026-12-01T00:00:00Z"), now });
  const signalement = await compteRenduRepo.addSignalement({
    compteRenduId: compteRendu.id,
    sectionCle: COMPTE_RENDU_SECTION_KEYS[0]!,
    authorUserId: "author1",
    motif: "ERREUR",
    commentaire: "Erreur",
    now,
  });
  const sectionCle = COMPTE_RENDU_SECTION_KEYS[0]!;

  /** Chaque entrée : un appel d'écriture effectué par un administrateur (ou l'auteur quand le service l'exige). */
  const writes: Array<[string, (user: string) => Promise<Result<unknown, string>>]> = [
    ["sujetService.proposeSujet", (u) => sujetService.proposeSujet({ groupId: group.id, projectId: project.id, requestingUserId: u, title: "T", description: "D", now })],
    ["sujetService.validateSujet", (u) => sujetService.validateSujet({ sujetId: sujet.id, requestingUserId: u, now })],
    ["sujetService.refuseSujet", (u) => sujetService.refuseSujet({ sujetId: sujet.id, requestingUserId: u, motif: "non", now })],
    ["sujetService.openVoteInteret", (u) => sujetService.openVoteInteret({ sujetId: sujet.id, requestingUserId: u, now })],
    ["sujetService.openDebatDirectly", (u) => sujetService.openDebatDirectly({ sujetId: sujet.id, requestingUserId: u, now })],
    ["sujetService.voteInteret", (u) => sujetService.voteInteret({ sujetId: sujet.id, requestingUserId: u, valeur: "OUI", now })],
    ["sujetService.giveAvis", (u) => sujetService.giveAvis({ sujetId: sujet.id, requestingUserId: u, valeur: "POUR", now })],
    ["sujetService.updateSujetAnonymatMode", (u) => sujetService.updateSujetAnonymatMode({ sujetId: sujet.id, requestingUserId: u, mode: "ANONYME", now })],

    ["argumentService.createArgument", (u) => argumentService.createArgument({ sujetId: sujet.id, requestingUserId: u, orientation: "POUR", text: "x", now })],
    ["argumentService.reactToArgument", (u) => argumentService.reactToArgument({ argumentId: argument.id, requestingUserId: u, type: "D_ACCORD", now })],
    ["argumentService.replyToArgument", (u) => argumentService.replyToArgument({ argumentId: argument.id, requestingUserId: u, text: "x", now })],
    ["argumentService.editArgument", (u) => argumentService.editArgument({ argumentId: argument.id, requestingUserId: u === "admin1" ? "author1" : u, text: "y", detail: null, now })],
    ["argumentService.withdrawArgument", (u) => argumentService.withdrawArgument({ argumentId: argument.id, requestingUserId: u === "admin1" ? "author1" : u, now })],
    ["argumentService.preciseArgument", (u) => argumentService.preciseArgument({ argumentId: argument.id, requestingUserId: u === "admin1" ? "author1" : u, text: "y", now })],

    ["questionService.createQuestion", (u) => questionService.createQuestion({ sujetId: sujet.id, requestingUserId: u, title: "Q ?", now })],
    ["questionService.markInterest", (u) => questionService.markInterest({ questionId: question.id, requestingUserId: u, now })],
    ["questionService.respondToQuestion", (u) => questionService.respondToQuestion({ questionId: question.id, requestingUserId: u, text: "r", now })],
    ["questionService.supportResponse", (u) => questionService.supportResponse({ responseId: response.id, requestingUserId: u, now })],
    ["questionService.retainResponse", (u) => questionService.retainResponse({ questionId: question.id, responseId: response.id, requestingUserId: u === "admin1" ? "author1" : u, now })],
    ["questionService.closeManually", (u) => questionService.closeManually({ questionId: question.id, requestingUserId: u, outcome: "SANS_REPONSE", now })],

    ["problemeService.createProbleme", (u) => problemeService.createProbleme({ sujetId: sujet.id, requestingUserId: u, title: "P", now })],
    ["problemeService.giveAvis", (u) => problemeService.giveAvis({ problemeId: probleme.id, requestingUserId: u, valeur: "OUI", now })],
    ["problemeService.createSolution", (u) => problemeService.createSolution({ problemeId: probleme.id, requestingUserId: u, title: "S", now })],
    ["problemeService.proposeImprovement", (u) => problemeService.proposeImprovement({ solutionId: solution.id, requestingUserId: u, title: "S2", now })],
    ["problemeService.supportSolution", (u) => problemeService.supportSolution({ solutionId: solution.id, requestingUserId: u, now })],
    ["problemeService.replyToSolution", (u) => problemeService.replyToSolution({ solutionId: solution.id, requestingUserId: u, text: "r", now })],
    ["problemeService.closeManually", (u) => problemeService.closeManually({ problemeId: probleme.id, requestingUserId: u, outcome: "NON_RESOLU", now })],

    ["choixService.createChoix", (u) => choixService.createChoix({ sujetId: sujet.id, requestingUserId: u, title: "C", options: ["A", "B"], voteDebutAt: now, now })],
    ["choixService.addOption", (u) => choixService.addOption({ choixId: choix.id, requestingUserId: u, label: "C", now })],
    ["choixService.addAvantageInconvenient", (u) => choixService.addAvantageInconvenient({ choixOptionId: options[0]!.id, requestingUserId: u, type: "AVANTAGE", text: "a", now })],
    ["choixService.reactToAvantageInconvenient", (u) => choixService.reactToAvantageInconvenient({ itemId: item.id, requestingUserId: u, type: "D_ACCORD", now })],
    ["choixService.giveAvisRapide", (u) => choixService.giveAvisRapide({ choixId: choix.id, requestingUserId: u, optionId: options[0]!.id, jeNeSaisPas: false, now })],
    ["choixService.startVote", (u) => choixService.startVote({ choixId: choix.id, requestingUserId: u, now })],
    ["choixService.castVote", (u) => choixService.castVote({ choixId: choix.id, requestingUserId: u, optionIds: [options[0]!.id], lesDeuxConvient: false, aucuneConvient: false, now })],

    ["pointAccordService.validate", (u) => pointAccordService.validate({ argumentId: argument.id, requestingUserId: u, now })],

    ["voteFinalService.castVote", (u) => voteFinalService.castVote({ sujetId: sujet.id, requestingUserId: u, valeur: "POUR", now })],

    ["realisationService.designateResponsable", (u) => realisationService.designateResponsable({ sujetId: sujet.id, requestingUserId: u, userId: "author1", now })],
    ["realisationService.respondToResponsable", (u) => realisationService.respondToResponsable({ responsableId: responsable.id, requestingUserId: u === "admin1" ? "member1" : u, accept: true, now })],
    ["realisationService.createTache", (u) => realisationService.createTache({ sujetId: sujet.id, requestingUserId: u, titre: "T", type: "SIMPLE", now })],
    ["realisationService.updateTacheStatut", (u) => realisationService.updateTacheStatut({ tacheId: tache.id, requestingUserId: u, statut: "EN_COURS", now })],
    ["realisationService.setTacheLieu", (u) => realisationService.setTacheLieu({ tacheId: tache.id, requestingUserId: u, niveau: "VILLE", lieuTexte: "Saint-X", now })],
    ["realisationService.createCreneau", (u) => realisationService.createCreneau({ tacheId: tache.id, requestingUserId: u, debut: new Date("2026-11-02T10:00:00Z"), fin: new Date("2026-11-02T12:00:00Z"), placesDisponibles: 3, now })],
    ["realisationService.inscrireCreneau", (u) => realisationService.inscrireCreneau({ creneauId: creneau.id, requestingUserId: u, quantite: 1, now })],
    ["realisationService.proposerAide", (u) => realisationService.proposerAide({ tacheId: tache.id, requestingUserId: u, now })],
    ["realisationService.respondToAide", (u) => realisationService.respondToAide({ aideId: aide.id, requestingUserId: u, accept: true, now })],
    ["realisationService.addNouvelle", (u) => realisationService.addNouvelle({ tacheId: tache.id, requestingUserId: u, texte: "t", now })],
    ["realisationService.confirmerTermine", (u) => realisationService.confirmerTermine({ sujetId: sujet.id, requestingUserId: u, now })],

    ["compteRenduService.closeDebat", (u) => compteRenduService.closeDebat({ sujetId: sujet.id, requestingUserId: u, now })],
    ["compteRenduService.addNote", (u) => compteRenduService.addNote({ compteRenduId: compteRendu.id, requestingUserId: u, type: "NOTE", text: "n", now })],
    ["compteRenduService.retireLigne", (u) => compteRenduService.retireLigne({ compteRenduId: compteRendu.id, requestingUserId: u, sectionCle, ligneCle: "inconnue", now })],
    ["compteRenduService.reportSignalement", (u) => compteRenduService.reportSignalement({ compteRenduId: compteRendu.id, requestingUserId: u, sectionCle, motif: "ERREUR", commentaire: "c", now })],
    ["compteRenduService.respondToSignalement", (u) => compteRenduService.respondToSignalement({ signalementId: signalement.id, requestingUserId: u, reponseStatut: "CORRIGE", reponseAdmin: "ok", now })],
    ["compteRenduService.approveAndPublish", (u) => compteRenduService.approveAndPublish({ compteRenduId: compteRendu.id, requestingUserId: u, now })],
  ];

  return { projectService, project, writes };
}

describe("Projet clos : lecture seule sur chaque méthode d'écriture (R-320)", () => {
  it("couvre toutes les méthodes d'écriture connues (garde-fou : 53 entrées)", async () => {
    const { writes } = await setup();
    expect(writes).toHaveLength(53);
    expect(new Set(writes.map(([name]) => name)).size).toBe(53);
  });

  it("avant la clôture, aucune écriture ne répond PROJECT_CLOSED", async () => {
    const { writes } = await setup();
    for (const [name, call] of writes) {
      const code = await codeOf(call("admin1"));
      expect(code, name).not.toBe("PROJECT_CLOSED");
    }
  });

  it("après la clôture, chaque écriture répond PROJECT_CLOSED (administrateur compris)", async () => {
    for (const [name] of (await setup()).writes) {
      // Un monde neuf par méthode : une écriture précédente ne doit pas fausser la suivante.
      const world = await setup();
      const closed = await world.projectService.closeProject({ projectId: world.project.id, requestingUserId: "admin1", now });
      expect(closed.ok).toBe(true);
      const call = world.writes.find(([n]) => n === name)![1];
      expect(await codeOf(call("admin1")), name).toBe("PROJECT_CLOSED");
    }
  });

  it("après la clôture, un non-membre reçoit FORBIDDEN (l'état du projet n'est pas révélé)", async () => {
    const world = await setup();
    await world.projectService.closeProject({ projectId: world.project.id, requestingUserId: "admin1", now });
    for (const [name, call] of world.writes) {
      const code = await codeOf(call("stranger"));
      expect(code, name).toBe("FORBIDDEN");
    }
  });

  it("après réouverture, plus aucune écriture ne répond PROJECT_CLOSED", async () => {
    const world = await setup();
    await world.projectService.closeProject({ projectId: world.project.id, requestingUserId: "admin1", now });
    await world.projectService.reopenProject({ projectId: world.project.id, requestingUserId: "admin1", now });
    for (const [name, call] of world.writes) {
      expect(await codeOf(call("admin1")), name).not.toBe("PROJECT_CLOSED");
    }
  });
});
