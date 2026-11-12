import { describe, expect, it } from "vitest";
import {
  canInviteToEvent,
  canInviteToPoll,
  canManagePublicLinks,
  cleanDisplayName,
  ERASE_DELAY_MS,
  eraseDueAt,
  eventInvitationEnd,
  invitationStatus,
  isEraseDue,
  isLinkUsable,
  linkStatus,
  mailState,
  MAIL_MAX_ATTEMPTS,
  validateLinkExpiry,
} from "../src/domain/externalAccessLifecycle";
import type { Membership } from "../src/domain/types";

const NOW = new Date("2026-11-01T10:00:00Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);

function member(role: Membership["role"], status: Membership["status"] = "ACTIF", userId = "u1"): Membership {
  return { id: "m", userId, groupId: "g", role, status } as Membership;
}

describe("statut d'un lien public", () => {
  it("est actif, expire exactement a l'echeance (expiresAt == now : expire) ou desactive", () => {
    expect(linkStatus({ expiresAt: null, disabledAt: null }, NOW)).toBe("ACTIF");
    expect(linkStatus({ expiresAt: at(1), disabledAt: null }, NOW)).toBe("ACTIF");
    expect(linkStatus({ expiresAt: NOW, disabledAt: null }, NOW)).toBe("EXPIRE");
    expect(linkStatus({ expiresAt: at(-1), disabledAt: null }, NOW)).toBe("EXPIRE");
    expect(linkStatus({ expiresAt: null, disabledAt: at(-5) }, NOW)).toBe("DESACTIVE");
    // La desactivation prime sur l'expiration.
    expect(linkStatus({ expiresAt: at(-1), disabledAt: at(-5) }, NOW)).toBe("DESACTIVE");
    expect(isLinkUsable({ expiresAt: NOW, disabledAt: null }, NOW)).toBe(false);
  });

  it("valide l'expiration : futur strict, un an au plus", () => {
    expect(validateLinkExpiry(undefined, NOW)).toEqual({ ok: true, value: null });
    expect(validateLinkExpiry(null, NOW)).toEqual({ ok: true, value: null });
    expect(validateLinkExpiry(at(1000), NOW).ok).toBe(true);
    expect(validateLinkExpiry(NOW, NOW).ok).toBe(false);
    expect(validateLinkExpiry(at(-1000), NOW).ok).toBe(false);
    expect(validateLinkExpiry(new Date("invalide"), NOW).ok).toBe(false);
    expect(validateLinkExpiry(at(400 * 86_400_000), NOW).ok).toBe(false);
  });
});

describe("statut d'une invitation et calcul de J+30", () => {
  const base = { deletedAt: null, supersededAt: null, revokedAt: null };
  it("derive le statut dans l'ordre effacee > remplacee > revoquee > expiree > active", () => {
    expect(invitationStatus(base, at(1), NOW)).toBe("ACTIVE");
    expect(invitationStatus(base, NOW, NOW)).toBe("EXPIREE");
    expect(invitationStatus({ ...base, revokedAt: NOW }, at(1000), NOW)).toBe("REVOQUEE");
    expect(invitationStatus({ ...base, revokedAt: NOW, supersededAt: NOW }, at(1000), NOW)).toBe("REMPLACEE");
    expect(invitationStatus({ ...base, supersededAt: NOW, deletedAt: NOW }, at(1000), NOW)).toBe("EFFACEE");
  });

  it("efface exactement 30 jours apres la fin de l'element (borne incluse)", () => {
    const end = new Date("2026-10-01T12:00:00Z");
    expect(eraseDueAt(end).toISOString()).toBe("2026-10-31T12:00:00.000Z");
    expect(ERASE_DELAY_MS).toBe(30 * 86_400_000);
    expect(isEraseDue(end, new Date("2026-10-31T11:59:59.999Z"))).toBe(false);
    expect(isEraseDue(end, new Date("2026-10-31T12:00:00Z"))).toBe(true);
    expect(isEraseDue(end, new Date("2026-12-01T00:00:00Z"))).toBe(true);
  });

  it("la fin d'un evenement est sa fin prevue, ou son annulation si elle vient avant", () => {
    const startsAt = new Date("2026-12-01T18:00:00Z");
    expect(eventInvitationEnd({ startsAt, endsAt: null, annuleAt: null }).toISOString()).toBe("2026-12-01T20:00:00.000Z");
    expect(eventInvitationEnd({ startsAt, endsAt: new Date("2026-12-01T22:00:00Z"), annuleAt: null }).toISOString()).toBe("2026-12-01T22:00:00.000Z");
    expect(eventInvitationEnd({ startsAt, endsAt: null, annuleAt: new Date("2026-11-20T08:00:00Z") }).toISOString()).toBe("2026-11-20T08:00:00.000Z");
  });

  it("l'envoi echoue sans annuler l'invitation : etat « a renvoyer » apres les tentatives", () => {
    expect(mailState({ mailSentAt: null, mailAttempts: 0 })).toBe("EN_ATTENTE");
    expect(mailState({ mailSentAt: null, mailAttempts: MAIL_MAX_ATTEMPTS })).toBe("A_RENVOYER");
    expect(mailState({ mailSentAt: NOW, mailAttempts: MAIL_MAX_ATTEMPTS })).toBe("ENVOYE");
  });
});

describe("droits", () => {
  it("liens publics : administrateur ou moderateur actifs seulement", () => {
    expect(canManagePublicLinks(member("ADMINISTRATEUR"))).toBe(true);
    expect(canManagePublicLinks(member("MODERATEUR"))).toBe(true);
    expect(canManagePublicLinks(member("MEMBRE"))).toBe(false);
    expect(canManagePublicLinks(member("ADMINISTRATEUR", "EN_ATTENTE"))).toBe(false);
    expect(canManagePublicLinks(member("ADMINISTRATEUR", "SUSPENDU"))).toBe(false);
    expect(canManagePublicLinks(null)).toBe(false);
  });

  it("evenement : l'organisateur peut inviter, un membre simple jamais ; sondage : administrateur ou moderateur", () => {
    expect(canInviteToEvent(member("MEMBRE", "ACTIF", "orga"), { organizerUserId: "orga" })).toBe(true);
    expect(canInviteToEvent(member("MEMBRE", "ACTIF", "autre"), { organizerUserId: "orga" })).toBe(false);
    expect(canInviteToEvent(member("MODERATEUR", "ACTIF", "autre"), { organizerUserId: "orga" })).toBe(true);
    expect(canInviteToEvent(member("MEMBRE", "SUSPENDU", "orga"), { organizerUserId: "orga" })).toBe(false);
    expect(canInviteToPoll(member("MEMBRE"))).toBe(false);
    expect(canInviteToPoll(member("MODERATEUR"))).toBe(true);
    expect(canInviteToPoll(member("ADMINISTRATEUR", "SUSPENDU"))).toBe(false);
  });
});

describe("nom facultatif de l'invite", () => {
  it("accepte vide, trim, refuse controles, bidi, sauts de ligne et plus de 80 caracteres", () => {
    expect(cleanDisplayName(undefined)).toEqual({ ok: true, value: null });
    expect(cleanDisplayName("   ")).toEqual({ ok: true, value: null });
    expect(cleanDisplayName("  Marie Curie ")).toEqual({ ok: true, value: "Marie Curie" });
    for (const bad of ["a\nb", "a\u0000b", "a‮b", "a\tb", "x".repeat(81), "\ud800"]) {
      expect(cleanDisplayName(bad).ok, JSON.stringify(bad)).toBe(false);
    }
    expect(cleanDisplayName("x".repeat(80)).ok).toBe(true);
  });
});

import { containsLinkOrAddress, isOldEnough, MIN_ACCOUNT_AGE_MS, neutralizeOutgoingText } from "../src/domain/externalAccessLifecycle";

describe("SEC-E : l'e-mail d'invitation n'est pas un relais de spam ni d'hameconnage", () => {
  it("un nom d'invite avec une URL, un « @ » ou un schema est refuse", () => {
    for (const bad of ["http://evil.test", "https://evil.test/x", "Cliquez www.evil.test", "WWW.EVIL.TEST", "paul@evil.test", "ftp://x", "javascript:alert(1)", "data:text/html,x", "mailto:a", "evil.test/login", "ｈｔｔｐｓ://evil.test"]) {
      expect(cleanDisplayName(bad), bad).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(cleanDisplayName("Marie-Claire O'Neil")).toEqual({ ok: true, value: "Marie-Claire O'Neil" });
    expect(cleanDisplayName("Dr. Martin : invité")).toMatchObject({ ok: true });
  });

  it("detecte les motifs dangereux dans un texte libre", () => {
    expect(containsLinkOrAddress("Venez sur https://evil.test")).toBe(true);
    expect(containsLinkOrAddress("ecrivez a x@evil.test")).toBe(true);
    expect(containsLinkOrAddress("evil.test/promo")).toBe(true);
    expect(containsLinkOrAddress("Repas des anciens")).toBe(false);
    expect(containsLinkOrAddress("Fete de la Saint-Jean, 18 h 30")).toBe(false);
  });

  it("le texte sortant est neutralise : plus d'URL, d'adresse ni de schema", () => {
    const out = neutralizeOutgoingText("Fete https://evil.test/login ou www.evil.test, contact x@evil.test, ftp://z, evil.test/a");
    expect(out).not.toMatch(/https?:|www\.|@|ftp:|evil\.test/i);
    expect(out).toContain("Fete");
    expect(neutralizeOutgoingText("Repas des anciens")).toBe("Repas des anciens");
  });

  it("anciennete minimale : 24 h pour le compte et pour le groupe, borne incluse", () => {
    const now = new Date("2026-11-02T12:00:00Z");
    expect(isOldEnough(new Date(now.getTime() - MIN_ACCOUNT_AGE_MS), now)).toBe(true);
    expect(isOldEnough(new Date(now.getTime() - MIN_ACCOUNT_AGE_MS + 1), now)).toBe(false);
    expect(isOldEnough(new Date(now.getTime() + 1000), now)).toBe(false);
  });
});
