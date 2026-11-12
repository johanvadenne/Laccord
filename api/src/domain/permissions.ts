import type { ModerationRepository } from "./repositories";
import type { Membership, Sanction } from "./types";

/**
 * Vérifications de permission partagées par les services de la tranche 2a
 * (projet, sujet, argument, question). R-01 : seul un membre au statut Actif
 * peut contribuer ou voter ; une personne = un compte = un vote.
 */

export function isActiveMember(membership: Membership | null): membership is Membership {
  return !!membership && membership.status === "ACTIF";
}

/**
 * Tranche 5 (R-131/§4.2, gan-harness/spec.md) : extension du concept "membre
 * Actif" — un membre avec une Sanction(niveau=SUSPENSION, expireAt > now)
 * active sur ce groupe est traité comme non-actif pour TOUTE lecture/écriture
 * scopant ce groupe. Ce point unique est le seul endroit où cette extension
 * est codée (voir `GroupRepository.findMembership`, qui l'applique déjà en
 * passant la suspension active trouvée ici, pour que tous les appelants —
 * existants ou nouveaux — en bénéficient sans vérification ad hoc dispatchée
 * dans chaque service).
 */
export function isActiveMemberNotSuspended(
  membership: Membership | null,
  activeSuspension: Sanction | null,
): membership is Membership {
  return isActiveMember(membership) && !activeSuspension;
}

export function isActiveAdministrator(membership: Membership | null): membership is Membership {
  return isActiveMember(membership) && membership.role === "ADMINISTRATEUR";
}

export function isActiveModerator(membership: Membership | null): membership is Membership {
  return isActiveMember(membership) && membership.role === "MODERATEUR";
}

export function isActiveAdminOrModerator(membership: Membership | null): membership is Membership {
  return isActiveAdministrator(membership) || isActiveModerator(membership);
}

/**
 * R-696/§4.2 (gan-harness/spec.md) : point central unique où une Restriction
 * (`Sanction(niveau=RESTRICTION, sujetId, expireAt > now)`) active est
 * détectée pour bloquer la création de contribution — ou toute réponse,
 * réaction ou soutien à une contribution — sur un sujet donné. Injecté de
 * façon identique dans les 4 services de contribution (Argument, Question,
 * Problème, Choix) plutôt que dupliqué service par service, exactement la
 * même leçon déjà tirée pour la garde de suspension centralisée dans
 * `GroupRepository.findMembership` : un seul endroit à corriger/étendre pour
 * que toute action présente ou future sur un sujet en bénéficie.
 *
 * `moderationRepo` reste optionnel au niveau de chaque service (comme pour
 * `findOrCreatePseudonyme`) pour ne pas forcer sa construction dans les
 * tests des tranches 1 à 4 qui n'en ont pas besoin ; sans lui, aucune
 * Restriction ne peut jamais être trouvée (jamais un "fail open" dangereux,
 * puisque l'absence du dépôt signifie simplement que la tranche 5 n'est pas
 * câblée dans ce contexte précis, pas qu'une vérification a été contournée).
 */
export async function isRestrictedOnSujet(
  moderationRepo: ModerationRepository | undefined,
  sujetId: string,
  userId: string,
  now: Date,
): Promise<boolean> {
  if (!moderationRepo) return false;
  const restriction = await moderationRepo.findActiveRestriction(userId, sujetId, now);
  return restriction !== null;
}

/**
 * Tranche 8 (R-320) : un projet clos est en lecture seule — aucune
 * contribution, aucun vote, aucune modification sur ses sujets. Point
 * central unique : `Sujet.projectClosedAt` est renseigné par
 * `SujetRepository` (jointure sur le projet), donc tout service d'écriture
 * qui charge déjà le sujet n'a qu'une seule ligne à ajouter :
 * `if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE)`.
 * La garde vient APRÈS le contrôle d'appartenance (un non-membre reçoit
 * FORBIDDEN, jamais une information sur l'état du projet).
 *
 * Exceptions volontaires (documentées dans gan-harness/generator-state.md) :
 * la modération (signalement d'un contenu, traitement, sanctions) et le
 * masquage d'un commentaire de vote restent possibles sur un projet clos,
 * car ils protègent les personnes et ne contribuent pas au débat.
 *
 * Atomicité (SEC-5 / DB-M4) : `isSujetReadOnly` lit `projectClosedAt` puis le
 * service écrit, SANS verrou entre les deux. Elle n'est donc atomique que pour
 * les trois votes (vote d'intérêt, vote de choix, vote final), dont la
 * transaction d'écriture prend `SELECT ... FOR SHARE` sur la ligne du projet
 * et relit son statut (`repositories/projectWriteGuard.ts`) : une clôture qui
 * s'engage en même temps est soit antérieure (le vote est refusé,
 * `PROJECT_CLOSED`), soit postérieure (elle attend la fin du vote).
 * FENÊTRE RESTANTE pour toutes les autres écritures (arguments, questions,
 * problèmes, options de choix, points d'accord, comptes rendus, réalisations,
 * proposition/édition de sujet) : une écriture qui a déjà passé la garde au
 * moment où la clôture est validée peut encore aboutir, au plus pendant la durée
 * d'une requête (quelques ms à dizaines de ms). Conséquence bornée : un contenu
 * supplémentaire apparaît dans un projet qui vient d'être clos ; il reste
 * consultable, modérable, et la réouverture le rend de nouveau éditable. Fermer
 * cette fenêtre exigerait de passer chaque dépôt d'écriture en transaction avec
 * `assertProjectOpenFor*` ; ce n'est pas fait pour limiter le périmètre.
 */
export const PROJECT_CLOSED_MESSAGE = "Ce projet est clos : il est consultable en lecture seule.";

export function isSujetReadOnly(sujet: { projectClosedAt: Date | null }): boolean {
  return sujet.projectClosedAt !== null;
}

export function isProjectClosed(project: { status: "EN_COURS" | "CLOS" }): boolean {
  return project.status === "CLOS";
}

