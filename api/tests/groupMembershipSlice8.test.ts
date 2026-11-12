import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { createNotificationService } from "../src/domain/notificationService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Tranche 8 : quitter un groupe (R-300, R-301), annuler sa demande d'adhésion,
 * refus d'une demande avec message unique (états particuliers de l'accueil),
 * retour d'un ancien membre par invitation.
 */
const now = new Date("2026-10-15T10:00:00Z");

async function setup() {
  const repo = new MemoryGroupRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const notificationService = createNotificationService({
    groupRepo: repo,
    notificationRepo,
    authRepo: new MemoryAuthRepo(),
    mail: new MemoryNotificationMail(),
    realtime: new MemoryRealtime(),
    webBaseUrl: "http://localhost:3000",
  });
  const service = createGroupService({ repo, notificationService });
  const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
  if (!created.ok) throw new Error("setup");
  const groupId = created.value.group.id;
  const member = await repo.createMembership({ userId: "member1", groupId, role: "MEMBRE", status: "ACTIF" });
  const pending = await repo.createMembership({ userId: "pending1", groupId, role: "MEMBRE", status: "EN_ATTENTE" });
  return { repo, service, notificationRepo, groupId, adminMembership: created.value.membership, member, pending };
}

describe("leaveGroup — R-300/R-301", () => {
  it("un membre actif quitte le groupe : statut PARTI, non exclu", async () => {
    const { service, repo, groupId, member } = await setup();
    const result = await service.leaveGroup({ groupId, userId: "member1", now });
    expect(result.ok).toBe(true);
    const stored = await repo.findMembershipById(member.id);
    expect(stored?.status).toBe("PARTI");
    expect(stored?.exclu).toBe(false);
  });

  it("le dernier administrateur actif ne peut pas quitter (LAST_ADMIN) et reste administrateur", async () => {
    const { service, repo, groupId, adminMembership } = await setup();
    const result = await service.leaveGroup({ groupId, userId: "admin1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("LAST_ADMIN");
      expect(result.message).toMatch(/administrateur/i);
    }
    expect((await repo.findMembershipById(adminMembership.id))?.status).toBe("ACTIF");
  });

  it("un administrateur peut quitter s'il en reste un autre actif", async () => {
    const { service, repo, groupId } = await setup();
    await repo.createMembership({ userId: "admin2", groupId, role: "ADMINISTRATEUR", status: "ACTIF" });
    const result = await service.leaveGroup({ groupId, userId: "admin1", now });
    expect(result.ok).toBe(true);
  });

  it("un second administrateur uniquement suspendu ou en attente ne compte pas comme administrateur actif", async () => {
    const { service, repo, groupId } = await setup();
    await repo.createMembership({ userId: "admin2", groupId, role: "ADMINISTRATEUR", status: "EN_ATTENTE" });
    await repo.createMembership({ userId: "admin3", groupId, role: "ADMINISTRATEUR", status: "PARTI" });
    const result = await service.leaveGroup({ groupId, userId: "admin1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("LAST_ADMIN");
  });

  it("deux administrateurs qui quittent l'un après l'autre : le second est refusé (jamais zéro administrateur)", async () => {
    const { service, repo, groupId } = await setup();
    await repo.createMembership({ userId: "admin2", groupId, role: "ADMINISTRATEUR", status: "ACTIF" });
    const first = await service.leaveGroup({ groupId, userId: "admin1", now });
    const second = await service.leaveGroup({ groupId, userId: "admin2", now });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("LAST_ADMIN");
  });

  it("une personne qui n'est pas membre actif ne peut pas quitter (NOT_FOUND pour un inconnu, FORBIDDEN pour une demande en attente)", async () => {
    const { service, groupId } = await setup();
    const stranger = await service.leaveGroup({ groupId, userId: "stranger", now });
    expect(stranger.ok).toBe(false);
    if (!stranger.ok) expect(stranger.error).toBe("NOT_FOUND");
    const pending = await service.leaveGroup({ groupId, userId: "pending1", now });
    expect(pending.ok).toBe(false);
    if (!pending.ok) expect(pending.error).toBe("FORBIDDEN");
  });

  it("quitter deux fois : la seconde tentative est refusée (le membre n'est plus actif)", async () => {
    const { service, groupId } = await setup();
    await service.leaveGroup({ groupId, userId: "member1", now });
    const again = await service.leaveGroup({ groupId, userId: "member1", now });
    expect(again.ok).toBe(false);
  });
});

describe("cancelMembershipRequest — annuler sa demande en attente", () => {
  it("supprime la demande en attente de l'utilisateur", async () => {
    const { service, repo, groupId, pending } = await setup();
    const result = await service.cancelMembershipRequest({ groupId, userId: "pending1", now });
    expect(result.ok).toBe(true);
    expect(await repo.findMembershipById(pending.id)).toBeNull();
  });

  it("refuse si la personne n'a pas de demande en attente (membre actif : NOT_PENDING, inconnu : NOT_FOUND)", async () => {
    const { service, groupId } = await setup();
    const active = await service.cancelMembershipRequest({ groupId, userId: "member1", now });
    expect(active.ok).toBe(false);
    if (!active.ok) expect(active.error).toBe("NOT_PENDING");
    const stranger = await service.cancelMembershipRequest({ groupId, userId: "stranger", now });
    expect(stranger.ok).toBe(false);
    if (!stranger.ok) expect(stranger.error).toBe("NOT_FOUND");
  });

  it("après annulation, la personne peut redemander par invitation", async () => {
    const { service, groupId } = await setup();
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    await service.cancelMembershipRequest({ groupId, userId: "pending1", now });
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: "pending1", now });
    expect(joined.ok).toBe(true);
    if (joined.ok) expect(joined.value.status).toBe("EN_ATTENTE");
  });
});

describe("cancelMembershipRequest — la notification aux administrateurs ne pointe plus vers du vide", () => {
  async function requestVia(service: Awaited<ReturnType<typeof setup>>["service"], groupId: string, userId: string) {
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId, now });
    if (!joined.ok) throw new Error("setup");
  }

  it("quand la dernière demande en attente est annulée, la notification NOUVELLE_DEMANDE_ADHESION est marquée lue", async () => {
    const { service, notificationRepo, groupId } = await setup();
    await service.cancelMembershipRequest({ groupId, userId: "pending1", now }); // vide la file
    await requestVia(service, groupId, "newbie");
    const before = (await notificationRepo.listForUser("admin1")).filter((n) => n.type === "NOUVELLE_DEMANDE_ADHESION");
    expect(before).toHaveLength(1);
    expect(before[0]!.luAt).toBeNull();
    const result = await service.cancelMembershipRequest({ groupId, userId: "newbie", now });
    expect(result.ok).toBe(true);
    const after = (await notificationRepo.listForUser("admin1")).filter((n) => n.type === "NOUVELLE_DEMANDE_ADHESION");
    expect(after[0]!.luAt).not.toBeNull();
  });

  it("s'il reste d'autres demandes en attente, la notification reste non lue (elle mène à une liste non vide)", async () => {
    const { service, notificationRepo, groupId } = await setup();
    await requestVia(service, groupId, "newbie");
    await service.cancelMembershipRequest({ groupId, userId: "newbie", now }); // pending1 reste en attente
    const notifs = (await notificationRepo.listForUser("admin1")).filter((n) => n.type === "NOUVELLE_DEMANDE_ADHESION");
    expect(notifs.every((n) => n.luAt === null)).toBe(true);
  });
});

describe("refuseMembership — demande refusée, message unique", () => {
  it("la demande reste refusée même si l'émission de la notification échoue (erreur journalisée, non propagée)", async () => {
    const repo = new MemoryGroupRepo();
    const failingNotifications = {
      emit: async () => {
        throw new Error("smtp down");
      },
    } as unknown as ReturnType<typeof createNotificationService>;
    const service = createGroupService({ repo, notificationService: failingNotifications });
    const created = await service.createGroup({ userId: "admin1", name: "Village" });
    if (!created.ok) throw new Error("setup");
    const groupId = created.value.group.id;
    const pending = await repo.createMembership({ userId: "pending1", groupId, role: "MEMBRE", status: "EN_ATTENTE" });
    const errors: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    try {
      const result = await service.refuseMembership({ groupId, membershipId: pending.id, requestingUserId: "admin1", now });
      expect(result.ok).toBe(true);
    } finally {
      console.error = original;
    }
    expect((await repo.findMembershipById(pending.id))?.status).toBe("PARTI");
    expect(errors.length).toBe(1);
  });

  it("un administrateur refuse : statut PARTI avec refuseAt, le demandeur est notifié", async () => {
    const { service, repo, notificationRepo, groupId, pending } = await setup();
    const result = await service.refuseMembership({ groupId, membershipId: pending.id, requestingUserId: "admin1", now });
    expect(result.ok).toBe(true);
    const stored = await repo.findMembershipById(pending.id);
    expect(stored?.status).toBe("PARTI");
    expect(stored?.exclu).toBe(false);
    expect(stored?.refuseAt).toEqual(now);
    expect(stored?.refusVuAt).toBeNull();
    const notifications = await notificationRepo.listForUser("pending1");
    expect(notifications.map((n) => n.type)).toContain("ADHESION_DECISION");
  });

  it("un membre simple ne peut pas refuser (FORBIDDEN)", async () => {
    const { service, groupId, pending } = await setup();
    const result = await service.refuseMembership({ groupId, membershipId: pending.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuser une demande déjà traitée : NOT_PENDING", async () => {
    const { service, groupId, member } = await setup();
    const result = await service.refuseMembership({ groupId, membershipId: member.id, requestingUserId: "admin1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_PENDING");
  });

  it("le demandeur acquitte le message : refusVuAt posé, idempotent, et uniquement pour sa propre demande refusée", async () => {
    const { service, repo, groupId, pending } = await setup();
    await service.refuseMembership({ groupId, membershipId: pending.id, requestingUserId: "admin1", now });
    const later = new Date("2026-10-16T10:00:00Z");
    const ack = await service.acknowledgeRefusal({ groupId, userId: "pending1", now: later });
    expect(ack.ok).toBe(true);
    expect((await repo.findMembershipById(pending.id))?.refusVuAt).toEqual(later);
    const again = await service.acknowledgeRefusal({ groupId, userId: "pending1", now: new Date("2026-10-17T10:00:00Z") });
    expect(again.ok).toBe(true);
    expect((await repo.findMembershipById(pending.id))?.refusVuAt).toEqual(later);

    const other = await service.acknowledgeRefusal({ groupId, userId: "member1", now: later });
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.error).toBe("NOT_FOUND");
  });
});

describe("joinViaInvitation — retour d'un ancien membre", () => {
  it("un membre parti volontairement redevient une demande En attente avec le rôle Membre", async () => {
    const { service, repo, groupId } = await setup();
    await repo.createMembership({ userId: "admin2", groupId, role: "ADMINISTRATEUR", status: "ACTIF" });
    await service.leaveGroup({ groupId, userId: "admin2", now });
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: "admin2", now });
    expect(joined.ok).toBe(true);
    if (joined.ok) {
      expect(joined.value.status).toBe("EN_ATTENTE");
      expect(joined.value.role).toBe("MEMBRE");
    }
  });

  it("une demande refusée ne peut pas être redéposée avant 30 jours : message clair, aucune notification aux administrateurs", async () => {
    const { service, repo, notificationRepo, groupId, pending } = await setup();
    await service.refuseMembership({ groupId, membershipId: pending.id, requestingUserId: "admin1", now });
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    const before = notificationRepo.notifications.length;
    const day29 = new Date(now.getTime() + 29 * 86_400_000);
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: "pending1", now: day29 });
    expect(joined.ok).toBe(false);
    if (!joined.ok) {
      expect(joined.error).toBe("REQUEST_REFUSED");
      expect(joined.message).not.toMatch(/admin1|Village du Lac/);
    }
    expect(notificationRepo.notifications.length).toBe(before);
    const stored = await repo.findMembershipById(pending.id);
    expect(stored?.status).toBe("PARTI");
    expect(stored?.refuseAt).toEqual(now);
  });

  it("un ancien membre parti volontairement (jamais refusé) peut revenir tout de suite", async () => {
    const { service, repo, groupId, member } = await setup();
    await service.leaveGroup({ groupId, userId: "member1", now });
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: "member1", now });
    expect(joined.ok).toBe(true);
    expect((await repo.findMembershipById(member.id))?.status).toBe("EN_ATTENTE");
  });

  it("une demande refusée peut être refaite après 30 jours (nouvelle demande En attente, refus effacé)", async () => {
    const { service, repo, groupId, pending } = await setup();
    await service.refuseMembership({ groupId, membershipId: pending.id, requestingUserId: "admin1", now });
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    const day30 = new Date(now.getTime() + 30 * 86_400_000);
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: "pending1", now: day30 });
    expect(joined.ok).toBe(true);
    const stored = await repo.findMembershipById(pending.id);
    expect(stored?.status).toBe("EN_ATTENTE");
    expect(stored?.refuseAt).toBeNull();
  });

  it("un membre exclu reste refusé (R-1257 inchangé)", async () => {
    const { service, repo, groupId, member } = await setup();
    await repo.excludeMembership(member.id, now);
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now });
    if (!invitation.ok) throw new Error("setup");
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: "member1", now });
    expect(joined.ok).toBe(false);
    if (!joined.ok) expect(joined.error).toBe("EXCLUDED");
  });
});

describe("listParticipants — onglet Participants (fiche page groupe, 5.2)", () => {
  it("un membre actif voit les membres actifs avec leur rôle, jamais les demandes en attente ni les anciens membres", async () => {
    const { service, repo, groupId } = await setup();
    const left = await repo.createMembership({ userId: "left1", groupId, role: "MEMBRE", status: "ACTIF" });
    await service.leaveGroup({ groupId, userId: "left1", now });
    expect(left.userId).toBe("left1");
    const result = await service.listParticipants({ groupId, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((m) => [m.userId, m.role]).sort()).toEqual([
      ["admin1", "ADMINISTRATEUR"],
      ["member1", "MEMBRE"],
    ]);
  });

  it("refuse un non-membre et une demande en attente (FORBIDDEN)", async () => {
    const { service, groupId } = await setup();
    for (const userId of ["stranger", "pending1"]) {
      const result = await service.listParticipants({ groupId, requestingUserId: userId, now });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("FORBIDDEN");
    }
  });
});
