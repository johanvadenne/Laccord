import { computeBalanceSides, type BalanceSide } from "./balance";
import { effectiveAnonymatMode, resolveEstAnonyme } from "./moderationLifecycle";
import type { NotificationService } from "./notificationService";
import {
  isActiveAdminOrModerator,
  isActiveMember,
  isRestrictedOnSujet,
  isSujetReadOnly,
  PROJECT_CLOSED_MESSAGE,
} from "./permissions";
import type { RealtimePort } from "./realtimePort";
import type { ArgumentRepository, GroupRepository, ModerationRepository, SujetRepository } from "./repositories";
import { resolveLazyTransition } from "./sujetService";
import {
  fail,
  ok,
  type ArgumentContribution,
  type ArgumentOrientation,
  type ArgumentReactionCamp,
  type ArgumentReactionType,
  type Result,
} from "./types";

export type ArgumentError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "NOT_IN_DEBAT"
  | "LOCKED"
  | "NOT_LOCKED"
  | "ALREADY_WITHDRAWN"
  | "CANNOT_REACT_TO_OWN_ARGUMENT"
  /** Tranche 5 (R-696) : une Sanction(RESTRICTION) active sur ce sujet empêche de créer/préciser une contribution (le vote reste possible). */
  | "RESTRICTED"
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED"
  /**
   * Tranche 5 (revue post-GAN, point 4) : un Argument ayant un Signalement
   * encore `EN_ATTENTE` ne peut pas être retiré par son auteur — le retrait
   * peut supprimer la ligne définitivement (chemin "non verrouillé" de
   * `withdrawOrDeleteArgument`), ce qui laisserait le signalement orphelin
   * et ferait échouer `treatSignalement` avec une exception non gérée au
   * lieu d'un refus propre.
   */
  | "HAS_PENDING_REPORT";

export const ARGUMENT_TEXT_MAX_LENGTH = 200;
export const ARGUMENT_REPLY_MAX_LENGTH = 300;
export const BALANCE_SIDE_PREVIEW_COUNT = 3;

export interface ArgumentWithCounts extends ArgumentContribution {
  dAccordCount: number;
  pasDAccordCount: number;
  replyCount: number;
  locked: boolean;
  /** R-658 : id du nouvel argument qui précise celui-ci, s'il en existe un. */
  precisedByArgumentId: string | null;
  /** Réaction déjà posée par l'utilisateur courant, le cas échéant (pour l'état visuel des boutons). */
  ownReaction: ArgumentReactionType | null;
  /**
   * Tranche 5 (§14) : `authorUserId` réel, seulement si la contribution n'est
   * pas anonyme ou si le demandeur en est l'auteur — `null` sinon (même pour
   * un administrateur/modérateur en vue normale, R-120). Toujours préférer ce
   * champ à `authorUserId` (hérité d'`ArgumentContribution`) pour l'affichage.
   */
  displayAuthorUserId: string | null;
  /** Numéro de pseudonyme stable (« Membre N ») si la contribution est anonyme, sinon `null`. */
  pseudonymeNumero: number | null;
  isOwnContribution: boolean;
  /** `true` si `masqueAt` est renseigné, quel que soit le rôle du demandeur (pour l'affichage de la mention). */
  isMasked: boolean;
  /** Mention explicite à afficher à la place du texte pour un demandeur non admin/modérateur (R-130). */
  maskedReason: string | null;
}

export interface ArgumentService {
  createArgument(input: {
    sujetId: string;
    requestingUserId: string;
    orientation: ArgumentOrientation;
    text: string;
    detail?: string | null;
    /** Tranche 5 (R-120) : choix de l'auteur, respecté seulement si le mode effectif du sujet est MIXTE. */
    estAnonyme?: boolean;
    now: Date;
  }): Promise<Result<ArgumentContribution, ArgumentError>>;

  reactToArgument(input: {
    argumentId: string;
    requestingUserId: string;
    type: ArgumentReactionType;
    /** Tranche 5 : propagé à `requireActiveMemberOfSujetGroup` (garde "membre suspendu", obligatoire depuis l'itération 002). */
    now: Date;
  }): Promise<Result<{ dAccord: number; pasDAccord: number }, ArgumentError>>;

  replyToArgument(input: {
    argumentId: string;
    requestingUserId: string;
    text: string;
    now: Date;
  }): Promise<Result<{ id: string }, ArgumentError>>;

  editArgument(input: {
    argumentId: string;
    requestingUserId: string;
    text: string;
    detail: string | null;
    now: Date;
  }): Promise<Result<ArgumentContribution, ArgumentError>>;

  withdrawArgument(input: {
    argumentId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<ArgumentContribution | { withdrawn: true; deleted: true }, ArgumentError>>;

  preciseArgument(input: {
    argumentId: string;
    requestingUserId: string;
    text: string;
    now: Date;
  }): Promise<Result<ArgumentContribution, ArgumentError>>;

  getBalance(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ pour: BalanceSide<ArgumentWithCounts>; contre: BalanceSide<ArgumentWithCounts> }, ArgumentError>>;

  listArgumentsBySide(input: {
    sujetId: string;
    requestingUserId: string;
    orientation: ArgumentOrientation;
    now: Date;
  }): Promise<Result<ArgumentWithCounts[], ArgumentError>>;

  listReplies(input: {
    argumentId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ id: string; authorUserId: string | null; text: string; createdAt: Date }[], ArgumentError>>;
}

export function createArgumentService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  argumentRepo: ArgumentRepository;
  /** Tranche 5 : optionnel pour ne pas changer la construction du service dans les tests des tranches 1 à 4 ; sans lui, anonymat et restriction sont simplement désactivés (comportement identique à avant cette tranche). */
  moderationRepo?: ModerationRepository;
  /**
   * Tranche 6 : optionnel, même raison que `moderationRepo` ci-dessus — sans
   * lui, aucune notification n'est émise et aucun événement SSE "nouvelle
   * contribution" n'est publié (comportement identique à avant cette
   * tranche, jamais un "fail open" dangereux : juste l'absence du câblage).
   */
  notificationService?: NotificationService;
  realtime?: RealtimePort;
}): ArgumentService {
  const { groupRepo, sujetRepo, argumentRepo, moderationRepo, notificationService, realtime } = deps;

  async function requireActiveMemberOfSujetGroup(sujetId: string, requestingUserId: string, now: Date) {
    const sujet = await sujetRepo.findSujetById(sujetId);
    if (!sujet) return fail<ArgumentError>("NOT_FOUND", "Sujet introuvable.");
    // Tranche 5 : `now` propage la détection de suspension jusqu'au point
    // central `findMembership` (voir repositories.ts) — obligatoire pour
    // tous les appelants depuis le Bug Critique #1 (itération 002) : plus
    // aucun appel historique n'omet `now`, le compilateur TypeScript l'exige.
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) {
      return fail<ArgumentError>("FORBIDDEN", "Seul un membre actif du groupe peut participer.");
    }
    return ok(sujet);
  }

  /**
   * R-696 : refuse la création, réponse ou réaction à une contribution si une
   * Restriction active cible ce sujet pour cet utilisateur. Délègue au point
   * central `isRestrictedOnSujet` (permissions.ts), partagé avec
   * questionService/problemeService/choixService.
   */
  async function checkNotRestricted(sujetId: string, requestingUserId: string, now: Date): Promise<ArgumentError | null> {
    return (await isRestrictedOnSujet(moderationRepo, sujetId, requestingUserId, now)) ? "RESTRICTED" : null;
  }

  /** R-130 : un contenu masqué reste visible (texte réel) pour un admin/modérateur, afin de traiter le signalement. */
  async function isRequesterAdminOrModerator(groupId: string, requestingUserId: string, now: Date): Promise<boolean> {
    const membership = await groupRepo.findMembership(requestingUserId, groupId, now);
    return isActiveAdminOrModerator(membership);
  }

  async function isLocked(argumentId: string): Promise<boolean> {
    const counts = await argumentRepo.countReactions(argumentId);
    const replyCount = await argumentRepo.countReplies(argumentId);
    return counts.dAccord + counts.pasDAccord > 0 || replyCount > 0;
  }

  /**
   * R-640 (corrigé) : détermine le camp du réacteur au moment précis où il
   * réagit, à partir de son SujetAvis courant — jamais recalculé par la
   * suite, pour qu'un changement d'avis ultérieur ne puisse pas faire
   * basculer rétroactivement cette réaction d'un camp à l'autre (voir
   * pointAccordService.ts). Null si "Sans avis" ou si aucun avis n'a encore
   * été donné : la réaction ne compte alors dans aucun camp.
   */
  async function campAtReactionTime(sujetId: string, userId: string): Promise<ArgumentReactionCamp | null> {
    const avis = await sujetRepo.findAvis(sujetId, userId);
    if (avis?.valeur === "POUR" || avis?.valeur === "CONTRE") return avis.valeur;
    return null;
  }

  async function withCounts(
    argument: ArgumentContribution,
    requestingUserId: string,
    precisedByMap?: Map<string, string>,
    viewerIsAdminOrModerator = false,
  ): Promise<ArgumentWithCounts> {
    const [counts, replyCount, ownReaction] = await Promise.all([
      argumentRepo.countReactions(argument.id),
      argumentRepo.countReplies(argument.id),
      argumentRepo.findReaction(argument.id, requestingUserId),
    ]);

    const isOwnContribution = argument.authorUserId === requestingUserId;

    // R-120 : « Membre N » pour tout le monde sauf l'auteur lui-même, y
    // compris pour les administrateurs/modérateurs en vue normale (seule la
    // révélation ponctuelle via signalement, hors de cette vue, y fait
    // exception — voir moderationService.revealIdentite).
    let pseudonymeNumero: number | null = null;
    if (argument.estAnonyme && moderationRepo) {
      const pseudo = await moderationRepo.findPseudonyme(argument.sujetId, argument.authorUserId);
      pseudonymeNumero = pseudo?.numero ?? null;
    }
    const displayAuthorUserId = !argument.estAnonyme || isOwnContribution ? argument.authorUserId : null;

    // R-130 : contenu masqué non exposé publiquement, mais toujours visible
    // par les admins/modérateurs pour traiter le signalement.
    const isMasked = argument.masqueAt !== null;
    const maskedReason = isMasked
      ? argument.masqueAutomatique
        ? "Contenu masqué en attente de modération."
        : `Contenu masqué par un modérateur, motif : ${argument.masqueMotif ?? "non précisé"}.`
      : null;
    const hideFromViewer = isMasked && !viewerIsAdminOrModerator && !isOwnContribution;

    return {
      ...argument,
      text: hideFromViewer ? null : argument.text,
      detail: hideFromViewer ? null : argument.detail,
      dAccordCount: counts.dAccord,
      pasDAccordCount: counts.pasDAccord,
      replyCount,
      locked: counts.dAccord + counts.pasDAccord > 0 || replyCount > 0,
      precisedByArgumentId: precisedByMap?.get(argument.id) ?? null,
      ownReaction: ownReaction?.type ?? null,
      displayAuthorUserId,
      pseudonymeNumero,
      isOwnContribution,
      isMasked,
      maskedReason,
    };
  }

  /** R-658 : construit, à partir de tous les arguments d'un sujet, la relation inverse "précisé par". */
  function buildPrecisedByMap(all: ArgumentContribution[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const a of all) {
      if (a.linkedFromArgumentId) {
        map.set(a.linkedFromArgumentId, a.id);
      }
    }
    return map;
  }

  return {
    async createArgument({ sujetId, requestingUserId, orientation, text, detail, estAnonyme, now }) {
      const sujetResult = await requireActiveMemberOfSujetGroup(sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      if (isSujetReadOnly(sujetResult.value)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);

      const restricted = await checkNotRestricted(sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus publier de contribution sur ce sujet (restriction en cours).");

      const resolved = await resolveLazyTransition(sujetRepo, sujetResult.value, now);
      if (resolved.status !== "DEBAT") {
        return fail("NOT_IN_DEBAT", "On ne peut donner une raison d'être pour ou contre que pendant le débat.");
      }

      const trimmed = text.trim();
      if (trimmed.length === 0 || trimmed.length > ARGUMENT_TEXT_MAX_LENGTH) {
        return fail("INVALID_INPUT", `Le texte doit contenir entre 1 et ${ARGUMENT_TEXT_MAX_LENGTH} caractères.`);
      }

      // R-120 : Nominatif/Anonyme forcent le comportement, seul Mixte
      // respecte le choix de l'auteur ; le pseudonyme est attribué au
      // premier besoin (première contribution anonyme de cet auteur sur ce
      // sujet), jamais recalculé par la suite.
      const group = await groupRepo.findGroupById(resolved.groupId);
      const mode = effectiveAnonymatMode(resolved.anonymatMode, group?.anonymatMode ?? "NOMINATIF");
      const finalEstAnonyme = resolveEstAnonyme(mode, estAnonyme ?? false);
      if (finalEstAnonyme && moderationRepo) {
        await moderationRepo.findOrCreatePseudonyme(sujetId, requestingUserId, now);
      }

      const argument = await argumentRepo.createArgument({
        sujetId,
        authorUserId: requestingUserId,
        orientation,
        text: trimmed,
        detail: detail?.trim() || null,
        estAnonyme: finalEstAnonyme,
      });
      await sujetRepo.recordFollow(sujetId, requestingUserId); // R-672

      // Tranche 6 (R-683, cas d'usage 2 du canal SSE) : un nouvel Argument
      // publié pendant le débat déclenche le bandeau "nouvelle contribution"
      // chez les autres membres qui consultent activement cette page — jamais
      // inséré directement sous leurs yeux (c'est au client de l'afficher
      // après un clic explicite). Les destinataires sont les membres Actifs
      // du groupe au moment de l'émission (calcul centralisé, jamais confié
      // au distributeur SSE lui-même, voir domain/realtimePort.ts).
      if (realtime) {
        const members = await groupRepo.listMembershipsForGroup(resolved.groupId);
        const targetUserIds = members
          .filter((m) => m.status === "ACTIF" && m.userId !== requestingUserId)
          .map((m) => m.userId);
        if (targetUserIds.length > 0) {
          await realtime.publish({ kind: "contribution", targetUserIds, payload: { groupId: resolved.groupId, sujetId } });
        }
      }

      return ok(argument);
    },

    async reactToArgument({ argumentId, requestingUserId, type, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      if (argument.withdrawnAt) return fail("ALREADY_WITHDRAWN", "Cette contribution a été retirée par son auteur.");
      if (argument.authorUserId === requestingUserId) {
        return fail("CANNOT_REACT_TO_OWN_ARGUMENT", "Vous ne pouvez pas réagir à votre propre contribution.");
      }
      const sujetResult = await requireActiveMemberOfSujetGroup(argument.sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      if (isSujetReadOnly(sujetResult.value)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);

      const restricted = await checkNotRestricted(argument.sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus réagir aux contributions de ce sujet (restriction en cours).");

      const camp = await campAtReactionTime(argument.sujetId, requestingUserId);
      await argumentRepo.upsertReaction({ argumentId, userId: requestingUserId, type, camp });
      await sujetRepo.recordFollow(argument.sujetId, requestingUserId); // R-672
      const counts = await argumentRepo.countReactions(argumentId);
      return ok({ dAccord: counts.dAccord, pasDAccord: counts.pasDAccord });
    },

    async replyToArgument({ argumentId, requestingUserId, text, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      if (argument.withdrawnAt) return fail("ALREADY_WITHDRAWN", "Cette contribution a été retirée par son auteur.");
      const sujetResult = await requireActiveMemberOfSujetGroup(argument.sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      if (isSujetReadOnly(sujetResult.value)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);

      const restricted = await checkNotRestricted(argument.sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus répondre aux contributions de ce sujet (restriction en cours).");

      const trimmed = text.trim();
      if (trimmed.length === 0 || trimmed.length > ARGUMENT_REPLY_MAX_LENGTH) {
        return fail("INVALID_INPUT", `La réponse doit contenir entre 1 et ${ARGUMENT_REPLY_MAX_LENGTH} caractères.`);
      }
      const reply = await argumentRepo.addReply({ argumentId, authorUserId: requestingUserId, text: trimmed });
      await sujetRepo.recordFollow(argument.sujetId, requestingUserId); // R-672

      // Tranche 6 : R-1614 (jamais pour sa propre action) est garanti par
      // `notificationService.emit` lui-même (centralisé), pas seulement par
      // le fait que l'auteur de la réponse figure rarement parmi les
      // destinataires ici.
      if (notificationService) {
        const sujet = sujetResult.value;
        const group = await groupRepo.findGroupById(sujet.groupId);
        const mode = effectiveAnonymatMode(sujet.anonymatMode, group?.anonymatMode ?? "NOMINATIF");
        await notificationService.emit({
          type: "REPONSE_CONTRIBUTION",
          actorUserId: requestingUserId,
          // R-1622 : les réponses ne portent pas de choix d'anonymat propre
          // (contrairement à l'Argument lui-même) — en mode Anonyme, l'acteur
          // déclencheur reste néanmoins désigné par "Un membre" dans le titre.
          actorAnonyme: mode === "ANONYME",
          recipientUserIds: [argument.authorUserId],
          groupId: sujet.groupId,
          sujetId: argument.sujetId,
          lienUrl: `/sujets/${argument.sujetId}#argument-${argument.id}`,
          important: true,
          context: { sujetTitle: sujet.title },
          now,
        });
      }

      return ok({ id: reply.id });
    },

    async editArgument({ argumentId, requestingUserId, text, detail, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      if (argument.authorUserId !== requestingUserId) {
        return fail("FORBIDDEN", "Seul l'auteur peut modifier cette contribution.");
      }
      const sujetResult = await requireActiveMemberOfSujetGroup(argument.sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      if (isSujetReadOnly(sujetResult.value)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (argument.withdrawnAt) return fail("ALREADY_WITHDRAWN", "Cette contribution a été retirée.");
      if (await isLocked(argumentId)) {
        return fail("LOCKED", "Cette contribution a déjà reçu une réaction ou une réponse ; elle ne peut plus être modifiée.");
      }
      const trimmed = text.trim();
      if (trimmed.length === 0 || trimmed.length > ARGUMENT_TEXT_MAX_LENGTH) {
        return fail("INVALID_INPUT", `Le texte doit contenir entre 1 et ${ARGUMENT_TEXT_MAX_LENGTH} caractères.`);
      }
      const updated = await argumentRepo.updateArgumentText(argumentId, {
        text: trimmed,
        detail: detail?.trim() || null,
      });
      return ok(updated);
    },

    async withdrawArgument({ argumentId, requestingUserId, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      if (argument.authorUserId !== requestingUserId) {
        return fail("FORBIDDEN", "Seul l'auteur peut retirer cette contribution.");
      }
      const sujetResult = await requireActiveMemberOfSujetGroup(argument.sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      if (isSujetReadOnly(sujetResult.value)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (argument.withdrawnAt) return fail("ALREADY_WITHDRAWN", "Cette contribution a déjà été retirée.");

      // Revue post-GAN, point 4 : empêche le signalement orphelin plutôt que
      // de le laisser se produire puis de devoir le rattraper dans
      // `treatSignalement`. Si `moderationRepo` n'est pas câblé (tests des
      // tranches 1 à 4), ce contrôle est simplement absent, comme pour
      // `checkNotRestricted` ailleurs dans ce service.
      if (moderationRepo) {
        const signalements = await moderationRepo.listSignalementsForContent("ARGUMENT", argumentId);
        if (signalements.some((s) => s.statut === "EN_ATTENTE")) {
          return fail(
            "HAS_PENDING_REPORT",
            "Cette contribution ne peut pas être retirée tant qu'un signalement est en attente de traitement.",
          );
        }
      }

      // R-659 : décision (supprimer si non verrouillé, sinon retirer avec texte
      // masqué) et action combinées de façon atomique par le dépôt, pour éviter
      // une course TOCTOU entre ce contrôle et l'écriture (une réaction ou une
      // réponse créée entre les deux ne doit jamais être perdue silencieusement).
      const result = await argumentRepo.withdrawOrDeleteArgument(argumentId, now);
      if (result.deleted) return ok({ withdrawn: true, deleted: true });
      return ok(result.argument);
    },

    async preciseArgument({ argumentId, requestingUserId, text, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      if (argument.authorUserId !== requestingUserId) {
        return fail("FORBIDDEN", "Seul l'auteur peut préciser cette contribution.");
      }
      const sujetResult = await requireActiveMemberOfSujetGroup(argument.sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      if (isSujetReadOnly(sujetResult.value)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const restricted = await checkNotRestricted(argument.sujetId, requestingUserId, now);
      if (restricted) return fail(restricted, "Vous ne pouvez plus publier de contribution sur ce sujet (restriction en cours).");
      if (!(await isLocked(argumentId))) {
        return fail("NOT_LOCKED", "Cette contribution peut encore être modifiée directement ; inutile de la préciser.");
      }
      const trimmed = text.trim();
      if (trimmed.length === 0 || trimmed.length > ARGUMENT_TEXT_MAX_LENGTH) {
        return fail("INVALID_INPUT", `Le texte doit contenir entre 1 et ${ARGUMENT_TEXT_MAX_LENGTH} caractères.`);
      }
      const precision = await argumentRepo.createArgument({
        sujetId: argument.sujetId,
        authorUserId: requestingUserId,
        orientation: argument.orientation,
        text: trimmed,
        linkedFromArgumentId: argument.id,
      });
      return ok(precision);
    },

    async getBalance({ sujetId, requestingUserId, now }) {
      const sujetResult = await requireActiveMemberOfSujetGroup(sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      const viewerIsAdminOrModerator = await isRequesterAdminOrModerator(sujetResult.value.groupId, requestingUserId, now);

      const all = await argumentRepo.listArgumentsForSujet(sujetId);
      const precisedByMap = buildPrecisedByMap(all);
      const withCountsAll = await Promise.all(all.map((a) => withCounts(a, requestingUserId, precisedByMap, viewerIsAdminOrModerator)));

      const sortSide = (orientation: ArgumentOrientation) =>
        withCountsAll
          .filter((a) => a.orientation === orientation)
          .sort((a, b) => {
            if (b.dAccordCount !== a.dAccordCount) return b.dAccordCount - a.dAccordCount;
            return a.createdAt.getTime() - b.createdAt.getTime();
          });

      const pourSorted = sortSide("POUR");
      const contreSorted = sortSide("CONTRE");
      // R-650/651 : même nombre affiché de chaque côté au départ (logique
      // partagée avec la balance avantages/inconvénients d'un Choix à faire,
      // voir domain/balance.ts).
      const { left, right } = computeBalanceSides(pourSorted, contreSorted, BALANCE_SIDE_PREVIEW_COUNT);
      return ok({ pour: left, contre: right });
    },

    async listArgumentsBySide({ sujetId, requestingUserId, orientation, now }) {
      const sujetResult = await requireActiveMemberOfSujetGroup(sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      const viewerIsAdminOrModerator = await isRequesterAdminOrModerator(sujetResult.value.groupId, requestingUserId, now);
      const all = await argumentRepo.listArgumentsForSujet(sujetId);
      const precisedByMap = buildPrecisedByMap(all);
      const withCountsAll = await Promise.all(
        all
          .filter((a) => a.orientation === orientation)
          .map((a) => withCounts(a, requestingUserId, precisedByMap, viewerIsAdminOrModerator)),
      );
      withCountsAll.sort((a, b) => {
        if (b.dAccordCount !== a.dAccordCount) return b.dAccordCount - a.dAccordCount;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
      return ok(withCountsAll);
    },

    async listReplies({ argumentId, requestingUserId, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      const sujetResult = await requireActiveMemberOfSujetGroup(argument.sujetId, requestingUserId, now);
      if (!sujetResult.ok) return sujetResult;
      const replies = await argumentRepo.listReplies(argumentId);
      // Anonymat (R-120) : en mode ANONYME, ou quand l'auteur d'une contribution anonyme repond a la sienne, l'identifiant du repondant n'est jamais
      // expose (sauf a lui-meme) : il reconstituerait l'auteur de la contribution anonyme.
      const group = await groupRepo.findGroupById(sujetResult.value.groupId);
      const mode = effectiveAnonymatMode(sujetResult.value.anonymatMode, group?.anonymatMode ?? "NOMINATIF");
      return ok(
        replies.map((r) => {
          const hide = r.authorUserId !== requestingUserId && (mode === "ANONYME" || (argument.estAnonyme && r.authorUserId === argument.authorUserId));
          return { id: r.id, authorUserId: hide ? null : r.authorUserId, text: r.text, createdAt: r.createdAt };
        }),
      );
    },
  };
}
