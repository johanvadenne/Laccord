import { isActiveAdminOrModerator, isActiveMember, isSujetReadOnly, PROJECT_CLOSED_MESSAGE } from "./permissions";
import { isPointAccordEligible, minRatio, type CampTally } from "./pointAccordLifecycle";
import type { ArgumentRepository, GroupRepository, PointAccordRepository, SujetRepository } from "./repositories";
import {
  fail,
  ok,
  type ArgumentOrientation,
  type ArgumentReaction,
  type PointAccord,
  type PointAccordStatut,
  type Result,
} from "./types";

export type PointAccordError = "FORBIDDEN" | "NOT_FOUND" | "NOT_EN_COURS" | "PROJECT_CLOSED";

export const POINT_ACCORD_MAX_SHOWN = 3;

export interface PointAccordView {
  argumentId: string;
  /** Orientation (Pour/Contre) de l'argument concerné — permet au client de construire un lien `?voir=pour|contre` fiable vers sa carte. */
  argumentOrientation: ArgumentOrientation;
  /** Extrait du texte de l'argument concerné, pour des libellés de lien distincts (accessibilité, revue a11y). */
  argumentText: string;
  statut: PointAccordStatut;
  pour: CampTally;
  contre: CampTally;
  minRatio: number;
  validatedAt: Date | null;
  validatedByUserId: string | null;
}

export interface PointAccordService {
  listTopForSujet(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ top: PointAccordView[]; othersCount: number }, PointAccordError>>;

  listOthersForSujet(input: {
    sujetId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<PointAccordView[], PointAccordError>>;

  validate(input: { argumentId: string; requestingUserId: string; now: Date }): Promise<Result<PointAccordView, PointAccordError>>;
}

export function createPointAccordService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  argumentRepo: ArgumentRepository;
  pointAccordRepo: PointAccordRepository;
}): PointAccordService {
  const { groupRepo, sujetRepo, argumentRepo, pointAccordRepo } = deps;

  /**
   * R-640 (corrigé) : le camp d'un réacteur est désormais celui figé sur sa
   * réaction au moment où elle a été posée (`ArgumentReaction.camp`), et non
   * plus recalculé depuis son `SujetAvis` courant — sinon un membre qui
   * change d'avis Pour <-> Contre après avoir réagi ferait basculer
   * rétroactivement ses anciennes réactions dans l'autre camp, ce qui peut
   * manipuler un point d'accord déjà validé (snapshot figé sur cette base).
   * `camp === null` (Sans avis, ou pas d'avis au moment de la réaction) ->
   * exclu des deux camps, comme déjà prévu.
   */
  function campTalliesFor(reactions: Array<Pick<ArgumentReaction, "type" | "camp">>): { pour: CampTally; contre: CampTally } {
    const pour: CampTally = { dAccord: 0, pasDAccord: 0 };
    const contre: CampTally = { dAccord: 0, pasDAccord: 0 };
    for (const reaction of reactions) {
      if (reaction.camp !== "POUR" && reaction.camp !== "CONTRE") continue;
      const tally = reaction.camp === "POUR" ? pour : contre;
      if (reaction.type === "D_ACCORD") tally.dAccord += 1;
      else tally.pasDAccord += 1;
    }
    return { pour, contre };
  }

  /**
   * Construit la vue de tous les arguments actuellement "points d'accord"
   * (En cours ou Validé) d'un sujet, triée par le pourcentage minimum des
   * deux camps (R-641). Évaluation paresseuse : un argument qui atteint le
   * seuil pour la première fois est marqué "En cours" ici même (jamais via
   * une tâche planifiée). Une fois Validé, l'affichage est figé sur le
   * snapshot pris à la validation, quelles que soient les réactions
   * ultérieures (dernier point de R-645).
   *
   * Chargement groupé (pas de N+1) : un seul aller-retour DB pour tous les
   * `PointAccord` déjà existants des arguments du sujet, et un seul pour
   * toutes leurs réactions, puis assemblage en mémoire — plutôt qu'un
   * aller-retour par argument.
   */
  async function buildAllViews(sujetId: string, now: Date): Promise<PointAccordView[]> {
    const arguments_ = await argumentRepo.listArgumentsForSujet(sujetId);
    const liveArguments = arguments_.filter((a) => !a.withdrawnAt);
    const argumentIds = liveArguments.map((a) => a.id);

    const [pointAccords, allReactions] = await Promise.all([
      pointAccordRepo.listByArgumentIds(argumentIds),
      argumentRepo.listReactionsForArguments(argumentIds),
    ]);
    const pointAccordByArgumentId = new Map<string, PointAccord>(pointAccords.map((pa) => [pa.argumentId, pa] as const));
    const reactionsByArgumentId = new Map<string, ArgumentReaction[]>();
    for (const reaction of allReactions) {
      const list = reactionsByArgumentId.get(reaction.argumentId);
      if (list) list.push(reaction);
      else reactionsByArgumentId.set(reaction.argumentId, [reaction]);
    }

    const views: PointAccordView[] = [];
    for (const argument of liveArguments) {
      const existing = pointAccordByArgumentId.get(argument.id) ?? null;
      if (existing?.statut === "VALIDE") {
        const pour = { dAccord: existing.snapshotPourDAccord ?? 0, pasDAccord: existing.snapshotPourPasDAccord ?? 0 };
        const contre = { dAccord: existing.snapshotContreDAccord ?? 0, pasDAccord: existing.snapshotContrePasDAccord ?? 0 };
        views.push({
          argumentId: argument.id,
          argumentOrientation: argument.orientation,
          argumentText: argument.text ?? "",
          statut: "VALIDE",
          pour,
          contre,
          minRatio: minRatio(pour, contre),
          validatedAt: existing.validatedAt,
          validatedByUserId: existing.validatedByUserId,
        });
        continue;
      }

      const reactions = reactionsByArgumentId.get(argument.id) ?? [];
      const { pour, contre } = campTalliesFor(reactions);
      const eligibleNow = isPointAccordEligible(pour, contre);

      if (existing?.statut === "EN_COURS" || eligibleNow) {
        if (!existing && eligibleNow) {
          await pointAccordRepo.findOrCreateEnCours(argument.id, now);
        }
        views.push({
          argumentId: argument.id,
          argumentOrientation: argument.orientation,
          argumentText: argument.text ?? "",
          statut: "EN_COURS",
          pour,
          contre,
          minRatio: minRatio(pour, contre),
          validatedAt: null,
          validatedByUserId: null,
        });
      }
    }

    views.sort((a, b) => b.minRatio - a.minRatio);
    return views;
  }

  return {
    async listTopForSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter les points d'accord.");
      }
      const all = await buildAllViews(sujetId, now);
      return ok({ top: all.slice(0, POINT_ACCORD_MAX_SHOWN), othersCount: Math.max(0, all.length - POINT_ACCORD_MAX_SHOWN) });
    },

    async listOthersForSujet({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) {
        return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter les points d'accord.");
      }
      const all = await buildAllViews(sujetId, now);
      return ok(all.slice(POINT_ACCORD_MAX_SHOWN));
    },

    async validate({ argumentId, requestingUserId, now }) {
      const argument = await argumentRepo.findArgumentById(argumentId);
      if (!argument) return fail("NOT_FOUND", "Contribution introuvable.");
      const sujet = await sujetRepo.findSujetById(argument.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : la garde "membre actif" s'applique aussi à cette action réservée aux admin/modérateurs.
      if (!isActiveMember(membership) || !isActiveAdminOrModerator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut valider un point d'accord.");
      }
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const existing = await pointAccordRepo.findByArgumentId(argumentId);
      if (existing?.statut === "VALIDE") {
        return fail("NOT_EN_COURS", "Ce point d'accord n'est pas (ou plus) « En cours ».");
      }

      const reactions = await argumentRepo.listReactionsForArgument(argumentId);
      const { pour, contre } = campTalliesFor(reactions);

      // La validation peut être le premier moment où l'éligibilité est
      // évaluée pour cet argument (ex. appelée directement, sans passage
      // préalable par la liste) : on applique la même évaluation paresseuse
      // ici plutôt que d'exiger un appel préalable à listTopForSujet.
      if (!existing) {
        if (!isPointAccordEligible(pour, contre)) {
          return fail("NOT_EN_COURS", "Ce point d'accord n'est pas (ou plus) « En cours ».");
        }
        await pointAccordRepo.findOrCreateEnCours(argumentId, now);
      }

      const updated = await pointAccordRepo.validateIfCurrent(argumentId, requestingUserId, now, {
        snapshotPourDAccord: pour.dAccord,
        snapshotPourPasDAccord: pour.pasDAccord,
        snapshotContreDAccord: contre.dAccord,
        snapshotContrePasDAccord: contre.pasDAccord,
      });
      if (!updated) return fail("NOT_EN_COURS", "Ce point d'accord n'est pas (ou plus) « En cours ».");
      return ok({
        argumentId,
        argumentOrientation: argument.orientation,
        argumentText: argument.text ?? "",
        statut: "VALIDE",
        pour,
        contre,
        minRatio: minRatio(pour, contre),
        validatedAt: updated.validatedAt,
        validatedByUserId: updated.validatedByUserId,
      });
    },
  };
}
