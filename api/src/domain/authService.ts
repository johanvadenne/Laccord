import {
  generateLinkToken,
  generateSixDigitCode,
  hashSecret,
  secretMatches,
} from "../lib/crypto";
import type { MailPort } from "./mailPort";
import type { AuthRepository } from "./repositories";
import {
  FAILED_ATTEMPTS_WINDOW_MS,
  MAX_CODE_ATTEMPTS,
  MAX_FAILED_ATTEMPTS_PER_EMAIL,
  canResendNow,
  computeExpiry,
  hasAttemptsRemaining,
  isExpired,
  isUnderHourlyEmailCap,
  remainingAttempts,
} from "./rateLimit";
import { fail, ok, type AuthRequestRecord, type Result } from "./types";

export type RequestCodeError = "RATE_LIMITED_HOURLY" | "RATE_LIMITED_RESEND" | "INVALID_EMAIL";

export type VerifyError =
  | "INVALID"
  | "ALREADY_USED"
  | "EXPIRED"
  | "TOO_MANY_ATTEMPTS"
  | "INVALID_CODE";

export interface SessionResult {
  userId: string;
  isNewUser: boolean;
  invitationToken: string | null;
}

export interface AuthService {
  requestCode(input: {
    email: string;
    invitationToken?: string | null;
    now?: Date;
  }): Promise<Result<Record<string, never>, RequestCodeError>>;

  verifyCode(input: {
    email: string;
    code: string;
    now?: Date;
  }): Promise<Result<SessionResult, VerifyError>>;

  verifyLinkInfo(input: {
    token: string;
    now?: Date;
  }): Promise<Result<{ email: string }, VerifyError>>;

  consumeLink(input: {
    token: string;
    now?: Date;
  }): Promise<Result<SessionResult, VerifyError>>;

  completeProfile(input: {
    userId: string;
    name: string;
  }): Promise<Result<{ name: string }, "INVALID_NAME">>;
}

const ONE_HOUR_MS = 60 * 60 * 1000;
const DUMMY_HASH = "0".repeat(64);
const GENERIC_SENT_MESSAGE =
  "Si cette adresse est valide, un e-mail contenant un code et un lien de connexion vient d'être envoyé.";

export function createAuthService(deps: {
  repo: AuthRepository;
  mail: MailPort;
  serverKey: string;
  linkBaseUrl: string;
}): AuthService {
  const { repo, mail, serverKey, linkBaseUrl } = deps;

  async function finalize(
    record: AuthRequestRecord,
    now: Date,
  ): Promise<Result<SessionResult, VerifyError>> {
    // Transition "consommée" atomique et conditionnelle : si une requête concurrente
    // (double-clic, double envoi du formulaire, rejeu du lien) a consommé cette même
    // demande entre la vérification et cet appel, on traite l'appel courant comme
    // "déjà utilisé" plutôt que de créer une seconde session ou un second utilisateur.
    const consumed = await repo.markConsumed(record.id, now);
    if (!consumed) {
      return fail("ALREADY_USED", "Ce code a déjà servi. Demandez un nouvel e-mail.");
    }

    let user = await repo.findUserByEmail(record.email);
    let isNewUser = false;
    if (!user) {
      user = await repo.createUser({ email: record.email });
      isNewUser = true;
    }
    return ok({
      userId: user.id,
      isNewUser,
      invitationToken: record.invitationToken,
    });
  }

  /** Vérifie l'état d'une demande (existence, usage unique, expiration) sans la modifier. */
  function checkUsable(record: AuthRequestRecord | null, now: Date): Result<AuthRequestRecord, VerifyError> {
    if (!record) return fail("INVALID", "Ce lien ou ce code n'est pas valide.");
    if (record.consumedAt) return fail("ALREADY_USED", "Ce code a déjà servi. Demandez un nouvel e-mail.");
    if (isExpired(record.expiresAt, now)) return fail("EXPIRED", "Ce code a expiré. Demandez un nouvel e-mail.");
    return ok(record);
  }

  return {
    async requestCode({ email, invitationToken = null, now = new Date() }) {
      const normalizedEmail = email.trim().toLowerCase();

      const since = new Date(now.getTime() - ONE_HOUR_MS);
      const countLastHour = await repo.countAuthRequestsSince(normalizedEmail, since);
      if (!isUnderHourlyEmailCap(countLastHour)) {
        return fail("RATE_LIMITED_HOURLY", "Trop de tentatives. Réessayez dans quelques minutes.");
      }

      const latest = await repo.findLatestAuthRequestByEmail(normalizedEmail);
      if (latest && !canResendNow(latest.createdAt, now)) {
        return fail("RATE_LIMITED_RESEND", "Veuillez attendre avant de demander un nouvel e-mail.");
      }

      const code = generateSixDigitCode();
      const linkToken = generateLinkToken();
      const codeHash = hashSecret(code, serverKey);
      const linkTokenHash = hashSecret(linkToken, serverKey);
      const expiresAt = computeExpiry(now);

      await repo.createAuthRequest({
        email: normalizedEmail,
        codeHash,
        linkTokenHash,
        expiresAt,
        invitationToken,
        now,
      });

      const linkUrl = `${linkBaseUrl}?token=${encodeURIComponent(linkToken)}`;
      await mail.enqueue({ to: normalizedEmail, code, linkUrl, invitedGroupName: null });

      // R-110: la réponse ne varie jamais selon l'existence préalable du compte.
      return ok({});
    },

    async verifyCode({ email, code, now = new Date() }) {
      const normalizedEmail = email.trim().toLowerCase();
      const record = await repo.findLatestAuthRequestByEmail(normalizedEmail);
      const usable = checkUsable(record, now);
      if (!usable.ok) {
        // Même travail de comparaison que pour une vraie demande : la durée ne dit pas si une demande existe pour cette adresse.
        secretMatches(code, DUMMY_HASH, serverKey);
        return usable;
      }

      // Force brute : l'essai est RÉSERVÉ (budget par code ET par adresse et par heure, atomique) AVANT d'être comparé. Des essais
      // simultanés ne peuvent donc jamais dépasser le budget, et un code épuisé n'est plus jamais comparé.
      const reservation = await repo.reserveAttempt({
        authRequestId: usable.value.id,
        email: normalizedEmail,
        since: new Date(now.getTime() - FAILED_ATTEMPTS_WINDOW_MS),
        maxPerCode: MAX_CODE_ATTEMPTS,
        maxPerEmail: MAX_FAILED_ATTEMPTS_PER_EMAIL,
      });
      if (!reservation.reserved) {
        return fail("TOO_MANY_ATTEMPTS", "Trop de tentatives. Demandez un nouveau code ou réessayez dans quelques minutes.");
      }

      if (!secretMatches(code, usable.value.codeHash, serverKey)) {
        if (!hasAttemptsRemaining(reservation.attempts)) return fail("TOO_MANY_ATTEMPTS", "Trop de tentatives. Demandez un nouveau code.");
        const left = remainingAttempts(reservation.attempts);
        return fail("INVALID_CODE", `Code incorrect, il vous reste ${left} essai${left > 1 ? "s" : ""}.`);
      }

      return finalize(usable.value, now);
    },

    async verifyLinkInfo({ token, now = new Date() }) {
      const linkTokenHash = hashSecret(token, serverKey);
      const record = await repo.findAuthRequestByLinkTokenHash(linkTokenHash);
      const usable = checkUsable(record, now);
      if (!usable.ok) return usable;
      return ok({ email: usable.value.email });
    },

    async consumeLink({ token, now = new Date() }) {
      const linkTokenHash = hashSecret(token, serverKey);
      const record = await repo.findAuthRequestByLinkTokenHash(linkTokenHash);
      const usable = checkUsable(record, now);
      if (!usable.ok) return usable;

      return finalize(usable.value, now);
    },

    async completeProfile({ userId, name }) {
      const trimmed = name.trim();
      if (trimmed.length === 0) {
        return fail("INVALID_NAME", "Le nom affiché est obligatoire.");
      }
      await repo.setUserName(userId, trimmed);
      return ok({ name: trimmed });
    },
  };
}

export { GENERIC_SENT_MESSAGE };
