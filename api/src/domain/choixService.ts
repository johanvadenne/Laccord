import { BALANCE_SIDE_PREVIEW_COUNT } from "./argumentService";
import { computeBalanceSides, type BalanceSide } from "./balance";
import {
  computeChoixVoteDeadline,
  decideApprobationOutcome,
  decideSimpleOutcome,
  isVoteDeadlinePassed,
  isVoteStartDue,
  tallyApprobationVotes,
  tallySimpleVotes,
  voteKindForOptionCount,
  type ChoixOutcome,
} from "./choixLifecycle";
import {
  isActiveAdminOrModerator,
  isActiveMember,
  isRestrictedOnSujet,
  isSujetReadOnly,
  PROJECT_CLOSED_MESSAGE,
} from "./permissions";
import { ProjectClosedError, type ChoixRepository, type GroupRepository, type ModerationRepository, type SujetRepository } from "./repositories";
import { resolveLazyTransition } from "./sujetService";
import {
  fail,
  ok,
  type Choix,
  type ChoixAvantageInconvenient,
  type ChoixAvantageInconvenientType,
  type ChoixAvisRapide,
  type ChoixOption,
  type ChoixReactionType,
  type Result,
} from "./types";

export type ChoixError =
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "OPTION_NOT_FOUND"
  | "ITEM_NOT_FOUND"
  | "INVALID_INPUT"
  | "INVALID_OPTION_COUNT"
  | "TOO_MANY_OPTIONS"
  | "NOT_IN_DEBAT"
  | "NOT_IN_DISCUSSION"
  | "NOT_IN_VOTE"
  | "ALREADY_STARTED"
  | "CANNOT_REACT_TO_OWN_ITEM"
  /** Tranche 5 (R-696) : une Sanction(RESTRICTION) active sur ce sujet empêche de proposer un choix à faire ou d'y contribuer (option, avantage/inconvénient, réaction ; le vote reste possible). */
  | "RESTRICTED";

export const CHOIX_MIN_OPTIONS = 2;
export const CHOIX_MAX_OPTIONS = 4;

export interface ChoixAvantageInconvenientWithCounts extends ChoixAvantageInconvenient {
  dAccordCount: number;
  pasDAccordCount: number;
  ownReaction: ChoixReactionType | null;
}

export type ChoixOptionBalance = {
  avantage: BalanceSide<ChoixAvantageInconvenientWithCounts>;
  inconvenient: BalanceSide<ChoixAvantageInconvenientWithCounts>;
};

export interface AvisRapideSummary {
  hasGiven: boolean;
  ownOptionId: string | null;
  ownJeNeSaisPas: boolean;
  /** Caché tant que l'utilisateur n'a pas donné son propre avis rapide (même règle que les autres avis de l'application). */
  breakdown: { perOption: Record<string, number>; jeNeSaisPas: number } | null;
}

export interface VoteResults {
  participantCount: number;
  ownVote: { optionIds: string[]; lesDeuxConvient: boolean; aucuneConvient: boolean } | null;
  revealed: boolean;
  tally: { perOption: Record<string, number>; lesDeuxConvient?: number; aucuneConvient: number } | null;
  outcome: ChoixOutcome | null;
}

export interface ChoixService {
  createChoix(input: {
    sujetId: string;
    requestingUserId: string;
    title: string;
    detail?: string | null;
    options: string[];
    voteDebutAt: Date;
    now: Date;
  }): Promise<Result<{ choix: Choix; options: ChoixOption[] }, ChoixError>>;

  getChoix(input: { choixId: string; requestingUserId: string; now: Date }): Promise<Result<Choix, ChoixError>>;

  listChoixForSujet(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<Choix[], ChoixError>>;

  listOptions(input: { choixId: string; requestingUserId: string; now: Date }): Promise<Result<ChoixOption[], ChoixError>>;

  addOption(input: {
    choixId: string;
    requestingUserId: string;
    label: string;
    now: Date;
  }): Promise<Result<ChoixOption, ChoixError>>;

  addAvantageInconvenient(input: {
    choixOptionId: string;
    requestingUserId: string;
    type: ChoixAvantageInconvenientType;
    text: string;
    now: Date;
  }): Promise<Result<ChoixAvantageInconvenient, ChoixError>>;

  reactToAvantageInconvenient(input: {
    itemId: string;
    requestingUserId: string;
    type: ChoixReactionType;
    now: Date;
  }): Promise<Result<{ dAccord: number; pasDAccord: number }, ChoixError>>;

  getBalance(input: { choixId: string; requestingUserId: string; now: Date }): Promise<Result<Record<string, ChoixOptionBalance>, ChoixError>>;

  giveAvisRapide(input: {
    choixId: string;
    requestingUserId: string;
    optionId: string | null;
    jeNeSaisPas: boolean;
    now: Date;
  }): Promise<Result<ChoixAvisRapide, ChoixError>>;

  getAvisRapideSummary(input: {
    choixId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<AvisRapideSummary, ChoixError>>;

  startVote(input: { choixId: string; requestingUserId: string; now: Date }): Promise<Result<Choix, ChoixError>>;

  castVote(input: {
    choixId: string;
    requestingUserId: string;
    optionIds: string[];
    lesDeuxConvient: boolean;
    aucuneConvient: boolean;
    now: Date;
  }): Promise<Result<VoteResults, ChoixError>>;

  getResults(input: { choixId: string; requestingUserId: string; now: Date }): Promise<Result<VoteResults, ChoixError>>;
}

export function createChoixService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  choixRepo: ChoixRepository;
  /** Tranche 5 : optionnel, voir `isRestrictedOnSujet` (permissions.ts) — sans lui, la restriction est simplement désactivée. */
  moderationRepo?: ModerationRepository;
}): ChoixService {
  const { groupRepo, sujetRepo, choixRepo, moderationRepo } = deps;

  async function requireActiveMemberForChoix(choixId: string, requestingUserId: string, now: Date) {
    const choix = await choixRepo.findChoixById(choixId);
    if (!choix) return fail<ChoixError>("NOT_FOUND", "Ce choix à faire est introuvable.");
    const sujet = await sujetRepo.findSujetById(choix.sujetId);
    if (!sujet) return fail<ChoixError>("NOT_FOUND", "Sujet introuvable.");
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) {
      return fail<ChoixError>("FORBIDDEN", "Seul un membre actif du groupe peut participer.");
    }
    return ok({ choix, sujet, membership });
  }

  /**
   * R-696 : refuse de proposer un choix à faire ou d'y contribuer (option,
   * avantage/inconvénient, réaction) si une Restriction active cible ce
   * sujet pour cet utilisateur. Délègue au point central
   * `isRestrictedOnSujet` (permissions.ts).
   */
  async function checkNotRestricted(sujetId: string, requestingUserId: string, now: Date): Promise<ChoixError | null> {
    return (await isRestrictedOnSujet(moderationRepo, sujetId, requestingUserId, now)) ? "RESTRICTED" : null;
  }

  /**
   * Évaluation paresseuse des transitions de date (R-750 : démarrage à la
   * date prévue ; clôture à l'échéance du vote avec révélation du résultat),
   * même mécanique que `resolveLazyTransition` pour le Sujet.
   */
  async function resolveChoixLazyTransition(choix: Choix, now: Date): Promise<Choix> {
    if (choix.status === "DISCUSSION" && isVoteStartDue(choix.voteDebutAt, now)) {
      const deadline = computeChoixVoteDeadline(now);
      const updated = await choixRepo.updateChoixStatusIfCurrent(choix.id, ["DISCUSSION"], "VOTE", {
        voteDeadlineAt: deadline,
      });
      choix = updated ?? (await choixRepo.findChoixById(choix.id)) ?? choix;
    }
    if (choix.status === "VOTE" && choix.voteDeadlineAt && isVoteDeadlinePassed(choix.voteDeadlineAt, now)) {
      const outcome = await computeOutcome(choix);
      const to = outcome.kind === "OPTION_RETENUE" ? "OPTION_RETENUE" : "NON_DETERMINE";
      const retainedOptionId = outcome.kind === "OPTION_RETENUE" ? outcome.optionId : null;
      const updated = await choixRepo.updateChoixStatusIfCurrent(choix.id, ["VOTE"], to, {
        retainedOptionId,
        closedAt: now,
      });
      choix = updated ?? (await choixRepo.findChoixById(choix.id)) ?? choix;
    }
    return choix;
  }

  async function computeOutcome(choix: Choix): Promise<ChoixOutcome> {
    const [options, votes] = await Promise.all([choixRepo.listOptions(choix.id), choixRepo.listVotesForChoix(choix.id)]);
    const optionIds = options.map((o) => o.id);
    if (voteKindForOptionCount(optionIds.length) === "SIMPLE") {
      const tally = tallySimpleVotes(
        optionIds,
        votes.map((v) => ({ optionId: v.optionIds[0] ?? null, lesDeuxConvient: v.lesDeuxConvient, aucuneConvient: v.aucuneConvient })),
      );
      return decideSimpleOutcome(tally);
    }
    const tally = tallyApprobationVotes(optionIds, votes.map((v) => ({ optionIds: v.optionIds, aucuneConvient: v.aucuneConvient })));
    return decideApprobationOutcome(tally);
  }

  async function withCounts(item: ChoixAvantageInconvenient, requestingUserId: string): Promise<ChoixAvantageInconvenientWithCounts> {
    const [counts, ownReaction] = await Promise.all([
      choixRepo.countReactions(item.id),
      choixRepo.findReaction(item.id, requestingUserId),
    ]);
    return { ...item, dAccordCount: counts.dAccord, pasDAccordCount: counts.pasDAccord, ownReaction: ownReaction?.type ?? null };
  }

  return {
    async createChoix({ sujetId, requestingUserId, title, detail, options, voteDebutAt, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut proposer un choix à faire.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus proposer de choix à faire sur ce sujet (restriction en cours).");
      const resolved = await resolveLazyTransition(sujetRepo, sujet, now);
      if (resolved.status !== "DEBAT") {
        return fail("NOT_IN_DEBAT", "On ne peut proposer un choix à faire que pendant le débat.");
      }
      const trimmedTitle = title.trim();
      if (trimmedTitle.length === 0) {
        return fail("INVALID_INPUT", "Le titre du choix à faire est obligatoire.");
      }
      const trimmedOptions = options.map((o) => o.trim()).filter((o) => o.length > 0);
      if (trimmedOptions.length < CHOIX_MIN_OPTIONS || trimmedOptions.length > CHOIX_MAX_OPTIONS) {
        return fail("INVALID_OPTION_COUNT", `Un choix à faire doit avoir entre ${CHOIX_MIN_OPTIONS} et ${CHOIX_MAX_OPTIONS} options.`);
      }
      const created = await choixRepo.createChoix({
        sujetId,
        authorUserId: requestingUserId,
        title: trimmedTitle,
        detail: detail?.trim() || null,
        options: trimmedOptions,
        voteDebutAt,
        now,
      });
      await sujetRepo.recordFollow(sujetId, requestingUserId); // R-672
      return ok(created);
    },

    async getChoix({ choixId, requestingUserId, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveChoixLazyTransition(found.value.choix, now);
      return ok(resolved);
    },

    async listChoixForSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter les choix à faire.");
      }
      const all = await choixRepo.listChoixForSujet(sujetId);
      const resolved: Choix[] = [];
      for (const choix of all) resolved.push(await resolveChoixLazyTransition(choix, now));
      return ok(resolved);
    },

    async listOptions({ choixId, requestingUserId, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      return ok(await choixRepo.listOptions(choixId));
    },

    async addOption({ choixId, requestingUserId, label, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const { choix, sujet, membership } = found.value;
      const canEdit = isActiveAdminOrModerator(membership) || choix.authorUserId === requestingUserId;
      if (!canEdit) {
        return fail("FORBIDDEN", "Seul l'auteur ou un administrateur/modérateur peut ajouter une option.");
      }
      const restricted = await checkNotRestricted(sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus ajouter d'option sur ce sujet (restriction en cours).");
      if (choix.status !== "DISCUSSION") {
        return fail("NOT_IN_DISCUSSION", "Les options ne sont modifiables que pendant la discussion.");
      }
      const trimmed = label.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le libellé de l'option est obligatoire.");
      const count = await choixRepo.countOptions(choixId);
      if (count >= CHOIX_MAX_OPTIONS) {
        return fail("TOO_MANY_OPTIONS", `Un choix à faire ne peut pas avoir plus de ${CHOIX_MAX_OPTIONS} options.`);
      }
      return ok(await choixRepo.addOption({ choixId, label: trimmed, ordre: count }));
    },

    async addAvantageInconvenient({ choixOptionId, requestingUserId, type, text, now }) {
      const option = await choixRepo.findOptionById(choixOptionId);
      if (!option) return fail("OPTION_NOT_FOUND", "Option introuvable.");
      const found = await requireActiveMemberForChoix(option.choixId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus ajouter d'avantage/inconvénient sur ce sujet (restriction en cours).");
      if (found.value.choix.status !== "DISCUSSION") {
        return fail("NOT_IN_DISCUSSION", "Les avantages et inconvénients ne peuvent être ajoutés que pendant la discussion.");
      }
      const trimmed = text.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le texte est obligatoire.");
      const item = await choixRepo.addAvantageInconvenient({ choixOptionId, authorUserId: requestingUserId, type, text: trimmed, now });
      await sujetRepo.recordFollow(found.value.sujet.id, requestingUserId); // R-672
      return ok(item);
    },

    async reactToAvantageInconvenient({ itemId, requestingUserId, type, now }) {
      const item = await choixRepo.findAvantageInconvenientById(itemId);
      if (!item) return fail("ITEM_NOT_FOUND", "Contribution introuvable.");
      if (item.authorUserId === requestingUserId) {
        return fail("CANNOT_REACT_TO_OWN_ITEM", "Vous ne pouvez pas réagir à votre propre contribution.");
      }
      const option = await choixRepo.findOptionById(item.choixOptionId);
      if (!option) return fail("OPTION_NOT_FOUND", "Option introuvable.");
      const found = await requireActiveMemberForChoix(option.choixId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(found.value.sujet.id, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus réagir sur ce sujet (restriction en cours).");
      if (found.value.choix.status !== "DISCUSSION" && found.value.choix.status !== "VOTE") {
        return fail("NOT_IN_DISCUSSION", "Ce choix à faire est clôturé.");
      }
      await choixRepo.upsertReaction({ itemId, userId: requestingUserId, type });
      const counts = await choixRepo.countReactions(itemId);
      return ok({ dAccord: counts.dAccord, pasDAccord: counts.pasDAccord });
    },

    async getBalance({ choixId, requestingUserId, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      const [options, items] = await Promise.all([choixRepo.listOptions(choixId), choixRepo.listAvantagesInconvenientsForChoix(choixId)]);
      const result: Record<string, ChoixOptionBalance> = {};
      for (const option of options) {
        const forOption = items.filter((i) => i.choixOptionId === option.id);
        const avantagesWithCounts = await Promise.all(forOption.filter((i) => i.type === "AVANTAGE").map((i) => withCounts(i, requestingUserId)));
        const inconvenientsWithCounts = await Promise.all(
          forOption.filter((i) => i.type === "INCONVENIENT").map((i) => withCounts(i, requestingUserId)),
        );
        const sortByAgreement = (list: ChoixAvantageInconvenientWithCounts[]) =>
          [...list].sort((a, b) => {
            if (b.dAccordCount !== a.dAccordCount) return b.dAccordCount - a.dAccordCount;
            return a.createdAt.getTime() - b.createdAt.getTime();
          });
        const { left, right } = computeBalanceSides(
          sortByAgreement(avantagesWithCounts),
          sortByAgreement(inconvenientsWithCounts),
          BALANCE_SIDE_PREVIEW_COUNT,
        );
        result[option.id] = { avantage: left, inconvenient: right };
      }
      return ok(result);
    },

    async giveAvisRapide({ choixId, requestingUserId, optionId, jeNeSaisPas, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (found.value.choix.status !== "DISCUSSION" && found.value.choix.status !== "VOTE") {
        return fail("NOT_IN_DISCUSSION", "Ce choix à faire est clôturé.");
      }
      const hasOption = optionId !== null && optionId !== undefined;
      if (hasOption === jeNeSaisPas) {
        return fail("INVALID_INPUT", "Choisissez une option, ou « Je ne sais pas », mais pas les deux.");
      }
      if (hasOption) {
        const options = await choixRepo.listOptions(choixId);
        if (!options.some((o) => o.id === optionId)) return fail("OPTION_NOT_FOUND", "Option introuvable pour ce choix.");
      }
      const avis = await choixRepo.upsertAvisRapide({ choixId, userId: requestingUserId, optionId: optionId ?? null, jeNeSaisPas, now });
      await sujetRepo.recordFollow(found.value.sujet.id, requestingUserId); // R-672
      return ok(avis);
    },

    async getAvisRapideSummary({ choixId, requestingUserId, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      const own = await choixRepo.findAvisRapide(choixId, requestingUserId);
      if (!own) return ok({ hasGiven: false, ownOptionId: null, ownJeNeSaisPas: false, breakdown: null });
      const all = await choixRepo.listAvisRapideForChoix(choixId);
      const perOption: Record<string, number> = {};
      let jeNeSaisPasCount = 0;
      for (const a of all) {
        if (a.jeNeSaisPas) jeNeSaisPasCount += 1;
        else if (a.optionId) perOption[a.optionId] = (perOption[a.optionId] ?? 0) + 1;
      }
      return ok({
        hasGiven: true,
        ownOptionId: own.optionId,
        ownJeNeSaisPas: own.jeNeSaisPas,
        breakdown: { perOption, jeNeSaisPas: jeNeSaisPasCount },
      });
    },

    async startVote({ choixId, requestingUserId, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const { choix, membership } = found.value;
      const canStart = isActiveAdminOrModerator(membership) || choix.authorUserId === requestingUserId;
      if (!canStart) {
        return fail("FORBIDDEN", "Seul l'auteur ou un administrateur/modérateur peut démarrer le vote avant la date prévue.");
      }
      if (choix.status !== "DISCUSSION") {
        return fail("ALREADY_STARTED", "Le vote est déjà démarré ou ce choix est clôturé.");
      }
      const deadline = computeChoixVoteDeadline(now);
      const updated = await choixRepo.updateChoixStatusIfCurrent(choixId, ["DISCUSSION"], "VOTE", { voteDeadlineAt: deadline });
      if (!updated) return fail("ALREADY_STARTED", "Le vote est déjà démarré ou ce choix est clôturé.");
      return ok(updated);
    },

    async castVote({ choixId, requestingUserId, optionIds, lesDeuxConvient, aucuneConvient, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const resolved = await resolveChoixLazyTransition(found.value.choix, now);
      if (resolved.status !== "VOTE") {
        return fail("NOT_IN_VOTE", "Le vote n'est pas ouvert pour ce choix à faire.");
      }
      const options = await choixRepo.listOptions(choixId);
      const validIds = new Set(options.map((o) => o.id));
      const dedupedOptionIds = Array.from(new Set(optionIds)).filter((id) => validIds.has(id));
      if (dedupedOptionIds.length !== new Set(optionIds).size) {
        return fail("OPTION_NOT_FOUND", "Une des options votées n'appartient pas à ce choix à faire.");
      }

      const kind = voteKindForOptionCount(options.length);
      if (kind === "SIMPLE") {
        // R-756b : exactement un de (une option) / lesDeuxConvient / aucuneConvient.
        const chosenCount = [dedupedOptionIds.length === 1, lesDeuxConvient, aucuneConvient].filter(Boolean).length;
        if (dedupedOptionIds.length > 1 || chosenCount !== 1) {
          return fail("INVALID_INPUT", "Choisissez une option, « Les deux me conviennent », ou « Aucune ne me convient ».");
        }
      } else {
        // R-756c : une ou plusieurs options, OU aucuneConvient (incompatible), jamais lesDeuxConvient.
        if (lesDeuxConvient) {
          return fail("INVALID_INPUT", "« Les deux me conviennent » n'existe pas pour un vote par approbation.");
        }
        if (aucuneConvient === (dedupedOptionIds.length > 0)) {
          return fail("INVALID_INPUT", "Cochez une ou plusieurs options, ou « Aucune ne me convient », mais pas les deux.");
        }
      }

      try {
        await choixRepo.upsertVote({
          choixId,
          userId: requestingUserId,
          optionIds: dedupedOptionIds,
          lesDeuxConvient,
          aucuneConvient,
          now,
        });
      } catch (err: unknown) {
        if (err instanceof ProjectClosedError) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
        throw err;
      }
      const votes = await choixRepo.listVotesForChoix(choixId);
      return ok({ participantCount: votes.length, ownVote: { optionIds: dedupedOptionIds, lesDeuxConvient, aucuneConvient }, revealed: false, tally: null, outcome: null });
    },

    async getResults({ choixId, requestingUserId, now }) {
      const found = await requireActiveMemberForChoix(choixId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveChoixLazyTransition(found.value.choix, now);
      const [votes, ownVoteRecord] = await Promise.all([
        choixRepo.listVotesForChoix(choixId),
        choixRepo.findVote(choixId, requestingUserId),
      ]);
      const ownVote = ownVoteRecord
        ? { optionIds: ownVoteRecord.optionIds, lesDeuxConvient: ownVoteRecord.lesDeuxConvient, aucuneConvient: ownVoteRecord.aucuneConvient }
        : null;

      // R-757 : résultats cachés jusqu'à la clôture du vote, seule la participation est visible.
      const revealed = resolved.status === "OPTION_RETENUE" || resolved.status === "NON_DETERMINE";
      if (!revealed) {
        return ok({ participantCount: votes.length, ownVote, revealed: false, tally: null, outcome: null });
      }

      const options = await choixRepo.listOptions(choixId);
      const optionIds = options.map((o) => o.id);
      let tally: VoteResults["tally"];
      let outcome: ChoixOutcome;
      if (voteKindForOptionCount(optionIds.length) === "SIMPLE") {
        const simpleTally = tallySimpleVotes(
          optionIds,
          votes.map((v) => ({ optionId: v.optionIds[0] ?? null, lesDeuxConvient: v.lesDeuxConvient, aucuneConvient: v.aucuneConvient })),
        );
        tally = simpleTally;
        outcome = decideSimpleOutcome(simpleTally);
      } else {
        const approbationTally = tallyApprobationVotes(optionIds, votes.map((v) => ({ optionIds: v.optionIds, aucuneConvient: v.aucuneConvient })));
        tally = approbationTally;
        outcome = decideApprobationOutcome(approbationTally);
      }
      return ok({ participantCount: votes.length, ownVote, revealed: true, tally, outcome });
    },
  };
}
