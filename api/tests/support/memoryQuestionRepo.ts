import { randomUUID } from "node:crypto";
import type { QuestionRepository } from "../../src/domain/repositories";
import type {
  Question,
  QuestionInterest,
  QuestionResponse,
  QuestionResponseSupport,
  QuestionStatus,
} from "../../src/domain/types";

export class MemoryQuestionRepo implements QuestionRepository {
  questions: Question[] = [];
  interests: QuestionInterest[] = [];
  responses: QuestionResponse[] = [];
  supports: QuestionResponseSupport[] = [];

  async createQuestion(data: {
    sujetId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Question> {
    const question: Question = {
      id: randomUUID(),
      sujetId: data.sujetId,
      authorUserId: data.authorUserId,
      title: data.title,
      detail: data.detail ?? null,
      status: "OUVERTE",
      retainedResponseId: null,
      closedAt: null,
      closedByUserId: null,
      closureComment: null,
      estAnonyme: false,
      masqueAt: null,
      masqueMotif: null,
      masqueAutomatique: false,
      masqueByUserId: null,
      createdAt: data.now,
    };
    this.questions.push(question);
    return question;
  }

  async findQuestionById(id: string): Promise<Question | null> {
    return this.questions.find((q) => q.id === id) ?? null;
  }

  async listQuestionsForSujet(sujetId: string): Promise<Question[]> {
    return this.questions.filter((q) => q.sujetId === sujetId);
  }

  async updateQuestionStatusIfCurrent(
    id: string,
    from: QuestionStatus[],
    to: QuestionStatus,
    extra: {
      retainedResponseId?: string | null;
      closedAt?: Date | null;
      closedByUserId?: string | null;
      closureComment?: string | null;
    },
  ): Promise<Question | null> {
    const question = this.questions.find((q) => q.id === id);
    if (!question || !from.includes(question.status)) return null;
    question.status = to;
    if (extra.retainedResponseId !== undefined) question.retainedResponseId = extra.retainedResponseId;
    if (extra.closedAt !== undefined) question.closedAt = extra.closedAt;
    if (extra.closedByUserId !== undefined) question.closedByUserId = extra.closedByUserId;
    if (extra.closureComment !== undefined) question.closureComment = extra.closureComment;
    return question;
  }

  async addInterest(data: { questionId: string; userId: string; now: Date }): Promise<QuestionInterest> {
    const existing = this.interests.find(
      (i) => i.questionId === data.questionId && i.userId === data.userId,
    );
    if (existing) return existing;
    const created: QuestionInterest = {
      id: randomUUID(),
      questionId: data.questionId,
      userId: data.userId,
      createdAt: data.now,
    };
    this.interests.push(created);
    return created;
  }

  async findInterest(questionId: string, userId: string): Promise<QuestionInterest | null> {
    return this.interests.find((i) => i.questionId === questionId && i.userId === userId) ?? null;
  }

  async listInterestedUserIds(questionId: string): Promise<string[]> {
    const interested = this.interests.filter((i) => i.questionId === questionId).map((i) => i.userId);
    const responseAuthors = this.responses
      .filter((r) => r.questionId === questionId)
      .map((r) => r.authorUserId);
    return Array.from(new Set([...interested, ...responseAuthors]));
  }

  async addResponse(data: {
    questionId: string;
    authorUserId: string;
    text: string;
    now: Date;
  }): Promise<QuestionResponse> {
    const response: QuestionResponse = {
      id: randomUUID(),
      questionId: data.questionId,
      authorUserId: data.authorUserId,
      text: data.text,
      createdAt: data.now,
    };
    this.responses.push(response);
    return response;
  }

  async findResponseById(id: string): Promise<QuestionResponse | null> {
    return this.responses.find((r) => r.id === id) ?? null;
  }

  async listResponses(questionId: string): Promise<QuestionResponse[]> {
    return this.responses.filter((r) => r.questionId === questionId);
  }

  async addSupport(data: { responseId: string; userId: string; now: Date }): Promise<QuestionResponseSupport> {
    const existing = this.supports.find(
      (s) => s.responseId === data.responseId && s.userId === data.userId,
    );
    if (existing) return existing;
    const created: QuestionResponseSupport = {
      id: randomUUID(),
      responseId: data.responseId,
      userId: data.userId,
      createdAt: data.now,
    };
    this.supports.push(created);
    return created;
  }

  async findSupport(responseId: string, userId: string): Promise<QuestionResponseSupport | null> {
    return this.supports.find((s) => s.responseId === responseId && s.userId === userId) ?? null;
  }

  async countSupportByResponse(questionId: string): Promise<Record<string, number>> {
    const responseIds = this.responses.filter((r) => r.questionId === questionId).map((r) => r.id);
    const tally: Record<string, number> = {};
    for (const id of responseIds) {
      tally[id] = this.supports.filter((s) => s.responseId === id).length;
    }
    return tally;
  }

  async lastActivityAt(questionId: string): Promise<Date> {
    const question = this.questions.find((q) => q.id === questionId);
    const timestamps: number[] = question ? [question.createdAt.getTime()] : [];
    for (const r of this.responses.filter((r) => r.questionId === questionId)) {
      timestamps.push(r.createdAt.getTime());
    }
    const responseIds = this.responses.filter((r) => r.questionId === questionId).map((r) => r.id);
    for (const s of this.supports.filter((s) => responseIds.includes(s.responseId))) {
      timestamps.push(s.createdAt.getTime());
    }
    for (const i of this.interests.filter((i) => i.questionId === questionId)) {
      timestamps.push(i.createdAt.getTime());
    }
    return new Date(Math.max(...timestamps));
  }
}
