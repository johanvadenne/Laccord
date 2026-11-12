import {
  isActiveAdminOrModerator,
  isActiveMember,
  isRestrictedOnSujet,
  isSujetReadOnly,
  PROJECT_CLOSED_MESSAGE,
} from "./permissions";
import { decideAutoRetainedResponse, isInactiveSince } from "./questionLifecycle";
import type { GroupRepository, ModerationRepository, QuestionRepository, SujetRepository } from "./repositories";
import { resolveLazyTransition } from "./sujetService";
import { fail, ok, type Question, type QuestionResponse, type QuestionStatus, type Result } from "./types";

export type QuestionError =
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "RESPONSE_NOT_FOUND"
  | "INVALID_INPUT"
  | "NOT_IN_DEBAT"
  | "CLOSED"
  | "ALREADY_CLOSED"
  | "NOT_INACTIVE"
  | "INVALID_OUTCOME"
  | "CANNOT_SUPPORT_OWN_RESPONSE"
  /** Tranche 5 (R-696) : une Sanction(RESTRICTION) active sur ce sujet empêche de poser une question ou d'y répondre. */
  | "RESTRICTED";

export type ManualClosureOutcome = "REPONDUE" | "SANS_REPONSE";

export interface ResponseWithSupport extends QuestionResponse {
  supportCount: number;
  /** L'utilisateur courant a-t-il déjà soutenu cette réponse (pour l'état visuel du bouton). */
  ownSupport: boolean;
}

export interface QuestionService {
  createQuestion(input: {
    sujetId: string;
    requestingUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Result<Question, QuestionError>>;

  getQuestion(input: {
    questionId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Question & { ownInterest: boolean }, QuestionError>>;

  listQuestionsForSujet(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Array<Question & { interestedCount: number }>, QuestionError>>;

  markInterest(input: {
    questionId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ interestedCount: number }, QuestionError>>;

  respondToQuestion(input: {
    questionId: string;
    requestingUserId: string;
    text: string;
    now: Date;
  }): Promise<Result<QuestionResponse, QuestionError>>;

  supportResponse(input: {
    responseId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ supportCount: number }, QuestionError>>;

  listResponsesWithSupport(input: {
    questionId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<ResponseWithSupport[], QuestionError>>;

  retainResponse(input: {
    questionId: string;
    responseId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Question, QuestionError>>;

  closeManually(input: {
    questionId: string;
    requestingUserId: string;
    outcome: ManualClosureOutcome;
    retainedResponseId?: string | null;
    comment?: string | null;
    now: Date;
  }): Promise<Result<Question, QuestionError>>;
}

export function createQuestionService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  questionRepo: QuestionRepository;
  /** Tranche 5 : optionnel, voir `isRestrictedOnSujet` (permissions.ts) — sans lui, la restriction est simplement désactivée. */
  moderationRepo?: ModerationRepository;
}): QuestionService {
  const { groupRepo, sujetRepo, questionRepo, moderationRepo } = deps;

  async function requireActiveMemberForQuestion(questionId: string, requestingUserId: string, now: Date) {
    const question = await questionRepo.findQuestionById(questionId);
    if (!question) return fail<QuestionError>("NOT_FOUND", "Question introuvable.");
    const sujet = await sujetRepo.findSujetById(question.sujetId);
    if (!sujet) return fail<QuestionError>("NOT_FOUND", "Sujet introuvable.");
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) {
      return fail<QuestionError>("FORBIDDEN", "Seul un membre actif du groupe peut participer.");
    }
    return ok({ question, sujet });
  }

  /**
   * R-696 : refuse de poser une question, d'y répondre ou de soutenir une
   * réponse si une Restriction active cible ce sujet pour cet utilisateur.
   * Délègue au point central `isRestrictedOnSujet` (permissions.ts).
   */
  async function checkNotRestricted(sujetId: string, requestingUserId: string, now: Date): Promise<QuestionError | null> {
    return (await isRestrictedOnSujet(moderationRepo, sujetId, requestingUserId, now)) ? "RESTRICTED" : null;
  }

  /**
   * Évaluation paresseuse de la clôture par seuil de soutien : déclenchée à
   * chaque lecture ou action sur la question, jamais via une tâche planifiée.
   */
  async function resolveAutoClosure(question: Question): Promise<Question> {
    if (question.status !== "OUVERTE") return question;

    const [interestedUserIds, responses, supportTally] = await Promise.all([
      questionRepo.listInterestedUserIds(question.id),
      questionRepo.listResponses(question.id),
      questionRepo.countSupportByResponse(question.id),
    ]);
    const retainedId = decideAutoRetainedResponse({
      interestedCount: interestedUserIds.length,
      responses: responses.map((r) => ({
        id: r.id,
        supportCount: supportTally[r.id] ?? 0,
        createdAt: r.createdAt,
      })),
    });
    if (!retainedId) return question;

    const updated = await questionRepo.updateQuestionStatusIfCurrent(question.id, ["OUVERTE"], "REPONDUE", {
      retainedResponseId: retainedId,
      closedAt: new Date(),
      closedByUserId: null,
      closureComment: null,
    });
    if (updated) return updated;
    const fresh = await questionRepo.findQuestionById(question.id);
    return fresh ?? question;
  }

  return {
    async createQuestion({ sujetId, requestingUserId, title, detail, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut poser une question.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus poser de question sur ce sujet (restriction en cours).");
      const resolved = await resolveLazyTransition(sujetRepo, sujet, now);
      if (resolved.status !== "DEBAT") {
        return fail("NOT_IN_DEBAT", "On ne peut poser une question que pendant le débat.");
      }
      const trimmedTitle = title.trim();
      if (trimmedTitle.length === 0) {
        return fail("INVALID_INPUT", "L'énoncé de la question est obligatoire.");
      }
      const question = await questionRepo.createQuestion({
        sujetId,
        authorUserId: requestingUserId,
        title: trimmedTitle,
        detail: detail?.trim() || null,
        now,
      });
      await sujetRepo.recordFollow(sujetId, requestingUserId); // R-672
      return ok(question);
    },

    async getQuestion({ questionId, requestingUserId, now }) {
      const found = await requireActiveMemberForQuestion(questionId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveAutoClosure(found.value.question);
      const ownInterest = await questionRepo.findInterest(resolved.id, requestingUserId);
      return ok({ ...resolved, ownInterest: ownInterest !== null });
    },

    async listQuestionsForSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter les questions.");
      }
      const questions = await questionRepo.listQuestionsForSujet(sujetId);
      const result = [];
      for (const question of questions) {
        const resolved = await resolveAutoClosure(question);
        const interested = await questionRepo.listInterestedUserIds(resolved.id);
        result.push({ ...resolved, interestedCount: interested.length });
      }
      // R-721 : les plus demandées en premier, celles sans réponse d'abord (R-660).
      result.sort((a, b) => {
        const aNeedsHelp = a.status === "OUVERTE" ? 0 : 1;
        const bNeedsHelp = b.status === "OUVERTE" ? 0 : 1;
        if (aNeedsHelp !== bNeedsHelp) return aNeedsHelp - bNeedsHelp;
        return b.interestedCount - a.interestedCount;
      });
      return ok(result);
    },

    async markInterest({ questionId, requestingUserId, now }) {
      const found = await requireActiveMemberForQuestion(questionId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (found.value.question.status !== "OUVERTE") {
        return fail("CLOSED", "Cette question est déjà clôturée.");
      }
      await questionRepo.addInterest({ questionId, userId: requestingUserId, now });
      await sujetRepo.recordFollow(found.value.question.sujetId, requestingUserId); // R-672/R-713
      await resolveAutoClosure(found.value.question);
      const interested = await questionRepo.listInterestedUserIds(questionId);
      return ok({ interestedCount: interested.length });
    },

    async respondToQuestion({ questionId, requestingUserId, text, now }) {
      const found = await requireActiveMemberForQuestion(questionId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus répondre sur ce sujet (restriction en cours).");
      if (found.value.question.status !== "OUVERTE") {
        return fail("CLOSED", "Cette question est déjà clôturée.");
      }
      const trimmed = text.trim();
      if (trimmed.length === 0) {
        return fail("INVALID_INPUT", "Le texte de la réponse est obligatoire.");
      }
      const response = await questionRepo.addResponse({
        questionId,
        authorUserId: requestingUserId,
        text: trimmed,
        now,
      });
      await sujetRepo.recordFollow(found.value.question.sujetId, requestingUserId); // R-672
      await resolveAutoClosure(found.value.question);
      return ok(response);
    },

    async supportResponse({ responseId, requestingUserId, now }) {
      const response = await questionRepo.findResponseById(responseId);
      if (!response) return fail("RESPONSE_NOT_FOUND", "Réponse introuvable.");
      if (response.authorUserId === requestingUserId) {
        return fail("CANNOT_SUPPORT_OWN_RESPONSE", "Vous ne pouvez pas soutenir votre propre réponse.");
      }
      const found = await requireActiveMemberForQuestion(response.questionId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.question.sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus soutenir de réponse sur ce sujet (restriction en cours).");
      if (found.value.question.status !== "OUVERTE") {
        return fail("CLOSED", "Cette question est déjà clôturée.");
      }
      await questionRepo.addSupport({ responseId, userId: requestingUserId, now });
      await sujetRepo.recordFollow(found.value.question.sujetId, requestingUserId); // R-672
      await resolveAutoClosure(found.value.question);
      const tally = await questionRepo.countSupportByResponse(found.value.question.id);
      return ok({ supportCount: tally[responseId] ?? 0 });
    },

    async listResponsesWithSupport({ questionId, requestingUserId, now }) {
      const found = await requireActiveMemberForQuestion(questionId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveAutoClosure(found.value.question);
      const [responses, tally] = await Promise.all([
        questionRepo.listResponses(questionId),
        questionRepo.countSupportByResponse(questionId),
      ]);
      const withSupport: ResponseWithSupport[] = await Promise.all(
        responses.map(async (r) => ({
          ...r,
          supportCount: tally[r.id] ?? 0,
          ownSupport: (await questionRepo.findSupport(r.id, requestingUserId)) !== null,
        })),
      );
      // R-724 : triées par soutien, la réponse retenue toujours en premier.
      withSupport.sort((a, b) => {
        const aRetained = a.id === resolved.retainedResponseId ? 0 : 1;
        const bRetained = b.id === resolved.retainedResponseId ? 0 : 1;
        if (aRetained !== bRetained) return aRetained - bRetained;
        return b.supportCount - a.supportCount;
      });
      return ok(withSupport);
    },

    async retainResponse({ questionId, responseId, requestingUserId, now }) {
      const question = await questionRepo.findQuestionById(questionId);
      if (!question) return fail("NOT_FOUND", "Question introuvable.");
      if (question.authorUserId !== requestingUserId) {
        return fail("FORBIDDEN", "Seul l'auteur de la question peut retenir une réponse.");
      }
      const found = await requireActiveMemberForQuestion(questionId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (question.status !== "OUVERTE") {
        return fail("CLOSED", "Cette question est déjà clôturée.");
      }
      const response = await questionRepo.findResponseById(responseId);
      if (!response || response.questionId !== questionId) {
        return fail("RESPONSE_NOT_FOUND", "Réponse introuvable pour cette question.");
      }
      const updated = await questionRepo.updateQuestionStatusIfCurrent(questionId, ["OUVERTE"], "REPONDUE", {
        retainedResponseId: responseId,
        closedAt: now,
        closedByUserId: null,
        closureComment: null,
      });
      if (!updated) return fail("ALREADY_CLOSED", "Cette question est déjà clôturée.");
      return ok(updated);
    },

    async closeManually({ questionId, requestingUserId, outcome, retainedResponseId, comment, now }) {
      const question = await questionRepo.findQuestionById(questionId);
      if (!question) return fail("NOT_FOUND", "Question introuvable.");
      const sujet = await sujetRepo.findSujetById(question.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdminOrModerator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut clôturer manuellement.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (question.status !== "OUVERTE") {
        return fail("ALREADY_CLOSED", "Cette question est déjà clôturée.");
      }
      const lastActivityAt = await questionRepo.lastActivityAt(questionId);
      if (!isInactiveSince(lastActivityAt, now)) {
        return fail("NOT_INACTIVE", "Le délai d'inactivité de 7 jours n'est pas encore écoulé.");
      }
      let finalRetainedId: string | null = null;
      if (outcome === "REPONDUE") {
        if (!retainedResponseId) {
          return fail("INVALID_OUTCOME", "Une réponse à retenir est obligatoire pour clôturer en Répondue.");
        }
        const response = await questionRepo.findResponseById(retainedResponseId);
        if (!response || response.questionId !== questionId) {
          return fail("RESPONSE_NOT_FOUND", "Réponse introuvable pour cette question.");
        }
        finalRetainedId = retainedResponseId;
      }
      const updated = await questionRepo.updateQuestionStatusIfCurrent(questionId, ["OUVERTE"], outcome, {
        retainedResponseId: finalRetainedId,
        closedAt: now,
        closedByUserId: requestingUserId,
        closureComment: comment?.trim() || null,
      });
      if (!updated) return fail("ALREADY_CLOSED", "Cette question est déjà clôturée.");
      return ok(updated);
    },
  };
}

export type { QuestionStatus };
