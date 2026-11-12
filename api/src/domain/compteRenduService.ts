import {
  applyRetraitToContenu,
  buildCompteRenduContenu,
  computeRelectureDeadline,
  computeVoteFinalDeadline,
  isProtectedSection,
} from "./compteRenduLifecycle";
import { isActiveAdministrator, isActiveMember, isSujetReadOnly, PROJECT_CLOSED_MESSAGE } from "./permissions";
import type { HomeInvalidator } from "./homeInvalidation";
import type { ArgumentService } from "./argumentService";
import type { ChoixService } from "./choixService";
import type { NotificationService } from "./notificationService";
import type { PointAccordService } from "./pointAccordService";
import type { ProblemeService } from "./problemeService";
import type { QuestionService } from "./questionService";
import {
  type ChoixRepository,
  type CompteRenduRepository,
  type GroupRepository,
  type ProblemeRepository,
  type QuestionRepository,
  type SujetRepository,
} from "./repositories";
import { resolveLazyTransition } from "./sujetService";
import {
  fail,
  ok,
  type CompteRendu,
  type CompteRenduNote,
  type CompteRenduNoteType,
  type CompteRenduSectionKey,
  type CompteRenduSignalement,
  type CompteRenduSignalementMotif,
  type Result,
} from "./types";

export type CompteRenduError =
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "NOT_IN_DEBAT"
  | "ALREADY_EXISTS"
  | "WRONG_STATUS"
  | "PROTECTED_SECTION"
  | "LIGNE_NOT_FOUND"
  | "INVALID_INPUT"
  | "ALREADY_RESPONDED";

export interface CompteRenduView {
  compteRendu: CompteRendu;
  notes: CompteRenduNote[];
  signalements: CompteRenduSignalement[];
}

export interface CompteRenduService {
  closeDebat(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<CompteRendu, CompteRenduError>>;

  getForSujet(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<CompteRenduView, CompteRenduError>>;

  addNote(input: {
    compteRenduId: string;
    requestingUserId: string;
    type: CompteRenduNoteType;
    text: string;
    now: Date;
  }): Promise<Result<CompteRenduNote, CompteRenduError>>;

  retireLigne(input: {
    compteRenduId: string;
    requestingUserId: string;
    sectionCle: string;
    ligneCle: string;
    now: Date;
  }): Promise<Result<CompteRendu, CompteRenduError>>;

  reportSignalement(input: {
    compteRenduId: string;
    requestingUserId: string;
    sectionCle: string;
    motif: CompteRenduSignalementMotif;
    commentaire: string;
    now: Date;
  }): Promise<Result<CompteRenduSignalement, CompteRenduError>>;

  respondToSignalement(input: {
    signalementId: string;
    requestingUserId: string;
    reponseStatut: "CORRIGE" | "NON_CORRIGE";
    reponseAdmin: string;
    now: Date;
  }): Promise<Result<CompteRenduSignalement, CompteRenduError>>;

  approveAndPublish(input: { compteRenduId: string; requestingUserId: string; now: Date }): Promise<Result<CompteRendu, CompteRenduError>>;
}

const SECTION_KEYS: readonly CompteRenduSectionKey[] = [
  "leSujet",
  "voteInteret",
  "participation",
  "pointsAccord",
  "argumentsPour",
  "argumentsContre",
  "pointsDesaccord",
  "positionsMinoritaires",
  "questionsReponses",
  "problemesSolutions",
  "choixTranches",
  "propositionVote",
];

function isCompteRenduSectionKey(value: string): value is CompteRenduSectionKey {
  return (SECTION_KEYS as readonly string[]).includes(value);
}

export function createCompteRenduService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  compteRenduRepo: CompteRenduRepository;
  questionRepo: QuestionRepository;
  problemeRepo: ProblemeRepository;
  choixRepo: ChoixRepository;
  argumentService: ArgumentService;
  questionService: QuestionService;
  problemeService: ProblemeService;
  choixService: ChoixService;
  pointAccordService: PointAccordService;
  /** Tranche 6 : optionnel (même raison que les dépendances optionnelles des tranches précédentes) — sans lui, aucune notification n'est émise. */
  notificationService?: NotificationService;
  /** Tranche 8 : optionnel — l'ouverture du vote final crée une action attendue pour chaque membre. */
  homeInvalidator?: HomeInvalidator;
}): CompteRenduService {
  const {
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
    notificationService,
    homeInvalidator,
  } = deps;

  /** Membres Actifs du groupe "ayant accès" (§4.1), hors l'acteur (exclu de toute façon par `notificationService.emit`, R-1614). */
  async function listActiveMemberIds(groupId: string): Promise<string[]> {
    const members = await groupRepo.listMembershipsForGroup(groupId);
    return members.filter((m) => m.status === "ACTIF").map((m) => m.userId);
  }

  return {
    async closeDebat({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : garde "membre actif" même pour cette action réservée à l'administrateur.
      if (!isActiveAdministrator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur peut clôturer le débat.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const resolved = await resolveLazyTransition(sujetRepo, sujet, now);
      if (resolved.status !== "DEBAT") {
        return fail("NOT_IN_DEBAT", "Le débat n'est pas (ou plus) ouvert pour ce sujet.");
      }
      const existing = await compteRenduRepo.findBySujetId(sujetId);
      if (existing) return fail("ALREADY_EXISTS", "Le compte rendu a déjà été généré pour ce sujet.");

      const relectureDeadline = computeRelectureDeadline(now);
      // Transition atomique en premier : si deux clôtures concurrentes
      // arrivent en même temps, une seule gagne la course (même mécanique que
      // les autres `updateXStatusIfCurrent`), avant de construire le contenu.
      const updatedSujet = await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["DEBAT"], "RELECTURE", { relectureDeadline });
      if (!updatedSujet) return fail("NOT_IN_DEBAT", "Le débat n'est pas (ou plus) ouvert pour ce sujet.");

      const [argPourResult, argContreResult, questionsResult, problemesResult, choixResult, pointsTopResult, pointsOthersResult, voteInteretSummary, avisSummary] =
        await Promise.all([
          argumentService.listArgumentsBySide({ sujetId, requestingUserId, orientation: "POUR", now }),
          argumentService.listArgumentsBySide({ sujetId, requestingUserId, orientation: "CONTRE", now }),
          questionService.listQuestionsForSujet({ sujetId, requestingUserId, now }),
          problemeService.listProblemesForSujet({ sujetId, requestingUserId, now }),
          choixService.listChoixForSujet({ sujetId, requestingUserId, now }),
          pointAccordService.listTopForSujet({ sujetId, requestingUserId, now }),
          pointAccordService.listOthersForSujet({ sujetId, requestingUserId, now }),
          sujetRepo.listVoteInteretForSujet(sujetId),
          sujetRepo.listAvisForSujet(sujetId),
        ]);

      const argumentsPour = (argPourResult.ok ? argPourResult.value : []).map((a) => ({
        id: a.id,
        text: a.text,
        authorUserId: a.authorUserId,
        dAccordCount: a.dAccordCount,
        pasDAccordCount: a.pasDAccordCount,
      }));
      const argumentsContre = (argContreResult.ok ? argContreResult.value : []).map((a) => ({
        id: a.id,
        text: a.text,
        authorUserId: a.authorUserId,
        dAccordCount: a.dAccordCount,
        pasDAccordCount: a.pasDAccordCount,
      }));

      const pointsAccordViews = [...(pointsTopResult.ok ? pointsTopResult.value.top : []), ...(pointsOthersResult.ok ? pointsOthersResult.value : [])];
      const pointsAccord = pointsAccordViews.map((p) => ({
        argumentId: p.argumentId,
        argumentOrientation: p.argumentOrientation,
        argumentText: p.argumentText,
        statut: p.statut,
        pour: p.pour,
        contre: p.contre,
      }));

      const questionsRaw = questionsResult.ok ? questionsResult.value : [];
      const questions = await Promise.all(
        questionsRaw.map(async (q) => ({
          id: q.id,
          title: q.title,
          status: q.status,
          retainedResponseText: q.retainedResponseId ? (await questionRepo.findResponseById(q.retainedResponseId))?.text ?? null : null,
          closureComment: q.closureComment,
        })),
      );

      const problemesRaw = problemesResult.ok ? problemesResult.value : [];
      const problemes = await Promise.all(
        problemesRaw.map(async (p) => ({
          id: p.id,
          title: p.title,
          status: p.status,
          retainedSolutionTitle: p.retainedSolutionId ? (await problemeRepo.findSolutionById(p.retainedSolutionId))?.title ?? null : null,
          closureComment: p.closureComment,
        })),
      );

      const choixRaw = choixResult.ok ? choixResult.value : [];
      const choix = await Promise.all(
        choixRaw.map(async (c) => ({
          id: c.id,
          title: c.title,
          status: c.status,
          retainedOptionLabel: c.retainedOptionId ? (await choixRepo.findOptionById(c.retainedOptionId))?.label ?? null : null,
        })),
      );

      const participants = new Set<string>();
      for (const a of [...argumentsPour, ...argumentsContre]) participants.add(a.authorUserId);
      for (const q of questionsRaw) participants.add(q.authorUserId);
      for (const p of problemesRaw) participants.add(p.authorUserId);
      for (const c of choixRaw) participants.add(c.authorUserId);

      const voteInteretVotes = voteInteretSummary;
      const voteInteret =
        voteInteretVotes.length > 0
          ? {
              participantCount: voteInteretVotes.length,
              breakdown: {
                oui: voteInteretVotes.filter((v) => v.valeur === "OUI").length,
                non: voteInteretVotes.filter((v) => v.valeur === "NON").length,
              },
            }
          : null;

      const avisAll = avisSummary;
      const avisBreakdown =
        avisAll.length > 0
          ? {
              pour: avisAll.filter((a) => a.valeur === "POUR").length,
              contre: avisAll.filter((a) => a.valeur === "CONTRE").length,
              sansAvis: avisAll.filter((a) => a.valeur === "SANS_AVIS").length,
            }
          : null;
      for (const a of avisAll) participants.add(a.userId);

      const contenu = buildCompteRenduContenu({
        sujetTitle: sujet.title,
        sujetDescription: sujet.description,
        voteInteret,
        avisBreakdown,
        participantsCount: participants.size,
        pointsAccord,
        argumentsPour,
        argumentsContre,
        questions,
        problemes,
        choix,
      });

      const compteRendu = await compteRenduRepo.create({ sujetId, contenu, relectureDeadline, now });

      // §4.1 : "Compte rendu à relire" (membres ayant accès, important, e-mail).
      if (notificationService) {
        const recipientUserIds = await listActiveMemberIds(sujet.groupId);
        await notificationService.emit({
          type: "COMPTE_RENDU_A_RELIRE",
          actorUserId: requestingUserId,
          recipientUserIds,
          groupId: sujet.groupId,
          sujetId,
          lienUrl: `/sujets/${sujetId}/compte-rendu`,
          important: true,
          context: { sujetTitle: sujet.title },
          now,
        });
      }

      return ok(compteRendu);
    },

    async getForSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter le compte rendu.");
      const compteRendu = await compteRenduRepo.findBySujetId(sujetId);
      if (!compteRendu) return fail("NOT_FOUND", "Aucun compte rendu n'a encore été généré pour ce sujet.");
      const [notes, signalements] = await Promise.all([
        compteRenduRepo.listNotes(compteRendu.id),
        compteRenduRepo.listSignalements(compteRendu.id),
      ]);
      return ok({ compteRendu, notes, signalements });
    },

    async addNote({ compteRenduId, requestingUserId, type, text, now }) {
      const compteRendu = await compteRenduRepo.findById(compteRenduId);
      if (!compteRendu) return fail("NOT_FOUND", "Compte rendu introuvable.");
      const sujet = await sujetRepo.findSujetById(compteRendu.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) return fail("FORBIDDEN", "Seul un administrateur peut ajouter une note.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (compteRendu.statut !== "EN_RELECTURE") {
        return fail("WRONG_STATUS", "Le compte rendu n'est plus en relecture.");
      }
      const trimmed = text.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le texte de la note est obligatoire.");
      return ok(await compteRenduRepo.addNote({ compteRenduId, type, text: trimmed, authorUserId: requestingUserId, now }));
    },

    async retireLigne({ compteRenduId, requestingUserId, sectionCle, ligneCle, now }) {
      const compteRendu = await compteRenduRepo.findById(compteRenduId);
      if (!compteRendu) return fail("NOT_FOUND", "Compte rendu introuvable.");
      const sujet = await sujetRepo.findSujetById(compteRendu.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) return fail("FORBIDDEN", "Seul un administrateur peut retirer une ligne.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (compteRendu.statut !== "EN_RELECTURE") {
        return fail("WRONG_STATUS", "Le compte rendu n'est plus en relecture.");
      }
      if (!isCompteRenduSectionKey(sectionCle)) return fail("LIGNE_NOT_FOUND", "Section introuvable.");
      if (isProtectedSection(sectionCle)) {
        return fail("PROTECTED_SECTION", "Cette section est protégée : elle ne peut pas être modifiée (R-830).");
      }
      const section = compteRendu.contenuActuel.sections[sectionCle];
      if (!section.lignes.some((l) => l.cle === ligneCle)) {
        return fail("LIGNE_NOT_FOUND", "Cette ligne est introuvable dans cette section.");
      }
      const newContenuActuel = applyRetraitToContenu(compteRendu.contenuActuel, sectionCle, ligneCle);
      const { compteRendu: updated } = await compteRenduRepo.applyRetrait({
        compteRenduId,
        sectionCle,
        ligneCle,
        retireByUserId: requestingUserId,
        now,
        newContenuActuel,
      });
      return ok(updated);
    },

    async reportSignalement({ compteRenduId, requestingUserId, sectionCle, motif, commentaire, now }) {
      const compteRendu = await compteRenduRepo.findById(compteRenduId);
      if (!compteRendu) return fail("NOT_FOUND", "Compte rendu introuvable.");
      const sujet = await sujetRepo.findSujetById(compteRendu.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut signaler un problème.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (compteRendu.statut !== "EN_RELECTURE") {
        return fail("WRONG_STATUS", "Le compte rendu n'est plus en relecture.");
      }
      const trimmed = commentaire.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le commentaire du signalement est obligatoire.");
      return ok(
        await compteRenduRepo.addSignalement({ compteRenduId, sectionCle, authorUserId: requestingUserId, motif, commentaire: trimmed, now }),
      );
    },

    async respondToSignalement({ signalementId, requestingUserId, reponseStatut, reponseAdmin, now }) {
      const signalement = await compteRenduRepo.findSignalementById(signalementId);
      if (!signalement) return fail("NOT_FOUND", "Signalement introuvable.");
      const compteRendu = await compteRenduRepo.findById(signalement.compteRenduId);
      if (!compteRendu) return fail("NOT_FOUND", "Compte rendu introuvable.");
      const sujet = await sujetRepo.findSujetById(compteRendu.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) return fail("FORBIDDEN", "Seul un administrateur peut répondre à un signalement.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const trimmed = reponseAdmin.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "La réponse est obligatoire.");
      const updated = await compteRenduRepo.respondToSignalementIfPending(signalementId, { reponseAdmin: trimmed, reponseStatut, repondByUserId: requestingUserId });
      if (!updated) return fail("ALREADY_RESPONDED", "Ce signalement a déjà reçu une réponse.");
      return ok(updated);
    },

    async approveAndPublish({ compteRenduId, requestingUserId, now }) {
      const compteRendu = await compteRenduRepo.findById(compteRenduId);
      if (!compteRendu) return fail("NOT_FOUND", "Compte rendu introuvable.");
      const sujet = await sujetRepo.findSujetById(compteRendu.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) return fail("FORBIDDEN", "Seul un administrateur peut approuver et publier le compte rendu.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (compteRendu.statut !== "EN_RELECTURE") {
        return fail("WRONG_STATUS", "Le compte rendu n'est plus en relecture.");
      }
      const voteFinalDeadline = computeVoteFinalDeadline(now);
      // Transition du sujet en premier (atomique, protège contre une double
      // approbation concurrente), avant de marquer le compte rendu Approuvé —
      // même ordre que `closeDebat` (le "gate" d'état avant le contenu).
      // R-843 : le vote final ne s'ouvre que depuis la version approuvée.
      const updatedSujet = await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["RELECTURE"], "VOTE_FINAL", {
        voteFinalOuvertAt: now,
        voteFinalDeadline,
      });
      if (!updatedSujet) return fail("WRONG_STATUS", "Ce sujet n'est plus en relecture.");
      const updated = await compteRenduRepo.updateStatutIfCurrent(compteRenduId, ["EN_RELECTURE"], "APPROUVE", {
        approuveAt: now,
        approuveByUserId: requestingUserId,
      });
      if (!updated) return fail("WRONG_STATUS", "Le compte rendu n'est plus en relecture.");
      await homeInvalidator?.invalidate({ groupId: sujet.groupId });

      // §4.1 : "Vote final ouvert" (membres ayant accès, important, e-mail).
      // R-1623 : jamais le contenu d'un vote ni la position d'un votant — ce
      // gabarit n'annonce que l'ouverture (voir notificationLifecycle.renderTitre).
      if (notificationService) {
        const recipientUserIds = await listActiveMemberIds(sujet.groupId);
        await notificationService.emit({
          type: "VOTE_FINAL_OUVERT",
          actorUserId: requestingUserId,
          recipientUserIds,
          groupId: sujet.groupId,
          sujetId: sujet.id,
          lienUrl: `/sujets/${sujet.id}/vote-final`,
          important: true,
          context: { sujetTitle: sujet.title },
          now,
        });
      }

      return ok(updated);
    },
  };
}
