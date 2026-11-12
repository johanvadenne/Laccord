/**
 * Logique pure de la tranche 6 — Notifications et temps réel (gan-harness/spec.md).
 *
 * Volontairement sans Prisma ni horloge système, pour être testée
 * unitairement avec une échéance injectée — même mécanique que
 * `moderationLifecycle.ts`/`sujetLifecycle.ts` des tranches précédentes.
 */
import type { AnnouncementLevel, GroupNotificationMode, NotificationCanalEmail, NotificationType, SanctionNiveau } from "./types";

/** R-1610/1611 : fenêtre de regroupement anti-saturation, une heure. */
export const GROUPING_WINDOW_MS = 60 * 60 * 1000;

/**
 * R-1610/1611 : une notification existante (même destinataire, même `type` +
 * `sujetId`) ne peut recevoir un regroupement que si elle n'est pas encore
 * lue ET a été créée (ou mise à jour par un regroupement précédent) il y a
 * moins d'une heure. `now` est toujours injecté par l'appelant (jamais
 * `Date.now()` ici) — même discipline que le reste du projet.
 */
export function isGroupable(existing: { luAt: Date | null; createdAt: Date }, now: Date): boolean {
  if (existing.luAt !== null) return false;
  return now.getTime() - existing.createdAt.getTime() < GROUPING_WINDOW_MS;
}

/**
 * R-1613 : la préférence par groupe `DEFAUT` retombe sur la préférence
 * générale ; `IMPORTANTES`/`AUCUNE` priment pour ce groupe précis, quelle que
 * soit la préférence générale.
 */
export function resolveEffectiveCanalEmail(
  general: NotificationCanalEmail,
  groupMode: GroupNotificationMode,
): NotificationCanalEmail {
  if (groupMode === "DEFAUT") return general;
  return groupMode;
}

/**
 * R-1613 : e-mail envoyé si la préférence effective est `TOUTES`, ou si elle
 * est `IMPORTANTES` et que la notification est importante — jamais si
 * `AUCUNE`. Le centre de notifications, lui, enregistre toujours l'événement
 * (voir notificationService.ts), indépendamment de cette fonction.
 */
export function shouldSendEmail(effective: NotificationCanalEmail, important: boolean): boolean {
  if (effective === "TOUTES") return true;
  if (effective === "IMPORTANTES") return important;
  return false;
}

/**
 * R-1622 : en mode anonyme, le nom de l'auteur déclencheur est remplacé par
 * "Un membre" dans le texte de la notification. `actorAnonyme = true` signale
 * que l'appelant a déjà déterminé (via les règles d'anonymat de la tranche 5)
 * que cet acteur doit être désigné ainsi ; `actorLabel` n'est alors jamais
 * utilisé.
 */
export function resolveActorLabel(actorLabel: string | null, actorAnonyme: boolean): string {
  if (actorAnonyme || !actorLabel) return "Un membre";
  return actorLabel;
}

export interface NotificationTemplateContext {
  sujetTitle?: string;
  groupName?: string;
  tacheTitre?: string;
  motif?: string | null;
  niveau?: SanctionNiveau;
  adhesionDecision?: "ACCEPTEE" | "REFUSEE";
  annonceTitre?: string;
  annonceNiveau?: AnnouncementLevel;
  /** Tranche 10 : événements. */
  evenementTitre?: string;
  /** « dimanche 15 novembre à 12 h » (heure de Paris). */
  evenementQuand?: string;
  /** Phrases courtes du changement (« Nouvelle heure : 10 h »). */
  evenementChangements?: string[];
  evenementDecision?: "VALIDEE" | "REFUSEE" | "REPONSE_RETIREE" | "ATTENTE_RETIREE";
  /** Tranche 11 : sondages (jamais le contenu des réponses). */
  sondageQuestion?: string;
  /** Sondage anonyme terminé sans assez de répondants : aucun résultat à afficher. */
  sondageSansResultats?: boolean;
  /** Tranche 12 : titre de l'événement ou question du sondage auquel une personne invitée vient de répondre. */
  inviteElementTitre?: string;
}

const SANCTION_NIVEAU_LABELS: Record<SanctionNiveau, string> = {
  AVERTISSEMENT: "un avertissement",
  RESTRICTION: "une restriction",
  SUSPENSION: "une suspension",
  EXCLUSION: "une exclusion",
};

/**
 * R-1620 : gabarit "qui, quoi, où" en une phrase courte (affichée sur deux
 * lignes maximum côté centre de notifications, voir web/.../notifications).
 * `count` (R-1610/1611) pluralise le texte lors d'un regroupement — c'est la
 * même fonction, pure, qui rédige le titre initial (count = 1) et le titre
 * regroupé (count > 1), pour ne jamais dupliquer le gabarit.
 *
 * R-1623 : aucun gabarit ci-dessous ne mentionne le contenu d'un vote ni la
 * position d'un votant (VOTE_FINAL_OUVERT/RESULTATS_DISPONIBLES ne portent
 * que l'ouverture/la disponibilité, jamais un décompte ou une valeur).
 */
export function renderTitre(
  type: NotificationType,
  actorLabel: string | null,
  context: NotificationTemplateContext,
  count = 1,
): string {
  switch (type) {
    case "REPONSE_CONTRIBUTION": {
      const qui = actorLabel ?? "Un membre";
      if (count > 1) return `${count} nouvelles réponses à votre contribution sur « ${context.sujetTitle ?? "ce sujet"} ».`;
      return `${qui} a répondu à votre contribution sur « ${context.sujetTitle ?? "ce sujet"} ».`;
    }
    case "VOTE_FINAL_OUVERT":
      return `Le vote final est ouvert sur « ${context.sujetTitle ?? "ce sujet"} ».`;
    case "RESULTATS_DISPONIBLES":
      return `Les résultats sont disponibles pour « ${context.sujetTitle ?? "ce sujet"} ».`;
    case "COMPTE_RENDU_A_RELIRE":
      return `Le compte rendu de « ${context.sujetTitle ?? "ce sujet"} » est prêt à être relu.`;
    case "DESIGNATION_RESPONSABLE":
      return `Vous avez été désigné(e) responsable de « ${context.sujetTitle ?? "ce sujet"} ».`;
    case "AIDE_PROPOSEE": {
      const qui = actorLabel ?? "Un membre";
      if (count > 1) return `${count} membres proposent leur aide sur « ${context.tacheTitre ?? "cette tâche"} ».`;
      return `${qui} propose son aide sur « ${context.tacheTitre ?? "cette tâche"} ».`;
    }
    case "NOUVELLE_DEMANDE_ADHESION": {
      const qui = actorLabel ?? "Un membre";
      if (count > 1) return `${count} nouvelles demandes d'adhésion pour ${context.groupName ?? "ce groupe"}.`;
      return `${qui} demande à rejoindre ${context.groupName ?? "ce groupe"}.`;
    }
    case "ADHESION_DECISION":
      return context.adhesionDecision === "REFUSEE"
        ? `Votre demande pour rejoindre ${context.groupName ?? "ce groupe"} a été refusée.`
        : `Votre demande pour rejoindre ${context.groupName ?? "ce groupe"} a été acceptée.`;
    case "SANCTION_APPLIQUEE": {
      const niveauLabel = context.niveau ? SANCTION_NIVEAU_LABELS[context.niveau] : "une sanction";
      const motif = context.motif ? ` Motif : ${context.motif}` : "";
      return `Vous avez reçu ${niveauLabel} dans ${context.groupName ?? "ce groupe"}.${motif}`;
    }
    case "CONTENU_MASQUE": {
      const motif = context.motif ? ` Motif : ${context.motif}` : "";
      return `Une de vos contributions a été masquée par un modérateur.${motif}`;
    }
    case "ANNONCE_PUBLIEE": {
      // R-1023 : le niveau est annoncé en premier, par le mot et non par la couleur.
      const titre = context.annonceTitre ?? "nouvelle annonce";
      if (context.annonceNiveau === "URGENT") return `Annonce urgente : ${titre}`;
      if (context.annonceNiveau === "IMPORTANT") return `Annonce importante : ${titre}`;
      return `Annonce : ${titre}`;
    }
    // Tranche 10 : aucun nom de participant dans ces textes (mode « nombre seulement »), jamais.
    case "EVENEMENT_PUBLIE":
      return `Nouvel événement : ${context.evenementTitre ?? "événement"}${context.evenementQuand ? `, ${context.evenementQuand}` : ""}.`;
    case "EVENEMENT_MODIFIE": {
      const changes = context.evenementChangements?.length ? ` ${context.evenementChangements.join(" ; ")}.` : "";
      return `Événement modifié : ${context.evenementTitre ?? "événement"}.${changes}`;
    }
    case "EVENEMENT_ANNULE": {
      const motif = context.motif ? ` Motif : ${context.motif}` : "";
      return `Événement annulé : ${context.evenementTitre ?? "événement"}.${motif}`;
    }
    case "EVENEMENT_RAPPEL":
      return `Rappel : ${context.evenementTitre ?? "événement"} a lieu demain${context.evenementQuand ? ` (${context.evenementQuand})` : ""}.`;
    case "EVENEMENT_PLACE_LIBEREE":
      return `Une place s'est libérée : vous êtes inscrit(e) à « ${context.evenementTitre ?? "cet événement"} ».`;
    case "EVENEMENT_PROPOSE":
      return `Événement proposé à valider : ${context.evenementTitre ?? "événement"}.`;
    case "EVENEMENT_DECISION": {
      if (context.evenementDecision === "REPONSE_RETIREE") {
        return `Votre réponse à « ${context.evenementTitre ?? "cet événement"} » a été retirée par un organisateur.`;
      }
      if (context.evenementDecision === "ATTENTE_RETIREE") {
        return `Votre place en liste d'attente pour « ${context.evenementTitre ?? "cet événement"} » a été retirée par un organisateur.`;
      }
      if (context.evenementDecision === "REFUSEE") {
        const motif = context.motif ? ` Motif : ${context.motif}` : "";
        return `Votre proposition « ${context.evenementTitre ?? "événement"} » a été refusée.${motif}`;
      }
      return `Votre proposition « ${context.evenementTitre ?? "événement"} » a été validée : vous en êtes l'organisateur.`;
    }
    // Tranche 11 : aucun titre ne révèle une réponse ni un résultat (sondage anonyme).
    case "SONDAGE_PUBLIE":
      return `Sondage indicatif : ${context.sondageQuestion ?? "nouveau sondage"}`;
    case "SONDAGE_RAPPEL":
      return `Dernières heures pour répondre au sondage : ${context.sondageQuestion ?? "sondage en cours"}`;
    case "SONDAGE_RESULTATS":
      if (context.sondageSansResultats) return `Sondage terminé, trop peu de réponses pour afficher les résultats : ${context.sondageQuestion ?? "sondage terminé"}`;
      return `Les résultats du sondage sont disponibles : ${context.sondageQuestion ?? "sondage terminé"}`;
    // Tranche 12 : jamais d'adresse, de nom ni de contenu de réponse ; la mention « Invité extérieur » est dite en premier.
    case "REPONSE_INVITE_EXTERIEUR":
      return `Invité extérieur : nouvelle réponse à « ${context.inviteElementTitre ?? "votre invitation"} ».`;
    // Tranche 15 : jamais le nom de la personne (son compte est supprimé).
    case "RESPONSABILITE_LIBEREE":
      return `Une responsabilité est de nouveau libre : « ${context.tacheTitre ?? context.sujetTitle ?? "une tâche"} » (la personne concernée a supprimé son compte).`;
    default:
      return "Nouvelle notification.";
  }
}

/**
 * R-1600/1601 : regroupement par jour pour l'affichage du centre de
 * notifications. Pure (aucun accès au fuseau horaire système) : la clé de
 * jour est la date calendaire UTC de `createdAt`, cohérente avec le reste du
 * projet qui manipule des dates en UTC. L'ordre d'entrée est préservé à
 * l'intérieur de chaque jour (l'appelant trie déjà par `createdAt` décroissant).
 */
export function groupByDay<T extends { createdAt: Date }>(items: T[]): Array<{ day: string; items: T[] }> {
  const groups: Array<{ day: string; items: T[] }> = [];
  const groupByDayKey = new Map<string, { day: string; items: T[] }>();
  for (const item of items) {
    const day = item.createdAt.toISOString().slice(0, 10);
    const existingGroup = groupByDayKey.get(day);
    if (existingGroup) {
      existingGroup.items.push(item);
    } else {
      const created = { day, items: [item] };
      groupByDayKey.set(day, created);
      groups.push(created);
    }
  }
  return groups;
}
