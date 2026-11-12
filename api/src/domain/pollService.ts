import { resolveMemberNames } from "./memberNames";
import type { EventService } from "./eventService";
import type { HomeInvalidator } from "./homeInvalidation";
import { SealingBlockedError } from "./pollSecret";
import { formatParisWhen } from "./parisTime";
import { isActiveMember, isProjectClosed, PROJECT_CLOSED_MESSAGE } from "./permissions";
import {
  canClosePoll,
  canCreatePoll,
  canRespondToPoll,
  computePollResults,
  computeReminderAt,
  defaultAnonyme,
  defaultResultsAfterAnswer,
  derivePollStatus,
  isDisagreement,
  POLL_DEBATE_THRESHOLD_MAX,
  POLL_DEBATE_THRESHOLD_MIN,
  POLL_DEFAULT_DEBATE_THRESHOLD_PCT,
  ANON_MIN_RESPONDENTS_CEIL,
  ANON_MIN_RESPONDENTS_FLOOR,
  POLL_DEFAULT_DURATION_DAYS,
  POLL_MAX_DURATION_DAYS,
  resultsAccess,
  type PollResultsView,
  type ResultsAccess,
} from "./pollLifecycle";
import type { PollNotifier } from "./pollNotifier";
import { cleanQuestion, resolvePollEnd, validateAnswer, validateChoixOptions, validateDateOptions, type AnswerEntry, type DateOptionInput } from "./pollValidation";
import type { AuthRepository, GroupRepository, PollRepository, ProjectRepository } from "./repositories";
import type { SujetService } from "./sujetService";
import {
  fail,
  ok,
  type EventCategory,
  type Group,
  type Membership,
  type Poll,
  type PollFormat,
  type PollLine,
  type PollOption,
  type PollTallyRow,
  type PollStatus,
  type Result,
} from "./types";

/**
 * Tranche 11 : sondages rapides (doc/annonces-evenements-sondages.md §5).
 *
 * Décisions documentées (gan-harness/generator-state.md) :
 *  - `now` est toujours injecté (jamais `new Date()` ici) ; fuseau d'affichage Europe/Paris ;
 *  - créer, clôturer, créer le débat ou l'événement : administrateur ou modérateur ACTIF (suspension comprise) ;
 *    répondre et lire : membre actif ; les droits sont relus à chaque appel (et à l'envoi des notifications) ;
 *  - secret : participation (qui) et contenu (quoi) sont séparés ; un sondage anonyme n'affiche JAMAIS de résultats avant
 *    sa fin et, à la fin, seulement à partir de 3 répondants (voir pollLifecycle.resultsAccess et pollSecret.ts) ;
 *  - un projet clos refuse la création d'un sondage rattaché ; répondre et lire restent possibles ;
 *  - passerelles (débat, événement) : exactement une fois par sondage, sous verrou consultatif.
 */

export type PollError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "PROJECT_CLOSED"
  | "TOO_MANY_POLLS"
  | "POLL_CLOSED"
  | "OPTION_NOT_FOUND"
  | "MULTIPLE_NOT_ALLOWED"
  | "ALREADY_CLOSED"
  | "SEALING_PENDING"
  | "NOT_FINISHED"
  | "NO_DISAGREEMENT"
  | "NOT_DATES"
  | "NO_BEST_DATE"
  | "RESULTS_HIDDEN"
  | "NOT_NOMINATIVE"
  | "TOO_MANY_EVENTS";

export type PollAccessError = "FORBIDDEN" | "NOT_FOUND";
export type PollCreateError = PollAccessError | "INVALID_INPUT" | "PROJECT_CLOSED" | "TOO_MANY_POLLS";
export type PollListError = PollAccessError;
export type PollRespondError = PollAccessError | "INVALID_INPUT" | "POLL_CLOSED" | "OPTION_NOT_FOUND" | "MULTIPLE_NOT_ALLOWED";
export type PollCloseError = PollAccessError | "ALREADY_CLOSED" | "SEALING_PENDING";
/** Sondage anonyme clos dont le scellement est bloqué (enveloppe illisible) : résultats indisponibles, reprise automatique. */
export type PollResultsError = PollAccessError | "SEALING_PENDING";
export type PollParticipantsError = PollAccessError | "NOT_NOMINATIVE" | "RESULTS_HIDDEN";
export type PollDebateError = PollAccessError | "INVALID_INPUT" | "PROJECT_CLOSED" | "NOT_FINISHED" | "NO_DISAGREEMENT" | "RESULTS_HIDDEN";
export type PollEventError = PollAccessError | "INVALID_INPUT" | "PROJECT_CLOSED" | "NOT_FINISHED" | "NOT_DATES" | "NO_BEST_DATE" | "RESULTS_HIDDEN" | "TOO_MANY_EVENTS";
export type PollSettingsError = PollAccessError | "INVALID_INPUT";

/** Plafond de débit : sondages créés par auteur et par heure (fenêtre glissante, horloge injectée), contrôlé ET écrit sous verrou. */
export const POLLS_MAX_PER_AUTHOR_PER_HOUR = 20;
export const POLL_LIST_DEFAULT_LIMIT = 20;
export const POLL_LIST_MAX_LIMIT = 50;
export const POLLS_MAX_OPEN_PER_GROUP = 20;
export const POLLS_MAX_PER_GROUP_PER_DAY = 40;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const FORUNE_TAKE = 20;

export interface PollSummary {
  poll: Poll;
  options: PollOption[];
  status: PollStatus;
  projectName: string | null;
  auteurNom: string | null;
  /**
   * Personnes ayant répondu (la participation est publique, jamais le contenu). `null` pour un sondage ANONYME en cours : un
   * compteur qui bouge permettrait de déduire une réponse par différence entre deux consultations.
   */
  participantCount: number | null;
  aRepondu: boolean;
}

export interface PollDetail extends PollSummary {
  /** Réponse de l'utilisateur courant (lui seul la voit), `null` s'il n'a pas répondu. */
  monChoix: PollLine[] | null;
  canRespond: boolean;
  canClose: boolean;
  acces: ResultsAccess;
  /** Seuil de répondants des résultats anonymes de CE sondage (figé à sa création). */
  seuilAnonymeMin: number;
  /** Administrateur ou modérateur, sondage nominatif, résultats visibles : la liste nominative est consultable. */
  canSeeNames: boolean;
  /** Seulement pour un gestionnaire, sondage terminé, résultats visibles ; sinon `null`. */
  desaccord: boolean | null;
  seuilDebatPct: number;
  canCreateDebate: boolean;
  canCreateEvent: boolean;
}

export interface PollResultsOutcome {
  acces: ResultsAccess;
  participantCount: number | null;
  seuilAnonymeMin: number;
  /** `null` tant que l'accès est refusé : AUCUN total n'est calculé ni renvoyé. */
  view: PollResultsView | null;
  desaccord: boolean | null;
  seuilDebatPct: number;
}

export interface PollParticipantsView {
  participants: Array<{ userId: string; nom: string; reponses: PollLine[] }>;
}

export interface PollSettings {
  dureeParDefautJours: number;
  seuilDebatPct: number;
  /** Nombre minimal de répondants pour publier les résultats d'un sondage ANONYME (proposé aux nouveaux sondages). */
  seuilAnonymeMin: number;
}

export interface CreatePollInput {
  groupId: string;
  requestingUserId: string;
  question: string;
  format: PollFormat;
  /** Question à choix : les libellés (2 à 10). */
  options?: string[];
  /** Sondage de dates : les créneaux (2 à 10). */
  dates?: DateOptionInput[];
  multiple?: boolean;
  anonyme?: boolean;
  resultatsApresReponse?: boolean;
  dureeJours?: number;
  endsAt?: Date;
  projectId?: string | null;
  now: Date;
}

export interface PollService {
  create(input: CreatePollInput): Promise<Result<PollDetail, PollCreateError>>;
  get(input: { pollId: string; requestingUserId: string; now: Date }): Promise<Result<PollDetail, PollAccessError>>;
  list(input: {
    groupId: string;
    requestingUserId: string;
    section?: "EN_COURS" | "TERMINES";
    projectId?: string;
    format?: PollFormat;
    limit?: number;
    offset?: number;
    now: Date;
  }): Promise<Result<{ items: PollSummary[]; total: number; limit: number; offset: number }, PollListError>>;
  /** PUT idempotent : crée ou remplace la réponse de l'utilisateur jusqu'à la clôture. */
  respond(input: { pollId: string; requestingUserId: string; reponses: AnswerEntry[]; now: Date }): Promise<Result<PollDetail, PollRespondError>>;
  results(input: { pollId: string; requestingUserId: string; now: Date }): Promise<Result<PollResultsOutcome, PollResultsError>>;
  close(input: { pollId: string; requestingUserId: string; now: Date }): Promise<Result<PollDetail, PollCloseError>>;
  participants(input: { pollId: string; requestingUserId: string; now: Date }): Promise<Result<PollParticipantsView, PollParticipantsError>>;
  createDebate(input: { pollId: string; requestingUserId: string; projectId: string; now: Date }): Promise<Result<{ sujetId: string; projectId: string; created: boolean }, PollDebateError>>;
  createEvent(input: { pollId: string; requestingUserId: string; optionId?: string; categorie?: EventCategory; now: Date }): Promise<Result<{ eventId: string; created: boolean }, PollEventError>>;
  /** « À la une » : le sondage en cours non répondu, sinon le plus récent ; `null` s'il n'y en a pas. */
  forUne(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<PollSummary | null, "FORBIDDEN">>;
  getSettings(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<PollSettings, PollAccessError>>;
  updateSettings(input: { groupId: string; requestingUserId: string; patch: Partial<PollSettings>; now: Date }): Promise<Result<PollSettings, PollSettingsError>>;
}

const EVENT_TITLE_MAX = 120;

function settingsOf(group: Group): PollSettings {
  return { dureeParDefautJours: group.sondageDureeJours, seuilDebatPct: group.sondageSeuilDebatPct, seuilAnonymeMin: group.sondageSeuilAnonyme };
}

const SEALING_PENDING_MESSAGE = "Le sondage est terminé mais ses réponses anonymes ne sont pas encore mises sous scellé : les résultats seront disponibles dans quelques instants. Réessayez plus tard.";

function plural(n: number, one: string, many: string): string {
  return n <= 1 ? `${n} ${one}` : `${n} ${many}`;
}

/** Ordre STABLE de `monChoix` : celui des options du sondage (jamais l'ordre de saisie, ni l'ordre physique des lignes). */
function sortByOptionOrder(lines: PollLine[] | null, options: Array<{ id: string }>): PollLine[] | null {
  if (!lines) return null;
  const rank = new Map(options.map((o, i) => [o.id, i] as const));
  return [...lines].sort((a, b) => (rank.get(a.optionId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.optionId) ?? Number.MAX_SAFE_INTEGER));
}

export function createPollService(deps: {
  groupRepo: GroupRepository;
  projectRepo: ProjectRepository;
  pollRepo: PollRepository;
  authRepo: Pick<AuthRepository, "findUsersByIds">;
  notifier: PollNotifier;
  homeInvalidator?: HomeInvalidator;
  /** Passerelle « en faire un sujet de débat » : le flux existant des sujets. */
  sujetService?: Pick<SujetService, "proposeSujet">;
  /** Passerelle « Créer l'événement » : le flux de la tranche 10. */
  eventService?: Pick<EventService, "create">;
  /** Durée (ms) pendant laquelle les totaux d'un sondage terminé sont mémorisés ; 0 = jamais (défaut). */
  resultsCacheMs?: number;
}): PollService {
  const { groupRepo, projectRepo, pollRepo, authRepo, notifier, homeInvalidator, sujetService, eventService } = deps;
  const resultsCacheMs = deps.resultsCacheMs ?? 0;

  const isManager = (m: Membership | null) => canCreatePoll(m);

  async function requireMember(groupId: string, userId: string, now: Date, message = "Seul un membre actif du groupe peut consulter ses sondages."): Promise<Result<Membership, "FORBIDDEN">> {
    const membership = await groupRepo.findMembership(userId, groupId, now);
    if (!isActiveMember(membership)) return fail("FORBIDDEN", message);
    return ok(membership);
  }

  /**
   * Sondage anonyme terminé mais pas encore scellé (la tâche de clôture n'est pas passée) : on scelle maintenant. Idempotent
   * et sous verrou ; les résultats anonymes ne sortent JAMAIS avant le scellement.
   */
  async function sealIfNeeded(poll: Poll, now: Date): Promise<{ poll: Poll; blocked: boolean }> {
    if (!poll.anonyme || poll.sealedAt !== null || derivePollStatus(poll, now) !== "TERMINE") return { poll, blocked: false };
    try {
      await pollRepo.sealBallots(poll.id, now);
    } catch (err: unknown) {
      // Enveloppe illisible : rien n'a été écrit, le sondage reste clos mais NON scellé (aucun résultat n'est publié). Reprise automatique à
      // la prochaine lecture, à la tâche de diffusion des résultats (pg-boss, avec reprises) et au balayage. Aucun identifiant de personne.
      if (err instanceof SealingBlockedError) {
        // eslint-disable-next-line no-console
        console.error(`[sondage] scellement bloqué (sondage ${poll.id}) : une enveloppe est illisible (clé du serveur changée ou enveloppe altérée). Reprise automatique.`);
        return { poll, blocked: true };
      }
      throw err;
    }
    return { poll: (await pollRepo.findById(poll.id)) ?? poll, blocked: false };
  }

  async function loadForMember(pollId: string, userId: string, now: Date): Promise<Result<{ poll: Poll; membership: Membership; sealingBlocked: boolean }, PollAccessError>> {
    const found = await pollRepo.findById(pollId);
    if (!found) return fail("NOT_FOUND", "Sondage introuvable.");
    const member = await requireMember(found.groupId, userId, now);
    if (!member.ok) return member;
    const sealed = await sealIfNeeded(found, now);
    return ok({ poll: sealed.poll, membership: member.value, sealingBlocked: sealed.blocked });
  }

  async function checkProject(groupId: string, projectId: string | null): Promise<Result<null, "NOT_FOUND" | "PROJECT_CLOSED">> {
    if (projectId === null) return ok(null);
    const project = await projectRepo.findProjectById(projectId);
    // Un projet d'un autre groupe est indiscernable d'un projet inexistant (aucune fuite).
    if (!project || project.groupId !== groupId) return fail("NOT_FOUND", "Projet introuvable dans ce groupe.");
    if (isProjectClosed(project)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
    return ok(null);
  }

  /** Résumés d'une liste de sondages en un nombre CONSTANT de requêtes. */
  async function summarize(polls: Poll[], groupId: string, userId: string, now: Date): Promise<PollSummary[]> {
    if (polls.length === 0) return [];
    const ids = polls.map((p) => p.id);
    const usedProjectIds = Array.from(new Set(polls.flatMap((p) => (p.projectId === null ? [] : [p.projectId]))));
    const [options, counts, mine, authors, projects] = await Promise.all([
      pollRepo.listOptionsFor(ids),
      pollRepo.countParticipants(ids),
      pollRepo.participatedAmong(ids, userId),
      resolveMemberNames({ authRepo, groupRepo }, groupId, polls.map((p) => p.createdByUserId)),
      usedProjectIds.length > 0 ? projectRepo.findProjectsByIds(groupId, usedProjectIds) : Promise.resolve([]),
    ]);
    const authorName = new Map([...authors].map(([id, entry]) => [id, entry.name]));
    const projectName = new Map(projects.map((p) => [p.id, p.name]));
    return polls.map((poll) => ({
      poll,
      options: options.get(poll.id) ?? [],
      status: derivePollStatus(poll, now),
      projectName: poll.projectId ? (projectName.get(poll.projectId) ?? null) : null,
      auteurNom: authorName.get(poll.createdByUserId) ?? null,
      participantCount: poll.anonyme && derivePollStatus(poll, now) === "EN_COURS" ? null : (counts.get(poll.id) ?? 0),
      aRepondu: mine.has(poll.id),
    }));
  }

  /** Totaux d'un sondage TERMINÉ : immuables, donc mémorisés quelques secondes (la page lit le détail puis les résultats). */
  const tallyMemo = new Map<string, { at: number; tally: Promise<PollTallyRow[]> }>();
  function tallyOf(poll: Poll, finished: boolean): Promise<PollTallyRow[]> {
    const wall = Date.now();
    const hit = finished && resultsCacheMs > 0 ? tallyMemo.get(poll.id) : undefined;
    if (hit && wall - hit.at < resultsCacheMs) return hit.tally;
    const tally = pollRepo.tally(poll.id, poll.anonyme);
    if (finished && resultsCacheMs > 0) {
      if (tallyMemo.size >= 200) tallyMemo.clear();
      tallyMemo.set(poll.id, { at: wall, tally });
      tally.catch(() => tallyMemo.delete(poll.id));
    }
    return tally;
  }

  /** Répondants d'après le CONTENU : bulletins (anonyme) ou personnes distinctes du dépouillement (nominatif). */
  const respondentsOf = (poll: Poll) => pollRepo.countRespondents(poll.id, poll.anonyme);

  async function resultsFor(poll: Poll, options: PollOption[], respondents: number, finished: boolean): Promise<PollResultsView> {
    const tally = await tallyOf(poll, finished);
    return computePollResults({ format: poll.format, options, tally, respondents });
  }

  async function buildDetail(poll: Poll, membership: Membership, userId: string, now: Date, group: Group | null): Promise<PollDetail> {
    const [summary] = await summarize([poll], poll.groupId, userId, now);
    if (!summary) throw new Error("summarize doit renvoyer un élément par sondage");
    const grp = group ?? (await groupRepo.findGroupById(poll.groupId));
    const seuil = grp?.sondageSeuilDebatPct ?? POLL_DEFAULT_DEBATE_THRESHOLD_PCT;
    const manager = isManager(membership);
    const finished = summary.status === "TERMINE";
    // Terminé : le seuil se mesure sur le CONTENU (bulletins / personnes du dépouillement), pas sur les participations.
    const respondents = finished || !poll.anonyme ? await respondentsOf(poll) : 0;
    const acces = resultsAccess({ poll, now, hasAnswered: summary.aRepondu, participantCount: respondents });

    let desaccord: boolean | null = null;
    let bestExists = false;
    // Les totaux ne sont lus que pour un gestionnaire, sondage terminé, résultats visibles (passerelles) : jamais autrement.
    if (manager && finished && acces.visible) {
      const view = await resultsFor(poll, summary.options, respondents, true);
      desaccord = isDisagreement(view, seuil);
      bestExists = view.bestOptionIds.length > 0;
    }
    return {
      ...summary,
      monChoix: summary.aRepondu ? sortByOptionOrder(await pollRepo.findOwnAnswer({ pollId: poll.id, userId, anonymous: poll.anonyme }), summary.options) : null,
      canRespond: canRespondToPoll(poll, now),
      canClose: manager && !finished,
      acces,
      seuilAnonymeMin: poll.anonMinRespondents,
      canSeeNames: manager && !poll.anonyme && acces.visible,
      desaccord,
      seuilDebatPct: seuil,
      canCreateDebate: manager && finished && desaccord === true,
      canCreateEvent: manager && finished && poll.format === "DATES" && bestExists,
    };
  }

  /** Texte du sujet de débat : la question et le résumé des réponses, SANS aucun nom. */
  function debateDescription(poll: Poll, options: PollOption[], view: PollResultsView, seuil: number): string {
    const lines = view.options.map((r) => {
      const option = options.find((o) => o.id === r.optionId);
      const label = poll.format === "DATES" ? (option?.startsAt ? formatParisWhen(option.startsAt) : "Date") : (option?.label ?? "Réponse");
      return poll.format === "DATES"
        ? `- ${label} : ${r.count} oui (${r.pourcentage} %), ${r.siBesoin} si besoin, ${r.non} non`
        : `- ${label} : ${plural(r.count, "personne", "personnes")} (${r.pourcentage} %)`;
    });
    return [
      `Point de départ — Sondage indicatif : « ${poll.question} » (${plural(view.respondents, "personne a répondu", "personnes ont répondu")}).`,
      `Aucune réponse ne dépasse ${seuil} % : le groupe est partagé. Un sondage n'est pas un vote, les décisions passent par le débat.`,
      "",
      "Résumé des réponses :",
      ...lines,
    ].join("\n");
  }

  function mapSujetError(error: string, message: string): Result<never, PollDebateError> {
    switch (error) {
      case "FORBIDDEN":
      case "NOT_FOUND":
      case "INVALID_INPUT":
      case "PROJECT_CLOSED":
        return fail(error, message);
      default:
        return fail("INVALID_INPUT", message);
    }
  }

  return {
    async create(input) {
      const { groupId, requestingUserId, now } = input;
      const member = await requireMember(groupId, requestingUserId, now, "Seul un administrateur ou un modérateur actif peut créer un sondage.");
      if (!member.ok) return member;
      if (!canCreatePoll(member.value)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut créer un sondage.");
      const group = await groupRepo.findGroupById(groupId);
      if (!group) return fail("NOT_FOUND", "Groupe introuvable.");

      const question = cleanQuestion(input.question);
      if (!question.ok) return question;

      // L'échéance est calculée AVANT les dates : elles doivent la dépasser.
      const endsAt = resolvePollEnd({ now, defaultDays: group.sondageDureeJours || POLL_DEFAULT_DURATION_DAYS, dureeJours: input.dureeJours, endsAt: input.endsAt });
      if (!endsAt.ok) return endsAt;

      let options: Array<{ label: string | null; startsAt: Date | null; endsAt: Date | null }>;
      if (input.format === "CHOIX") {
        if (input.dates !== undefined) return fail("INVALID_INPUT", "Une question à choix n'a pas de dates : indiquez les réponses.");
        const labels = validateChoixOptions(input.options ?? []);
        if (!labels.ok) return labels;
        options = labels.value.map((label) => ({ label, startsAt: null, endsAt: null }));
      } else {
        if (input.options !== undefined) return fail("INVALID_INPUT", "Un sondage de dates propose des dates, pas des réponses libres.");
        if (input.multiple === true) return fail("INVALID_INPUT", "Un sondage de dates n'a pas de réponses multiples : chaque date reçoit Oui, Si besoin ou Non.");
        const dates = validateDateOptions(input.dates ?? [], now, endsAt.value);
        if (!dates.ok) return dates;
        options = dates.value.map((d) => ({ label: null, startsAt: d.startsAt, endsAt: d.endsAt }));
      }

      const anonyme = input.anonyme ?? defaultAnonyme(input.format);
      if (anonyme && input.resultatsApresReponse === true) {
        return fail("INVALID_INPUT", "Un sondage anonyme n'affiche ses résultats qu'à la fin : deux consultations successives pendant le sondage permettraient de deviner la réponse d'une personne.");
      }
      const resultatsApresReponse = input.resultatsApresReponse ?? defaultResultsAfterAnswer(anonyme);

      const projectId = input.projectId ?? null;
      const project = await checkProject(groupId, projectId);
      if (!project.ok) return project;

      // Plafond de débit par auteur (fenêtre glissante d'une heure) : contrôlé ET écrit sous verrou consultatif (atomique).
      const outcome = await pollRepo.createWithinQuota(
        {
          groupId,
          projectId,
          createdByUserId: requestingUserId,
          question: question.value,
          format: input.format,
          multiple: input.format === "CHOIX" && input.multiple === true,
          anonyme,
          resultatsApresReponse,
          anonMinRespondents: group.sondageSeuilAnonyme,
          endsAt: endsAt.value,
          reminderAt: computeReminderAt(endsAt.value, now),
          options,
          now,
        },
        { since: new Date(now.getTime() - HOUR_MS), max: POLLS_MAX_PER_AUTHOR_PER_HOUR, groupOpenMax: POLLS_MAX_OPEN_PER_GROUP, groupDayMax: POLLS_MAX_PER_GROUP_PER_DAY, daySince: new Date(now.getTime() - DAY_MS), now },
      );
      if ("exceeded" in outcome) {
        if (outcome.exceeded === "GROUP_OPEN") {
          return fail("TOO_MANY_POLLS", `Le groupe a déjà ${POLLS_MAX_OPEN_PER_GROUP} sondages en cours. Attendez la fin de l'un d'eux ou clôturez-en un.`);
        }
        if (outcome.exceeded === "GROUP_DAY") {
          return fail("TOO_MANY_POLLS", `Le groupe a déjà créé ${POLLS_MAX_PER_GROUP_PER_DAY} sondages dans la journée. Réessayez demain.`);
        }
        return fail("TOO_MANY_POLLS", `Vous avez déjà créé ${POLLS_MAX_PER_AUTHOR_PER_HOUR} sondages dans l'heure. Réessayez un peu plus tard.`);
      }
      const created = outcome.created;
      await notifier.scheduleLifecycle(created);
      await notifier.deliverAfterWrite({ pollId: created.id, stage: "publish", now });
      await homeInvalidator?.invalidate({ groupId });
      const fresh = (await pollRepo.findById(created.id)) ?? created;
      return ok(await buildDetail(fresh, member.value, requestingUserId, now, group));
    },

    async get({ pollId, requestingUserId, now }) {
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      return ok(await buildDetail(loaded.value.poll, loaded.value.membership, requestingUserId, now, null));
    },

    async list({ groupId, requestingUserId, section = "EN_COURS", projectId, format, limit, offset, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const take = Math.min(Math.max(Math.trunc(limit ?? POLL_LIST_DEFAULT_LIMIT), 1), POLL_LIST_MAX_LIMIT);
      const skip = Math.max(Math.trunc(offset ?? 0), 0);
      const page = await pollRepo.list({ groupId, section, projectId, format, now, limit: take, offset: skip });
      return ok({ items: await summarize(page.items, groupId, requestingUserId, now), total: page.total, limit: take, offset: skip });
    },

    async respond({ pollId, requestingUserId, reponses, now }) {
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { poll, membership } = loaded.value;
      if (!canRespondToPoll(poll, now)) return fail("POLL_CLOSED", "Ce sondage est terminé : on ne peut plus répondre.");
      const options = await pollRepo.listOptions(poll.id);
      const lines = validateAnswer({ format: poll.format, multiple: poll.multiple, options, reponses });
      if (!lines.ok) return lines;
      const saved = await pollRepo.saveAnswer({
        pollId: poll.id,
        userId: requestingUserId,
        anonymous: poll.anonyme,
        lines: lines.value,
        now,
      });
      if (saved === "CLOSED") return fail("POLL_CLOSED", "Ce sondage est terminé : on ne peut plus répondre.");
      await homeInvalidator?.invalidate({ groupId: poll.groupId, onlyUserIds: [requestingUserId] });
      return ok(await buildDetail(poll, membership, requestingUserId, now, null));
    },

    async results({ pollId, requestingUserId, now }) {
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { poll, membership } = loaded.value;
      if (loaded.value.sealingBlocked) return fail("SEALING_PENDING", SEALING_PENDING_MESSAGE);
      const finished = derivePollStatus(poll, now) === "TERMINE";
      const [respondents, mine, group, participations] = await Promise.all([
        finished || !poll.anonyme ? respondentsOf(poll) : Promise.resolve(0),
        pollRepo.participatedAmong([poll.id], requestingUserId),
        groupRepo.findGroupById(poll.groupId),
        !finished && !poll.anonyme ? pollRepo.countParticipants([poll.id]) : Promise.resolve(new Map<string, number>()),
      ]);
      // Anonyme en cours : aucun compteur (déduction par différence). Terminé : les répondants du contenu.
      const participantCount = finished ? respondents : poll.anonyme ? null : (participations.get(poll.id) ?? 0);
      const seuil = group?.sondageSeuilDebatPct ?? POLL_DEFAULT_DEBATE_THRESHOLD_PCT;
      const acces = resultsAccess({ poll, now, hasAnswered: mine.has(poll.id), participantCount: respondents });
      const seuilAnonymeMin = poll.anonMinRespondents;
      // Accès refusé : on n'interroge même pas les totaux (aucune donnée de résultat ne peut sortir, ni par le contenu ni par le temps).
      if (!acces.visible) return ok({ acces, participantCount, seuilAnonymeMin, view: null, desaccord: null, seuilDebatPct: seuil });
      const view = await resultsFor(poll, await pollRepo.listOptions(poll.id), respondents, finished);
      const desaccord = isManager(membership) && finished ? isDisagreement(view, seuil) : null;
      return ok({ acces, participantCount, seuilAnonymeMin, view, desaccord, seuilDebatPct: seuil });
    },

    async close({ pollId, requestingUserId, now }) {
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { poll, membership } = loaded.value;
      if (!canClosePoll(membership)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut clôturer un sondage.");
      const closedRow = await pollRepo.closeIfOpen(poll.id, requestingUserId, now);
      if (!closedRow) return fail("ALREADY_CLOSED", "Ce sondage est déjà terminé.");
      // Sondage anonyme : les bulletins sont scellés AVANT toute publication de résultat ou notification.
      const sealing = await sealIfNeeded(closedRow, now);
      // Le sondage EST clos, mais ses bulletins ne sont pas scellés : pas de résultats, pas de notification (reprise automatique).
      if (sealing.blocked) return fail("SEALING_PENDING", SEALING_PENDING_MESSAGE);
      const closed = sealing.poll;
      // Les résultats sont notifiés une fois (revendication atomique) ; un échec n'annule pas la clôture.
      await notifier.deliverAfterWrite({ pollId: poll.id, stage: "results", now });
      await homeInvalidator?.invalidate({ groupId: poll.groupId });
      return ok(await buildDetail(closed, membership, requestingUserId, now, null));
    },

    async participants({ pollId, requestingUserId, now }) {
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { poll, membership } = loaded.value;
      if (!isManager(membership)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut voir qui a répondu.");
      // Sondage anonyme : AUCUNE requête sur les réponses, pour personne.
      if (poll.anonyme) return fail("NOT_NOMINATIVE", "Ce sondage est anonyme : personne ne peut voir qui a répondu quoi.");
      const [counts, mine] = await Promise.all([pollRepo.countParticipants([poll.id]), pollRepo.participatedAmong([poll.id], requestingUserId)]);
      const acces = resultsAccess({ poll, now, hasAnswered: mine.has(poll.id), participantCount: counts.get(poll.id) ?? 0 });
      if (!acces.visible) return fail("RESULTS_HIDDEN", "Les réponses ne sont pas encore consultables.");
      const [rows, options] = await Promise.all([pollRepo.listNominativeAnswers(poll.id), pollRepo.listOptions(poll.id)]);
      const position = new Map(options.map((o) => [o.id, o.position]));
      const byUser = new Map<string, PollLine[]>();
      for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), { optionId: r.optionId, value: r.value }]);
      const resolved = await resolveMemberNames({ authRepo, groupRepo }, poll.groupId, [...byUser.keys()]);
      const name = new Map([...resolved].map(([id, entry]) => [id, entry.name ?? "Membre"]));
      const participants = [...byUser.entries()]
        .map(([userId, reponses]) => ({ userId, nom: name.get(userId) ?? "Membre", reponses: reponses.sort((a, b) => (position.get(a.optionId) ?? 0) - (position.get(b.optionId) ?? 0)) }))
        .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
      return ok({ participants });
    },

    async createDebate({ pollId, requestingUserId, projectId, now }) {
      if (!sujetService) return fail("INVALID_INPUT", "La création d'un sujet n'est pas disponible.");
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { poll, membership } = loaded.value;
      if (!isManager(membership)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut transformer un sondage en sujet de débat.");
      if (derivePollStatus(poll, now) !== "TERMINE") return fail("NOT_FINISHED", "Le sondage n'est pas terminé.");
      const [respondents, group, options] = await Promise.all([respondentsOf(poll), groupRepo.findGroupById(poll.groupId), pollRepo.listOptions(poll.id)]);
      const acces = resultsAccess({ poll, now, hasAnswered: true, participantCount: respondents });
      if (!acces.visible) return fail("RESULTS_HIDDEN", "Trop peu de réponses pour exploiter ce sondage.");
      const seuil = group?.sondageSeuilDebatPct ?? POLL_DEFAULT_DEBATE_THRESHOLD_PCT;
      const view = await resultsFor(poll, options, respondents, true);
      if (!isDisagreement(view, seuil)) return fail("NO_DISAGREEMENT", `Une réponse dépasse ${seuil} % : le sondage ne montre pas de désaccord.`);
      const project = await projectRepo.findProjectById(projectId);
      if (!project || project.groupId !== poll.groupId) return fail("NOT_FOUND", "Projet introuvable dans ce groupe.");
      if (isProjectClosed(project)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);

      // Aucune transaction n'est tenue pendant l'appel au service externe. L'idempotence vient de la clé `sourcePollId`
      // (unique côté sujet) : des appels parallèles ou un rejeu après un échec du rattachement renvoient LE MÊME sujet.
      // Si le sujet est supprimé plus tard, le lien repasse à NULL (clé libérée) : la passerelle peut alors être refaite.
      const sujet = await sujetService.proposeSujet({
        groupId: poll.groupId,
        projectId,
        requestingUserId,
        title: poll.question,
        description: debateDescription(poll, options, view, seuil),
        sourcePollId: poll.id,
        now,
      });
      if (!sujet.ok) return mapSujetError(sujet.error, sujet.message);
      const linked = await pollRepo.linkDebat(poll.id, sujet.value.id);
      // Le projet renvoyé est celui du sujet EXISTANT, pas celui de la demande.
      return ok({ sujetId: sujet.value.id, projectId: sujet.value.projectId, created: linked });
    },

    async createEvent({ pollId, requestingUserId, optionId, categorie, now }) {
      if (!eventService) return fail("INVALID_INPUT", "La création d'un événement n'est pas disponible.");
      const loaded = await loadForMember(pollId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { poll, membership } = loaded.value;
      if (!isManager(membership)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut créer l'événement.");
      if (poll.format !== "DATES") return fail("NOT_DATES", "Seul un sondage de dates peut donner un événement.");
      if (derivePollStatus(poll, now) !== "TERMINE") return fail("NOT_FINISHED", "Le sondage n'est pas terminé.");
      const [respondents, options] = await Promise.all([respondentsOf(poll), pollRepo.listOptions(poll.id)]);
      const acces = resultsAccess({ poll, now, hasAnswered: true, participantCount: respondents });
      if (!acces.visible) return fail("RESULTS_HIDDEN", "Trop peu de réponses pour exploiter ce sondage.");
      const view = await resultsFor(poll, options, respondents, true);
      if (view.bestOptionIds.length === 0) return fail("NO_BEST_DATE", "Aucune date n'a reçu de « Oui » ou de « Si besoin » : il n'y a pas de date à retenir.");
      let chosenId = view.bestOptionIds[0];
      if (optionId !== undefined) {
        if (!view.bestOptionIds.includes(optionId)) return fail("INVALID_INPUT", "Cette date n'est pas parmi les meilleures dates du sondage.");
        chosenId = optionId;
      } else {
        // Égalité parfaite sans choix explicite : la date la plus proche.
        const tied = options.filter((o) => view.bestOptionIds.includes(o.id) && o.startsAt).sort((a, b) => (a.startsAt?.getTime() ?? 0) - (b.startsAt?.getTime() ?? 0));
        chosenId = tied[0]?.id ?? chosenId;
      }
      const chosen = options.find((o) => o.id === chosenId);
      if (!chosen?.startsAt) return fail("INVALID_INPUT", "Date retenue introuvable.");
      const startsAt = chosen.startsAt;
      const endsAt = chosen.endsAt;
      const titre = poll.question.length > EVENT_TITLE_MAX ? `${poll.question.slice(0, EVENT_TITLE_MAX - 1)}…` : poll.question;

      const event = await eventService.create({
        groupId: poll.groupId,
        requestingUserId,
        titre,
        categorie: categorie ?? "AUTRE",
        startsAt,
        endsAt,
        projectId: poll.projectId,
        sourcePollId: poll.id,
        now,
      });
      if (!event.ok) {
        switch (event.error) {
          case "FORBIDDEN":
          case "NOT_FOUND":
          case "INVALID_INPUT":
          case "PROJECT_CLOSED":
          case "TOO_MANY_EVENTS":
            return fail(event.error, event.message);
        }
      }
      const linked = await pollRepo.linkEvenement(poll.id, event.value.id);
      return ok({ eventId: event.value.id, created: linked });
    },

    async forUne({ groupId, requestingUserId, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const current = await pollRepo.listCurrentForGroup(groupId, now, FORUNE_TAKE);
      if (current.length === 0) return ok(null);
      const answered = await pollRepo.participatedAmong(current.map((p) => p.id), requestingUserId);
      const chosen = current.find((p) => !answered.has(p.id)) ?? current[0];
      if (!chosen) return ok(null);
      const [summary] = await summarize([chosen], groupId, requestingUserId, now);
      return ok(summary ?? null);
    },

    async getSettings({ groupId, requestingUserId, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const group = await groupRepo.findGroupById(groupId);
      if (!group) return fail("NOT_FOUND", "Groupe introuvable.");
      return ok(settingsOf(group));
    },

    async updateSettings({ groupId, requestingUserId, patch, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      if (member.value.role !== "ADMINISTRATEUR") return fail("FORBIDDEN", "Seul un administrateur peut modifier les paramètres des sondages.");
      if (patch.dureeParDefautJours !== undefined && (!Number.isInteger(patch.dureeParDefautJours) || patch.dureeParDefautJours < 1 || patch.dureeParDefautJours > POLL_MAX_DURATION_DAYS)) {
        return fail("INVALID_INPUT", `La durée par défaut doit être un nombre entier de jours entre 1 et ${POLL_MAX_DURATION_DAYS}.`);
      }
      if (patch.seuilAnonymeMin !== undefined && (!Number.isInteger(patch.seuilAnonymeMin) || patch.seuilAnonymeMin < ANON_MIN_RESPONDENTS_FLOOR || patch.seuilAnonymeMin > ANON_MIN_RESPONDENTS_CEIL)) {
        return fail("INVALID_INPUT", `Le nombre minimal de répondants d'un sondage anonyme doit être un nombre entier entre ${ANON_MIN_RESPONDENTS_FLOOR} et ${ANON_MIN_RESPONDENTS_CEIL}.`);
      }
      if (patch.seuilDebatPct !== undefined && (!Number.isInteger(patch.seuilDebatPct) || patch.seuilDebatPct < POLL_DEBATE_THRESHOLD_MIN || patch.seuilDebatPct > POLL_DEBATE_THRESHOLD_MAX)) {
        return fail("INVALID_INPUT", `Le seuil de débat doit être un nombre entier entre ${POLL_DEBATE_THRESHOLD_MIN} et ${POLL_DEBATE_THRESHOLD_MAX} %.`);
      }
      const updated = await groupRepo.updateGroupPollSettings(groupId, {
        ...(patch.dureeParDefautJours !== undefined ? { sondageDureeJours: patch.dureeParDefautJours } : {}),
        ...(patch.seuilDebatPct !== undefined ? { sondageSeuilDebatPct: patch.seuilDebatPct } : {}),
        ...(patch.seuilAnonymeMin !== undefined ? { sondageSeuilAnonyme: patch.seuilAnonymeMin } : {}),
      });
      return ok(settingsOf(updated));
    },
  };
}
