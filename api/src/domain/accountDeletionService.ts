import { deletionCancelledMail, deletionDoneMail, deletionRequestedMail } from "./accountMails";
import type { MemberInactivityPort } from "./memberInactivityPort";
import type { NotificationService } from "./notificationService";
import type { AuthRepository } from "./repositories";
import type { SessionService } from "./sessionService";
import { fail, ok, type Result } from "./types";
import type { DirectMailPort } from "./dataExportService";

/**
 * Suppression du compte (doc/parametres-utilisateur.md §7.2 et §7.3, R-1335, R-1336).
 *
 *  1. Demande : confirmation forte (retaper son adresse ou le mot SUPPRIMER), refus tant qu'on est le DERNIER administrateur d'un groupe qui
 *     a d'autres membres actifs. Le compte est « suppression demandee » : les AUTRES sessions sont fermees, la session courante (et toute
 *     reconnexion) ne permet plus que de consulter son etat et d'ANNULER. E-mail de confirmation.
 *  2. 30 jours (horloge injectee) : une reconnexion propose d'annuler. Annuler est atomique et serialise avec l'execution.
 *  3. Echeance : tache idempotente (balayage toutes les 5 minutes, reprise apres un arret) :
 *       a. notifie les organisateurs des responsabilites de taches retirees (cle de deduplication : un rejeu ne duplique rien) ;
 *       b. libere les places aux evenements a venir (promotion de la liste d'attente) ;
 *       c. envoie l'e-mail definitif (envoi direct : l'adresse n'est jamais empilee dans pg-boss) ;
 *       d. ANONYMISE EN PLACE (une transaction) : la ligne « users » n'est jamais supprimee (les cles etrangeres RESTRICT restent valables).
 *     Voir prismaAccountDeletionRepo.ts pour l'inventaire des donnees effacees.
 */
export const DELETION_DELAY_DAYS = 30;
export const DELETION_DELAY_MS = DELETION_DELAY_DAYS * 86_400_000;
export const CONFIRMATION_WORD = "SUPPRIMER";
/** Libelle affiche pour un compte supprime (R-04). */
export const FORMER_MEMBER_NAME = "Ancien membre";

export interface RetiredResponsibility {
  /** Cle stable (tache ou sujet) pour la deduplication de la notification. */
  key: string;
  groupId: string;
  sujetId: string;
  tacheTitre: string | null;
  sujetTitle: string;
  /** Organisateurs a prevenir (createur de la tache, autres responsables, personne qui avait propose la responsabilite), personne supprimee exclue. */
  recipients: string[];
}

export interface AccountDeletionRepository {
  /** Atomique : pose `deletionRequestedAt` si elle est absente et si le compte n'est pas supprime. */
  requestIfNone(userId: string, now: Date): Promise<{ result: "REQUESTED"; requestedAt: Date } | { result: "ALREADY"; requestedAt: Date } | { result: "GONE" }>;
  /** Atomique et serialise avec l'anonymisation : annule tant que le compte n'est pas anonymise. */
  cancel(userId: string): Promise<boolean>;
  /** Groupes (identifiant et nom) dont la personne est l'unique administrateur actif alors qu'il reste d'autres membres actifs. */
  lastAdminGroups(userId: string, now: Date): Promise<BlockingGroup[]>;
  /** Comptes dont la suppression a ete demandee au plus tard a `cutoff` et qui ne sont pas encore anonymises. */
  listDue(cutoff: Date, limit: number): Promise<string[]>;
  listResponsibilities(userId: string): Promise<RetiredResponsibility[]>;
  memberGroupIds(userId: string): Promise<string[]>;
  /** Anonymisation en place dans UNE transaction ; `false` si le compte n'est plus du (annule, deja anonymise). */
  anonymize(input: { userId: string; cutoff: Date; now: Date }): Promise<boolean>;
}

export type RequestDeletionError = "NOT_FOUND" | "CONFIRMATION_MISMATCH" | "LAST_ADMIN";

/** Tranche 17 : groupe qui empêche la suppression (la personne en est l'unique administrateur) ; permet de proposer le transfert pour chacun. */
export interface BlockingGroup {
  id: string;
  name: string;
}
/** Refus `LAST_ADMIN` enrichi (additif) des groupes bloquants. */
export type LastAdminFailure = { ok: false; error: "LAST_ADMIN"; message: string; groups: BlockingGroup[] };

export interface DeletionStatus {
  requestedAt: Date;
  scheduledFor: Date;
}

export interface AccountDeletionService {
  request(input: { userId: string; sessionId: string | null; confirmation: string; now: Date }): Promise<Result<DeletionStatus & { alreadyRequested: boolean }, Exclude<RequestDeletionError, "LAST_ADMIN">> | LastAdminFailure>;
  status(input: { userId: string }): Promise<DeletionStatus | null>;
  cancel(input: { userId: string; now: Date }): Promise<Result<Record<string, never>, "NOT_FOUND">>;
  /** Execute la suppression d'UN compte si elle est due (idempotent). Retourne vrai si le compte a ete anonymise par cet appel. */
  execute(input: { userId: string; now: Date }): Promise<boolean>;
  /** Balayage : execute les suppressions dues. */
  sweep(now: Date): Promise<number>;
}

export function createAccountDeletionService(deps: {
  repo: AccountDeletionRepository;
  authRepo: Pick<AuthRepository, "findUserById">;
  sessionService: Pick<SessionService, "revokeOthers">;
  mail: DirectMailPort;
  notificationService?: Pick<NotificationService, "emit">;
  memberInactivity?: MemberInactivityPort;
  /** Appele quand l'etat « suppression demandee » change ou que le compte est anonymise (invalide la memoire et ferme les flux temps reel). */
  onStateChanged?: (userId: string) => void;
}): AccountDeletionService {
  const { repo, authRepo, sessionService, mail, notificationService, memberInactivity, onStateChanged } = deps;

  async function safeSend(to: string, message: ReturnType<typeof deletionRequestedMail>): Promise<void> {
    try {
      await mail.send({ to, ...message });
    } catch {
      // Une erreur d'envoi contient souvent l'adresse : neutre, jamais le message d'origine. La suppression ne depend pas de l'e-mail.
      // eslint-disable-next-line no-console
      console.error("[compte] e-mail de suppression non envoye");
    }
  }

  return {
    async request({ userId, sessionId, confirmation, now }) {
      const user = await authRepo.findUserById(userId);
      if (!user || user.deletedAt !== null) return fail("NOT_FOUND", "Compte introuvable.");
      const typed = confirmation.trim().toLowerCase();
      if (typed !== user.email.toLowerCase() && typed !== CONFIRMATION_WORD.toLowerCase()) {
        return fail("CONFIRMATION_MISMATCH", `Pour confirmer, retapez votre adresse e-mail ou le mot ${CONFIRMATION_WORD}.`);
      }
      const blocking = await repo.lastAdminGroups(userId, now);
      if (blocking.length > 0) {
        const list = blocking.map((g) => `« ${g.name} »`).join(", ");
        return {
          ok: false,
          error: "LAST_ADMIN",
          message: `Vous êtes le seul administrateur de ${list}. Désignez d'abord un autre administrateur pour ${blocking.length > 1 ? "chacun de ces groupes" : "ce groupe"} avant de supprimer votre compte.`,
          groups: blocking,
        };
      }
      const requested = await repo.requestIfNone(userId, now);
      if (requested.result === "GONE") return fail("NOT_FOUND", "Compte introuvable.");
      const status: DeletionStatus = { requestedAt: requested.requestedAt, scheduledFor: new Date(requested.requestedAt.getTime() + DELETION_DELAY_MS) };
      if (requested.result === "ALREADY") return ok({ ...status, alreadyRequested: true });
      // « Desactive immediatement » : les autres appareils sont deconnectes, celui-ci ne peut plus qu'annuler.
      await sessionService.revokeOthers({ userId, exceptSessionId: sessionId, now });
      onStateChanged?.(userId);
      await safeSend(user.email, deletionRequestedMail(status.scheduledFor));
      return ok({ ...status, alreadyRequested: false });
    },

    async status({ userId }) {
      const user = await authRepo.findUserById(userId);
      if (!user || user.deletedAt !== null || user.deletionRequestedAt === null) return null;
      return { requestedAt: user.deletionRequestedAt, scheduledFor: new Date(user.deletionRequestedAt.getTime() + DELETION_DELAY_MS) };
    },

    async cancel({ userId }) {
      const user = await authRepo.findUserById(userId);
      if (!user || user.deletedAt !== null || user.deletionRequestedAt === null) return fail("NOT_FOUND", "Aucune suppression en cours.");
      if (!(await repo.cancel(userId))) return fail("NOT_FOUND", "Aucune suppression en cours.");
      onStateChanged?.(userId);
      await safeSend(user.email, deletionCancelledMail());
      return ok({});
    },

    execute,

    async sweep(now) {
      const due = await repo.listDue(new Date(now.getTime() - DELETION_DELAY_MS), 20);
      // Chaque compte est traite isolement ; si l'un echoue, les autres sont tout de meme traites, PUIS une erreur neutre est relancee : la tache
      // planifiee n'est pas « terminee avec succes » (pg-boss la reessaie et l'echec reste visible). Jamais le contenu de l'erreur (adresse, nom).
      let done = 0;
      let failures = 0;
      for (const id of due) {
        try {
          if (await execute({ userId: id, now })) done += 1;
        } catch (err: unknown) {
          failures += 1;
          // eslint-disable-next-line no-console
          console.error(`[suppression-compte] balayage : ${id} impossible (${err instanceof Error ? err.name : "erreur"}), reprise au prochain passage`);
        }
      }
      if (failures > 0) throw new Error(`SUPPRESSION_COMPTE_ECHEC:${failures}`);
      return done;
    },
  };

  async function execute({ userId, now }: { userId: string; now: Date }): Promise<boolean> {
    const cutoff = new Date(now.getTime() - DELETION_DELAY_MS);
    const user = await authRepo.findUserById(userId);
    // Bornes : due a l'instant exact des 30 jours (>=), jamais avant.
    if (!user || user.deletedAt !== null || user.deletionRequestedAt === null || user.deletionRequestedAt.getTime() > cutoff.getTime()) return false;

    // Lectures PREALABLES (l'anonymisation efface ces lignes) : adresse, responsabilites a signaler, groupes dont liberer les places.
    const address = user.email;
    const responsibilities = notificationService ? await repo.listResponsibilities(userId) : [];
    const groupIds = memberInactivity ? await repo.memberGroupIds(userId) : [];

    // Anonymisation en place (une transaction, due relue SOUS verrou : une annulation arrivee entre-temps l'emporte et RIEN n'est envoye).
    const done = await repo.anonymize({ userId, cutoff, now });
    if (!done) return false;
    onStateChanged?.(userId);

    // Suites APRES le succes, chacune isolee : une panne n'annule pas l'effacement et ne se rejoue pas (le compte n'est plus du). Les places
    // sont de toute facon reprises par le filet periodique des evenements (membre devenu inactif) ; les notifications ont une cle de deduplication.
    for (const r of responsibilities) {
      if (r.recipients.length === 0) continue;
      try {
        await notificationService?.emit({
          type: "RESPONSABILITE_LIBEREE",
          actorUserId: userId,
          actorAnonyme: true,
          recipientUserIds: r.recipients,
          groupId: r.groupId,
          sujetId: r.sujetId,
          lienUrl: `/sujets/${r.sujetId}/realisation`,
          important: true,
          dedupKey: `RESPONSABILITE_LIBEREE:${r.key}:${userId}`,
          groupable: false,
          context: { tacheTitre: r.tacheTitre ?? undefined, sujetTitle: r.sujetTitle },
          now,
        });
      } catch {
        // eslint-disable-next-line no-console
        console.error("[suppression-compte] notification d'une responsabilite retiree impossible");
      }
    }
    for (const groupId of groupIds) {
      try {
        await memberInactivity?.onMemberInactive({ groupId, userId, now });
      } catch {
        // eslint-disable-next-line no-console
        console.error("[suppression-compte] liberation des places impossible (le filet periodique reprendra)");
      }
    }
    // E-mail definitif : adresse capturee AVANT l'effacement, envoi direct, une seule fois.
    await safeSend(address, deletionDoneMail());
    return true;
  }
}
