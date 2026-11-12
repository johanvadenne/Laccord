import { describe, expect, it } from "vitest";
import {
  canEditAnnouncement,
  canManageAnnouncement,
  canPublishAnnouncement,
  compareForUne,
  computeDefaultEndsAt,
  defaultReadConfirmation,
  deriveStatus,
  isVisibleTo,
  sortForUne,
} from "../src/domain/announcementLifecycle";
import type { Announcement, Group, Membership, MembershipRole } from "../src/domain/types";

const NOW = new Date("2026-10-18T10:00:00.000Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

function announcement(over: Partial<Announcement> = {}): Announcement {
  return {
    id: "a1",
    groupId: "g1",
    projectId: null,
    createdByUserId: "author",
    titre: "Titre",
    texte: "Texte",
    niveau: "INFORMATION",
    epingleeAt: null,
    publishAt: minutes(-60),
    endsAt: null,
    readConfirmationRequired: false,
    retireeAt: null,
    retireeParUserId: null,
    notifiedAt: null,
    notifyClaimedAt: null,
    createdAt: minutes(-60),
    updatedAt: minutes(-60),
    ...over,
  };
}

function membership(role: MembershipRole, userId = "u"): Membership {
  return { id: "m", userId, groupId: "g1", role, status: "ACTIF", exclu: false, refuseAt: null, refusVuAt: null, displayName: null, createdAt: NOW };
}

describe("deriveStatus (horloge injectee, bornes incluses)", () => {
  it("programmee tant que publishAt est strictement dans le futur", () => {
    expect(deriveStatus(announcement({ publishAt: minutes(1) }), NOW)).toBe("PROGRAMMEE");
  });

  it("publishAt == now : deja en cours (borne)", () => {
    expect(deriveStatus(announcement({ publishAt: NOW }), NOW)).toBe("EN_COURS");
  });

  it("endsAt == now : deja archivee (borne)", () => {
    expect(deriveStatus(announcement({ endsAt: NOW }), NOW)).toBe("ARCHIVEE");
  });

  it("endsAt une milliseconde apres now : encore en cours", () => {
    expect(deriveStatus(announcement({ endsAt: new Date(NOW.getTime() + 1) }), NOW)).toBe("EN_COURS");
  });

  it("sans date de fin : en cours indefiniment", () => {
    expect(deriveStatus(announcement({ endsAt: null, publishAt: new Date("2020-01-01") }), NOW)).toBe("EN_COURS");
  });

  it("retiree l'emporte sur tout autre statut", () => {
    expect(deriveStatus(announcement({ retireeAt: minutes(-5) }), NOW)).toBe("RETIREE");
    expect(deriveStatus(announcement({ retireeAt: minutes(-5), publishAt: minutes(10) }), NOW)).toBe("RETIREE");
    expect(deriveStatus(announcement({ retireeAt: minutes(-5), endsAt: minutes(-1) }), NOW)).toBe("RETIREE");
  });
});

describe("tri de « A la une » : urgente, epinglee, importante, recente", () => {
  const info = announcement({ id: "info", niveau: "INFORMATION", publishAt: minutes(-10) });
  const infoOld = announcement({ id: "infoOld", niveau: "INFORMATION", publishAt: minutes(-100) });
  const important = announcement({ id: "important", niveau: "IMPORTANT", publishAt: minutes(-50) });
  const pinned = announcement({ id: "pinned", niveau: "INFORMATION", epingleeAt: minutes(-90), publishAt: minutes(-95) });
  const urgentOld = announcement({ id: "urgent", niveau: "URGENT", publishAt: minutes(-500) });

  it("urgente avant epinglee avant importante avant recente", () => {
    const sorted = sortForUne([info, infoOld, important, pinned, urgentOld]);
    expect(sorted.map((a) => a.id)).toEqual(["urgent", "pinned", "important", "info", "infoOld"]);
  });

  it("une urgente epinglee passe devant une urgente non epinglee, a egalite de niveau la plus recente d'abord", () => {
    const u1 = announcement({ id: "u1", niveau: "URGENT", publishAt: minutes(-30) });
    const u2 = announcement({ id: "u2", niveau: "URGENT", publishAt: minutes(-20) });
    const u3 = announcement({ id: "u3", niveau: "URGENT", publishAt: minutes(-40), epingleeAt: minutes(-39) });
    expect(sortForUne([u1, u2, u3]).map((a) => a.id)).toEqual(["u3", "u2", "u1"]);
  });

  it("entre deux epinglees, la plus importante d'abord", () => {
    const pi = announcement({ id: "pi", niveau: "IMPORTANT", epingleeAt: minutes(-5), publishAt: minutes(-200) });
    const pn = announcement({ id: "pn", niveau: "INFORMATION", epingleeAt: minutes(-5), publishAt: minutes(-1) });
    expect(sortForUne([pn, pi]).map((a) => a.id)).toEqual(["pi", "pn"]);
  });

  it("ordre total deterministe (identifiant en dernier recours) et sans mutation de l'entree", () => {
    const a = announcement({ id: "a", publishAt: minutes(-5) });
    const b = announcement({ id: "b", publishAt: minutes(-5) });
    const input = [b, a];
    expect(sortForUne(input).map((x) => x.id)).toEqual(["a", "b"]);
    expect(input.map((x) => x.id)).toEqual(["b", "a"]);
    expect(compareForUne(a, a)).toBe(0);
  });
});

describe("droits de publication (R-1020)", () => {
  const closed = { moderateursPeuventPublierUrgent: false };
  const open = { moderateursPeuventPublierUrgent: true };

  it("un administrateur publie tous les niveaux", () => {
    for (const niveau of ["INFORMATION", "IMPORTANT", "URGENT"] as const) {
      expect(canPublishAnnouncement(membership("ADMINISTRATEUR"), niveau, closed)).toBe(true);
    }
  });

  it("un moderateur publie Information et Important, Urgent seulement si le groupe l'autorise", () => {
    expect(canPublishAnnouncement(membership("MODERATEUR"), "INFORMATION", closed)).toBe(true);
    expect(canPublishAnnouncement(membership("MODERATEUR"), "IMPORTANT", closed)).toBe(true);
    expect(canPublishAnnouncement(membership("MODERATEUR"), "URGENT", closed)).toBe(false);
    expect(canPublishAnnouncement(membership("MODERATEUR"), "URGENT", open)).toBe(true);
  });

  it("un membre simple ne publie jamais, meme avec le parametre", () => {
    for (const niveau of ["INFORMATION", "IMPORTANT", "URGENT"] as const) {
      expect(canPublishAnnouncement(membership("MEMBRE"), niveau, open)).toBe(false);
    }
  });

  it("un membre non actif ne publie pas", () => {
    expect(canPublishAnnouncement({ ...membership("ADMINISTRATEUR"), status: "SUSPENDU" }, "INFORMATION", closed)).toBe(false);
    expect(canPublishAnnouncement(null, "INFORMATION", closed)).toBe(false);
  });
});

describe("modifier / retirer / epingler", () => {
  const own = announcement({ createdByUserId: "me" });
  const other = announcement({ createdByUserId: "someone" });

  it("modifier : l'auteur (administrateur ou moderateur) et tout administrateur", () => {
    expect(canEditAnnouncement(membership("MODERATEUR", "me"), own)).toBe(true);
    expect(canEditAnnouncement(membership("ADMINISTRATEUR", "me"), own)).toBe(true);
    expect(canEditAnnouncement(membership("ADMINISTRATEUR", "boss"), other)).toBe(true);
    expect(canEditAnnouncement(membership("MODERATEUR", "me"), other)).toBe(false);
  });

  it("un auteur devenu simple membre ne peut plus modifier", () => {
    expect(canEditAnnouncement(membership("MEMBRE", "me"), own)).toBe(false);
  });

  it("retirer / epingler : administrateur ou moderateur (y compris les annonces des autres), jamais un membre simple", () => {
    expect(canManageAnnouncement(membership("ADMINISTRATEUR", "boss"))).toBe(true);
    expect(canManageAnnouncement(membership("MODERATEUR", "me"))).toBe(true);
    expect(canManageAnnouncement(membership("MEMBRE", "me"))).toBe(false);
    expect(canManageAnnouncement(null)).toBe(false);
  });
});

describe("visibilite (R-1035)", () => {
  const viewerMember = { userId: "member", isAdministrator: false };
  const viewerAdmin = { userId: "boss", isAdministrator: true };
  const viewerAuthor = { userId: "author", isAdministrator: false };

  it("en cours et archivee : visibles de tous les membres actifs", () => {
    expect(isVisibleTo(announcement(), viewerMember, NOW)).toBe(true);
    expect(isVisibleTo(announcement({ endsAt: minutes(-1) }), viewerMember, NOW)).toBe(true);
  });

  it("programmee : seulement l'auteur et les administrateurs", () => {
    const scheduled = announcement({ publishAt: minutes(5) });
    expect(isVisibleTo(scheduled, viewerMember, NOW)).toBe(false);
    expect(isVisibleTo(scheduled, viewerAdmin, NOW)).toBe(true);
    expect(isVisibleTo(scheduled, viewerAuthor, NOW)).toBe(true);
  });

  it("retiree : seulement l'auteur et les administrateurs", () => {
    const retired = announcement({ retireeAt: minutes(-1) });
    expect(isVisibleTo(retired, viewerMember, NOW)).toBe(false);
    expect(isVisibleTo(retired, viewerAdmin, NOW)).toBe(true);
    expect(isVisibleTo(retired, viewerAuthor, NOW)).toBe(true);
  });
});

describe("valeurs par defaut (R-1030, R-1043)", () => {
  const group: Pick<Group, "annonceLectureInformation" | "annonceLectureImportant" | "annonceLectureUrgent"> = {
    annonceLectureInformation: false,
    annonceLectureImportant: true,
    annonceLectureUrgent: true,
  };

  it("confirmation de lecture : Info non, Important oui, Urgent oui", () => {
    expect(defaultReadConfirmation("INFORMATION", group)).toBe(false);
    expect(defaultReadConfirmation("IMPORTANT", group)).toBe(true);
    expect(defaultReadConfirmation("URGENT", group)).toBe(true);
  });

  it("le parametrage du groupe prime", () => {
    expect(defaultReadConfirmation("INFORMATION", { ...group, annonceLectureInformation: true })).toBe(true);
    expect(defaultReadConfirmation("URGENT", { ...group, annonceLectureUrgent: false })).toBe(false);
  });

  it("fin proposee a 14 jours apres la publication", () => {
    const publishAt = new Date("2026-10-18T10:00:00.000Z");
    expect(computeDefaultEndsAt(publishAt, 14).toISOString()).toBe("2026-11-01T10:00:00.000Z");
    expect(computeDefaultEndsAt(publishAt, 1).toISOString()).toBe("2026-10-19T10:00:00.000Z");
  });
});
