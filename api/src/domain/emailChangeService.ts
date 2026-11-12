import { randomBytes } from "node:crypto";
import { generateSixDigitCode, hashSecret, secretMatches } from "../lib/crypto";
import { emailChangeCodeMail, emailChangedNoticeMail, EMAIL_CHANGE_CODE_MINUTES, type AccountMail } from "./accountMails";
import type { EmailChangeRepository } from "./accountRepositories";
import type { DirectMailPort } from "./dataExportService";
import type { AuthRepository } from "./repositories";
import type { SessionService } from "./sessionService";
import { fail, ok, type Result } from "./types";

/**
 * Changement d'adresse e-mail (doc/parametres-utilisateur.md §3). Parcours : saisie de la NOUVELLE adresse -> code a 6 chiffres envoye a cette
 * adresse (valable 15 minutes, 5 essais, hache) -> confirmation -> bascule atomique -> information envoyee a l'ANCIENNE adresse.
 *
 * Securite apres la bascule : les AUTRES appareils sont deconnectes (celui qui confirme reste connecte). Une session volee ne survit donc pas a
 * un changement d'adresse, et l'ancienne adresse est prevenue.
 *
 * Pas d'enumeration de comptes : demander une adresse deja utilisee (ou la sienne) donne EXACTEMENT la meme reponse et la meme charge (une demande
 * est enregistree dans les deux cas) qu'une demande normale, mais aucun e-mail ne part et le code n'est connu de personne.
 *
 * Les e-mails sont envoyes en DIRECT et sans attendre (jamais empiles dans pg-boss avec l'adresse et le code) : une panne d'envoi n'a aucun effet
 * sur la reponse, et une suppression de compte n'a aucune tache a purger pour ces messages.
 */
export type RequestEmailChangeError = "INVALID_EMAIL" | "RATE_LIMITED" | "NOT_FOUND";
export type ConfirmEmailChangeError = "INVALID_CODE";

export const EMAIL_CHANGE_TTL_MS = EMAIL_CHANGE_CODE_MINUTES * 60_000;
export const EMAIL_CHANGE_MAX_ATTEMPTS = 5;
export const EMAIL_CHANGE_GAP_MS = 60_000;
export const EMAIL_CHANGE_MAX_PER_USER_PER_HOUR = 5;

const SIMPLE_EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/** Envoi sans attente : une erreur (qui cite souvent l'adresse) est remplacee par un message neutre. */
export function sendDetached(mail: DirectMailPort, to: string, message: AccountMail): void {
  mail.send({ to, ...message }).catch(() => {
    // eslint-disable-next-line no-console
    console.error("[compte] envoi d'un e-mail du compte impossible");
  });
}

export interface EmailChangeService {
  request(input: { userId: string; newEmail: string; now: Date }): Promise<Result<{ expiresAt: Date }, RequestEmailChangeError>>;
  confirm(input: { userId: string; sessionId?: string | null; code: string; now: Date }): Promise<Result<{ email: string }, ConfirmEmailChangeError>>;
  purgeExpired(now: Date): Promise<number>;
}

export function createEmailChangeService(deps: {
  repo: EmailChangeRepository;
  authRepo: Pick<AuthRepository, "findUserById" | "findUserByEmail">;
  mail: DirectMailPort;
  serverKey: string;
  sessions?: Pick<SessionService, "revokeOthers">;
}): EmailChangeService {
  const { repo, authRepo, mail, serverKey, sessions } = deps;
  // Empreinte avec prefixe de domaine et identifiant de la personne : un code n'est valable que pour SA demande.
  const hashCode = (userId: string, code: string) => hashSecret(`email-change:${userId}:${code}`, serverKey);

  return {
    async request({ userId, newEmail, now }) {
      const normalized = newEmail.trim().toLowerCase();
      if (normalized.length > 254 || !SIMPLE_EMAIL.test(normalized)) return fail("INVALID_EMAIL", "Saisissez une adresse e-mail valide.");
      const user = await authRepo.findUserById(userId);
      if (!user || user.deletedAt !== null) return fail("NOT_FOUND", "Compte introuvable.");

      const existing = normalized === user.email ? user : await authRepo.findUserByEmail(normalized);
      // Adresse deja utilisee (ou la sienne) : code impossible a deviner, aucun envoi, meme reponse, meme travail.
      const decoy = existing !== null;
      const code = decoy ? "" : generateSixDigitCode();
      const codeHash = decoy ? hashSecret(`email-change-decoy:${randomBytes(24).toString("hex")}`, serverKey) : hashCode(userId, code);
      const expiresAt = new Date(now.getTime() + EMAIL_CHANGE_TTL_MS);
      const created = await repo.create({ userId, newEmail: normalized, codeHash, expiresAt, now, gapMs: EMAIL_CHANGE_GAP_MS, maxPerUserPerHour: EMAIL_CHANGE_MAX_PER_USER_PER_HOUR });
      if (!created.created) return fail("RATE_LIMITED", "Trop de demandes de changement d'adresse : patientez une minute entre deux demandes (5 par heure au plus), puis réessayez.");
      if (!decoy) sendDetached(mail, normalized, emailChangeCodeMail(code));
      return ok({ expiresAt });
    },

    async confirm({ userId, sessionId, code, now }) {
      const invalid = () => fail("INVALID_CODE", "Ce code n'est pas valable ou n'est plus valable. Vérifiez-le ou demandez un nouveau code.");
      const trimmed = code.trim();
      // Essai RESERVE (atomique) avant toute comparaison : des essais simultanes ne depassent jamais le budget.
      const request = await repo.reserveAttempt({ userId, now, maxAttempts: EMAIL_CHANGE_MAX_ATTEMPTS });
      // Aucune demande en cours, code expire ou essais epuises : meme reponse qu'un mauvais code (rien a deviner sur l'etat du compte).
      if (!request) return invalid();
      if (!/^[0-9]{6}$/.test(trimmed) || !secretMatches(`email-change:${userId}:${trimmed}`, request.codeHash, serverKey)) return invalid();
      const applied = await repo.apply({ requestId: request.id, userId, now });
      if (!applied.ok) return invalid();
      // Les autres appareils sont deconnectes (une session volee ne survit pas au changement d'adresse).
      if (sessions) {
        try {
          await sessions.revokeOthers({ userId, exceptSessionId: sessionId ?? null, now });
        } catch {
          // eslint-disable-next-line no-console
          console.error("[compte] fermeture des autres sessions impossible apres un changement d'adresse");
        }
      }
      // Information a l'ANCIENNE adresse : un changement frauduleux se voit.
      sendDetached(mail, applied.oldEmail, emailChangedNoticeMail(applied.newEmail));
      return ok({ email: applied.newEmail });
    },

    async purgeExpired(now) {
      let total = 0;
      for (;;) {
        const n = await repo.purgeExpired(new Date(now.getTime() - 24 * 3_600_000), 500);
        total += n;
        if (n < 500) return total;
      }
    },
  };
}
