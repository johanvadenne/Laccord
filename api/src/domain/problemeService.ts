import {
  isActiveAdminOrModerator,
  isActiveMember,
  isRestrictedOnSujet,
  isSujetReadOnly,
  PROJECT_CLOSED_MESSAGE,
} from "./permissions";
import { computeProblemeClosureThreshold, decideAutoRetainedSolution } from "./problemeLifecycle";
import { isInactiveSince } from "./questionLifecycle";
import type { GroupRepository, ModerationRepository, ProblemeRepository, SujetRepository } from "./repositories";
import { resolveLazyTransition } from "./sujetService";
import { fail, ok, type Probleme, type ProblemeAvisValeur, type Result, type Solution } from "./types";

export type ProblemeError =
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "SOLUTION_NOT_FOUND"
  | "INVALID_INPUT"
  | "NOT_IN_DEBAT"
  | "CLOSED"
  | "ALREADY_CLOSED"
  | "NOT_INACTIVE"
  | "INVALID_OUTCOME"
  | "CANNOT_SUPPORT_OWN_SOLUTION"
  /** Tranche 5 (R-696) : une Sanction(RESTRICTION) active sur ce sujet empêche de signaler un problème ou d'y contribuer (soutien inclus ; le vote/avis reste possible). */
  | "RESTRICTED";

export type ManualProblemeClosureOutcome = "RESOLU" | "NON_RESOLU";

export interface AvisSummary {
  hasGiven: boolean;
  ownValeur: ProblemeAvisValeur | null;
  breakdown: { oui: number; non: number; jeNeSaisPas: number } | null;
}

export interface SolutionWithCounts extends Solution {
  supportCount: number;
  ownSupport: boolean;
  replyCount: number;
  /** R-746 : lien vers les améliorations proposées de cette solution, s'il en existe. */
  improvedByIds: string[];
  /** R-742 : jauge en langage courant côté web ("Encore 3 soutiens pour la retenir"), calculée ici. */
  remainingForRetention: number;
}

export interface ProblemeService {
  createProbleme(input: {
    sujetId: string;
    requestingUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Result<Probleme, ProblemeError>>;

  getProbleme(input: {
    problemeId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Probleme & { ownAvis: ProblemeAvisValeur | null }, ProblemeError>>;

  listProblemesForSujet(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<Probleme[], ProblemeError>>;

  giveAvis(input: {
    problemeId: string;
    requestingUserId: string;
    valeur: ProblemeAvisValeur;
    now: Date;
  }): Promise<Result<AvisSummary, ProblemeError>>;

  getAvisSummary(input: { problemeId: string; requestingUserId: string; now: Date }): Promise<Result<AvisSummary, ProblemeError>>;

  createSolution(input: {
    problemeId: string;
    requestingUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Result<Solution, ProblemeError>>;

  proposeImprovement(input: {
    solutionId: string;
    requestingUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Result<Solution, ProblemeError>>;

  supportSolution(input: {
    solutionId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ supportCount: number }, ProblemeError>>;

  replyToSolution(input: {
    solutionId: string;
    requestingUserId: string;
    text: string;
    now: Date;
  }): Promise<Result<{ id: string }, ProblemeError>>;

  listSolutions(input: {
    problemeId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<SolutionWithCounts[], ProblemeError>>;

  listSolutionReplies(input: {
    solutionId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ id: string; authorUserId: string; text: string; createdAt: Date }[], ProblemeError>>;

  closeManually(input: {
    problemeId: string;
    requestingUserId: string;
    outcome: ManualProblemeClosureOutcome;
    retainedSolutionId?: string | null;
    comment?: string | null;
    now: Date;
  }): Promise<Result<Probleme, ProblemeError>>;
}

export function createProblemeService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  problemeRepo: ProblemeRepository;
  /** Tranche 5 : optionnel, voir `isRestrictedOnSujet` (permissions.ts) — sans lui, la restriction est simplement désactivée. */
  moderationRepo?: ModerationRepository;
}): ProblemeService {
  const { groupRepo, sujetRepo, problemeRepo, moderationRepo } = deps;

  async function requireActiveMemberForProbleme(problemeId: string, requestingUserId: string, now: Date) {
    const probleme = await problemeRepo.findProblemeById(problemeId);
    if (!probleme) return fail<ProblemeError>("NOT_FOUND", "Problème introuvable.");
    const sujet = await sujetRepo.findSujetById(probleme.sujetId);
    if (!sujet) return fail<ProblemeError>("NOT_FOUND", "Sujet introuvable.");
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) {
      return fail<ProblemeError>("FORBIDDEN", "Seul un membre actif du groupe peut participer.");
    }
    return ok({ probleme, sujet });
  }

  /**
   * R-696 : refuse de signaler un problème ou de contribuer (solution,
   * amélioration, soutien) si une Restriction active cible ce sujet pour cet
   * utilisateur. Délègue au point central `isRestrictedOnSujet`
   * (permissions.ts), partagé avec argumentService/questionService/choixService.
   */
  async function checkNotRestricted(sujetId: string, requestingUserId: string, now: Date): Promise<ProblemeError | null> {
    return (await isRestrictedOnSujet(moderationRepo, sujetId, requestingUserId, now)) ? "RESTRICTED" : null;
  }

  /** R-712/632 : union des personnes ayant donné un avis OU proposé une solution (« intéressées »). */
  async function interestedUserIds(problemeId: string): Promise<string[]> {
    const [avisList, solutions] = await Promise.all([
      problemeRepo.listAvisForProbleme(problemeId),
      problemeRepo.listSolutionsForProbleme(problemeId),
    ]);
    const ids = new Set<string>();
    for (const a of avisList) ids.add(a.userId);
    for (const s of solutions) ids.add(s.authorUserId);
    return Array.from(ids);
  }

  /** Évaluation paresseuse de la clôture automatique "Résolu" (R-740 à R-746, pattern questionService). */
  async function resolveAutoClosure(probleme: Probleme): Promise<Probleme> {
    if (probleme.status !== "OUVERT") return probleme;

    const [interested, solutions, supportTally] = await Promise.all([
      interestedUserIds(probleme.id),
      problemeRepo.listSolutionsForProbleme(probleme.id),
      problemeRepo.countSupportBySolution(probleme.id),
    ]);
    const retainedId = decideAutoRetainedSolution({
      interestedCount: interested.length,
      solutions: solutions.map((s) => ({ id: s.id, supportCount: supportTally[s.id] ?? 0, createdAt: s.createdAt })),
    });
    if (!retainedId) return probleme;

    const updated = await problemeRepo.updateProblemeStatusIfCurrent(probleme.id, ["OUVERT"], "RESOLU", {
      retainedSolutionId: retainedId,
      closedAt: new Date(),
      closedByUserId: null,
      closureComment: null,
    });
    if (updated) return updated;
    const fresh = await problemeRepo.findProblemeById(probleme.id);
    return fresh ?? probleme;
  }

  async function buildAvisSummary(problemeId: string, requestingUserId: string): Promise<AvisSummary> {
    const own = await problemeRepo.findAvis(problemeId, requestingUserId);
    if (!own) return { hasGiven: false, ownValeur: null, breakdown: null };
    const all = await problemeRepo.listAvisForProbleme(problemeId);
    return {
      hasGiven: true,
      ownValeur: own.valeur,
      breakdown: {
        oui: all.filter((a) => a.valeur === "OUI").length,
        non: all.filter((a) => a.valeur === "NON").length,
        jeNeSaisPas: all.filter((a) => a.valeur === "JE_NE_SAIS_PAS").length,
      },
    };
  }

  return {
    async createProbleme({ sujetId, requestingUserId, title, detail, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut signaler un problème.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus signaler de problème sur ce sujet (restriction en cours).");
      const resolved = await resolveLazyTransition(sujetRepo, sujet, now);
      if (resolved.status !== "DEBAT") {
        return fail("NOT_IN_DEBAT", "On ne peut signaler un problème que pendant le débat.");
      }
      const trimmedTitle = title.trim();
      if (trimmedTitle.length === 0) {
        return fail("INVALID_INPUT", "Le titre du problème est obligatoire.");
      }
      const probleme = await problemeRepo.createProbleme({
        sujetId,
        authorUserId: requestingUserId,
        title: trimmedTitle,
        detail: detail?.trim() || null,
        now,
      });
      await sujetRepo.recordFollow(sujetId, requestingUserId); // R-672
      return ok(probleme);
    },

    async getProbleme({ problemeId, requestingUserId, now }) {
      const found = await requireActiveMemberForProbleme(problemeId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveAutoClosure(found.value.probleme);
      const ownAvis = await problemeRepo.findAvis(resolved.id, requestingUserId);
      return ok({ ...resolved, ownAvis: ownAvis?.valeur ?? null });
    },

    async listProblemesForSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter les problèmes.");
      }
      const all = await problemeRepo.listProblemesForSujet(sujetId);
      const resolved: Probleme[] = [];
      for (const probleme of all) resolved.push(await resolveAutoClosure(probleme));
      return ok(resolved);
    },

    async giveAvis({ problemeId, requestingUserId, valeur, now }) {
      const found = await requireActiveMemberForProbleme(problemeId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (found.value.probleme.status !== "OUVERT") {
        return fail("CLOSED", "Ce problème est déjà clôturé.");
      }
      await problemeRepo.upsertAvis({ problemeId, userId: requestingUserId, valeur, now });
      await sujetRepo.recordFollow(found.value.probleme.sujetId, requestingUserId); // R-672
      await resolveAutoClosure(found.value.probleme);
      return ok(await buildAvisSummary(problemeId, requestingUserId));
    },

    async getAvisSummary({ problemeId, requestingUserId, now }) {
      const found = await requireActiveMemberForProbleme(problemeId, requestingUserId, now);
      if (!found.ok) return found;
      return ok(await buildAvisSummary(problemeId, requestingUserId));
    },

    async createSolution({ problemeId, requestingUserId, title, detail, now }) {
      const found = await requireActiveMemberForProbleme(problemeId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus proposer de solution sur ce sujet (restriction en cours).");
      if (found.value.probleme.status !== "OUVERT") {
        return fail("CLOSED", "Ce problème est déjà clôturé.");
      }
      const trimmedTitle = title.trim();
      if (trimmedTitle.length === 0) {
        return fail("INVALID_INPUT", "Le titre de la solution est obligatoire.");
      }
      const solution = await problemeRepo.createSolution({
        problemeId,
        authorUserId: requestingUserId,
        title: trimmedTitle,
        detail: detail?.trim() || null,
        now,
      });
      await sujetRepo.recordFollow(found.value.probleme.sujetId, requestingUserId); // R-672
      await resolveAutoClosure(found.value.probleme);
      return ok(solution);
    },

    async proposeImprovement({ solutionId, requestingUserId, title, detail, now }) {
      const parent = await problemeRepo.findSolutionById(solutionId);
      if (!parent) return fail("SOLUTION_NOT_FOUND", "Solution introuvable.");
      const found = await requireActiveMemberForProbleme(parent.problemeId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus proposer d'amélioration sur ce sujet (restriction en cours).");
      if (found.value.probleme.status !== "OUVERT") {
        return fail("CLOSED", "Ce problème est déjà clôturé.");
      }
      const trimmedTitle = title.trim();
      if (trimmedTitle.length === 0) {
        return fail("INVALID_INPUT", "Le titre de l'amélioration est obligatoire.");
      }
      const solution = await problemeRepo.createSolution({
        problemeId: parent.problemeId,
        authorUserId: requestingUserId,
        title: trimmedTitle,
        detail: detail?.trim() || null,
        parentSolutionId: parent.id,
        now,
      });
      await sujetRepo.recordFollow(found.value.probleme.sujetId, requestingUserId); // R-672
      await resolveAutoClosure(found.value.probleme);
      return ok(solution);
    },

    async supportSolution({ solutionId, requestingUserId, now }) {
      const solution = await problemeRepo.findSolutionById(solutionId);
      if (!solution) return fail("SOLUTION_NOT_FOUND", "Solution introuvable.");
      if (solution.authorUserId === requestingUserId) {
        return fail("CANNOT_SUPPORT_OWN_SOLUTION", "Vous ne pouvez pas soutenir votre propre solution.");
      }
      const found = await requireActiveMemberForProbleme(solution.problemeId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus soutenir de solution sur ce sujet (restriction en cours).");
      if (found.value.probleme.status !== "OUVERT") {
        return fail("CLOSED", "Ce problème est déjà clôturé.");
      }
      await problemeRepo.addSupport({ solutionId, userId: requestingUserId, now });
      await sujetRepo.recordFollow(found.value.probleme.sujetId, requestingUserId); // R-672
      await resolveAutoClosure(found.value.probleme);
      const tally = await problemeRepo.countSupportBySolution(found.value.probleme.id);
      return ok({ supportCount: tally[solutionId] ?? 0 });
    },

    async replyToSolution({ solutionId, requestingUserId, text, now }) {
      const solution = await problemeRepo.findSolutionById(solutionId);
      if (!solution) return fail("SOLUTION_NOT_FOUND", "Solution introuvable.");
      const found = await requireActiveMemberForProbleme(solution.problemeId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (found.value.probleme.status !== "OUVERT") {
        return fail("CLOSED", "Ce problème est déjà clôturé.");
      }
      const trimmed = text.trim();
      if (trimmed.length === 0) {
        return fail("INVALID_INPUT", "Le texte de la réponse est obligatoire.");
      }
      const reply = await problemeRepo.addReply({ solutionId, authorUserId: requestingUserId, text: trimmed, now });
      await sujetRepo.recordFollow(found.value.probleme.sujetId, requestingUserId); // R-672
      return ok({ id: reply.id });
    },

    async listSolutions({ problemeId, requestingUserId, now }) {
      const found = await requireActiveMemberForProbleme(problemeId, requestingUserId, now);
      if (!found.ok) return found;
      const [solutions, supportTally, interested] = await Promise.all([
        problemeRepo.listSolutionsForProbleme(problemeId),
        problemeRepo.countSupportBySolution(problemeId),
        interestedUserIds(problemeId),
      ]);
      const threshold = computeProblemeClosureThreshold(interested.length);
      const improvedByMap = new Map<string, string[]>();
      for (const s of solutions) {
        if (s.parentSolutionId) {
          const list = improvedByMap.get(s.parentSolutionId) ?? [];
          list.push(s.id);
          improvedByMap.set(s.parentSolutionId, list);
        }
      }
      const withCounts: SolutionWithCounts[] = await Promise.all(
        solutions.map(async (s) => {
          const supportCount = supportTally[s.id] ?? 0;
          return {
            ...s,
            supportCount,
            ownSupport: (await problemeRepo.findSupport(s.id, requestingUserId)) !== null,
            replyCount: (await problemeRepo.listReplies(s.id)).length,
            improvedByIds: improvedByMap.get(s.id) ?? [],
            remainingForRetention: Math.max(0, threshold - supportCount),
          };
        }),
      );
      // R-743 : la solution la plus soutenue mise en avant.
      withCounts.sort((a, b) => {
        if (b.supportCount !== a.supportCount) return b.supportCount - a.supportCount;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
      return ok(withCounts);
    },

    async listSolutionReplies({ solutionId, requestingUserId, now }) {
      const solution = await problemeRepo.findSolutionById(solutionId);
      if (!solution) return fail("SOLUTION_NOT_FOUND", "Solution introuvable.");
      const found = await requireActiveMemberForProbleme(solution.problemeId, requestingUserId, now);
      if (!found.ok) return found;
      return ok(await problemeRepo.listReplies(solutionId));
    },

    async closeManually({ problemeId, requestingUserId, outcome, retainedSolutionId, comment, now }) {
      const probleme = await problemeRepo.findProblemeById(problemeId);
      if (!probleme) return fail("NOT_FOUND", "Problème introuvable.");
      const sujet = await sujetRepo.findSujetById(probleme.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : la garde "membre actif" s'applique aussi à cette action
      // réservée aux admin/modérateurs (leçon explicite de la tranche 2a).
      if (!isActiveMember(membership) || !isActiveAdminOrModerator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut clôturer manuellement.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (probleme.status !== "OUVERT") {
        return fail("ALREADY_CLOSED", "Ce problème est déjà clôturé.");
      }
      const lastActivityAt = await problemeRepo.lastActivityAt(problemeId);
      if (!isInactiveSince(lastActivityAt, now)) {
        return fail("NOT_INACTIVE", "Le délai d'inactivité de 7 jours n'est pas encore écoulé.");
      }
      let finalRetainedId: string | null = null;
      if (outcome === "RESOLU") {
        if (!retainedSolutionId) {
          return fail("INVALID_OUTCOME", "Une solution à retenir est obligatoire pour clôturer en Résolu.");
        }
        const solution = await problemeRepo.findSolutionById(retainedSolutionId);
        if (!solution || solution.problemeId !== problemeId) {
          return fail("SOLUTION_NOT_FOUND", "Solution introuvable pour ce problème.");
        }
        finalRetainedId = retainedSolutionId;
      }
      const updated = await problemeRepo.updateProblemeStatusIfCurrent(problemeId, ["OUVERT"], outcome, {
        retainedSolutionId: finalRetainedId,
        closedAt: now,
        closedByUserId: requestingUserId,
        closureComment: comment?.trim() || null,
      });
      if (!updated) return fail("ALREADY_CLOSED", "Ce problème est déjà clôturé.");
      return ok(updated);
    },
  };
}
