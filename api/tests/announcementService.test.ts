import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR,
  createAnnouncementService,
  NOTIFY_CLAIM_RETRY_MS,
  URGENT_MAX_PER_GROUP_PER_DAY,
  type AnnouncementService,
} from "../src/domain/announcementService";
import type { AnnouncementSchedulerPort } from "../src/domain/announcementSchedulerPort";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createNotificationService } from "../src/domain/notificationService";
import type { MembershipRole } from "../src/domain/types";
import { MemoryAnnouncementRepo } from "./support/memoryAnnouncementRepo";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryRealtime } from "./support/memoryRealtime";

const NOW = new Date("2026-10-18T10:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

class FakeScheduler implements AnnouncementSchedulerPort {
  scheduled: Array<{ announcementId: string; at: Date }> = [];
  fail = false;
  async schedulePublication(input: { announcementId: string; at: Date }): Promise<void> {
    if (this.fail) throw new Error("boss down");
    this.scheduled.push(input);
  }
}

describe("announcementService", () => {
  let groupRepo: MemoryGroupRepo;
  let projectRepo: MemoryProjectRepo;
  let announcementRepo: MemoryAnnouncementRepo;
  let authRepo: MemoryAuthRepo;
  let notificationRepo: MemoryNotificationRepo;
  let mail: MemoryNotificationMail;
  let realtime: MemoryRealtime;
  let moderationRepo: MemoryModerationRepo;
  let scheduler: FakeScheduler;
  let service: AnnouncementService;
  let groupId: string;
  let ids: Record<"admin" | "mod" | "member" | "other" | "outsider" | "pending", string>;

  async function addUser(key: keyof typeof ids, role: MembershipRole | null, status: "ACTIF" | "EN_ATTENTE" = "ACTIF", group = groupId) {
    const user = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    ids[key] = user.id;
    if (role) await groupRepo.createMembership({ userId: user.id, groupId: group, role, status });
  }

  beforeEach(async () => {
    moderationRepo = new MemoryModerationRepo();
    groupRepo = new MemoryGroupRepo({ sanctions: moderationRepo.sanctions });
    projectRepo = new MemoryProjectRepo();
    announcementRepo = new MemoryAnnouncementRepo();
    authRepo = new MemoryAuthRepo();
    notificationRepo = new MemoryNotificationRepo();
    mail = new MemoryNotificationMail();
    realtime = new MemoryRealtime();
    scheduler = new FakeScheduler();
    const notificationService = createNotificationService({
      groupRepo,
      notificationRepo,
      authRepo,
      mail,
      realtime,
      webBaseUrl: "http://localhost:3000",
    });
    service = createAnnouncementService({
      groupRepo,
      projectRepo,
      announcementRepo,
      authRepo,
      notificationService,
      homeInvalidator: createHomeInvalidator({ groupRepo, realtime }),
      scheduler,
      moderationRepo,
    });
    groupId = (await groupRepo.createGroup({ name: "Village" })).id;
    ids = {} as typeof ids;
    await addUser("admin", "ADMINISTRATEUR");
    await addUser("mod", "MODERATEUR");
    await addUser("member", "MEMBRE");
    await addUser("other", "MEMBRE");
    await addUser("pending", "MEMBRE", "EN_ATTENTE");
    await addUser("outsider", null);
  });

  const base = () => ({ groupId, requestingUserId: ids.admin, titre: "Marche deplace", texte: "Place de l'eglise.", niveau: "INFORMATION" as const, now: NOW });

  describe("publication : droits", () => {
    it("l'administrateur publie, la fin par defaut est a 14 jours", async () => {
      const r = await service.create(base());
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.publishAt).toEqual(NOW);
      expect(r.value.endsAt).toEqual(day(14));
      expect(r.value.readConfirmationRequired).toBe(false);
    });

    it("la duree par defaut du groupe est respectee", async () => {
      await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { annonceDureeJours: 3 }, now: NOW });
      const r = await service.create(base());
      expect(r.ok && r.value.endsAt).toEqual(day(3));
    });

    it("fin explicitement supprimee : sans date de fin", async () => {
      const r = await service.create({ ...base(), endsAt: null });
      expect(r.ok && r.value.endsAt).toBeNull();
    });

    it("confirmation de lecture par defaut selon le niveau (Info non, Important oui, Urgent oui)", async () => {
      const info = await service.create(base());
      const imp = await service.create({ ...base(), niveau: "IMPORTANT" });
      const urg = await service.create({ ...base(), niveau: "URGENT", confirmeUrgent: true });
      expect([info, imp, urg].map((r) => r.ok && r.value.readConfirmationRequired)).toEqual([false, true, true]);
    });

    it("l'indicateur explicite l'emporte sur le defaut", async () => {
      const r = await service.create({ ...base(), niveau: "IMPORTANT", readConfirmationRequired: false });
      expect(r.ok && r.value.readConfirmationRequired).toBe(false);
    });

    it("un moderateur publie Information et Important mais pas Urgent", async () => {
      const mod = { ...base(), requestingUserId: ids.mod };
      expect((await service.create(mod)).ok).toBe(true);
      expect((await service.create({ ...mod, niveau: "IMPORTANT" })).ok).toBe(true);
      const urgent = await service.create({ ...mod, niveau: "URGENT", confirmeUrgent: true });
      expect(urgent).toMatchObject({ ok: false, error: "FORBIDDEN" });
    });

    it("le parametre du groupe autorise le moderateur pour l'Urgent", async () => {
      await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { moderateursPeuventPublierUrgent: true }, now: NOW });
      const r = await service.create({ ...base(), requestingUserId: ids.mod, niveau: "URGENT", confirmeUrgent: true });
      expect(r.ok).toBe(true);
    });

    it("le refus de creation pour un membre en attente, suspendu ou non-membre parle de publication, pas de consultation", async () => {
      await moderationRepo.createSanction({
        groupId,
        userId: ids.other,
        niveau: "SUSPENSION",
        motif: "test",
        dureeJours: 7,
        sujetId: null,
        expireAt: day(7),
        appliedByUserId: ids.admin,
        now: NOW,
      });
      for (const who of [ids.pending, ids.other, ids.outsider]) {
        const r = await service.create({ ...base(), requestingUserId: who });
        expect(r).toMatchObject({ ok: false, error: "FORBIDDEN", message: "Vous ne pouvez pas publier d'annonce dans ce groupe." });
      }
    });

    it("membre simple, membre en attente et non-membre sont refuses", async () => {
      for (const who of [ids.member, ids.pending, ids.outsider]) {
        expect(await service.create({ ...base(), requestingUserId: who })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      }
    });

    it("un membre suspendu par sanction est refuse", async () => {
      await moderationRepo.createSanction({
        groupId,
        userId: ids.mod,
        niveau: "SUSPENSION",
        motif: "test",
        dureeJours: 7,
        sujetId: null,
        expireAt: day(7),
        appliedByUserId: ids.admin,
        now: NOW,
      });
      expect(await service.create({ ...base(), requestingUserId: ids.mod })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    });
  });

  describe("membre suspendu par sanction : refuse partout", () => {
    it("lecture, liste, a la une, vue, confirmation, parametres, modification, retrait, epinglage", async () => {
      const created = await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!created.ok) throw new Error("create");
      const id = created.value.id;
      for (const who of [ids.member, ids.mod]) {
        await moderationRepo.createSanction({
          groupId,
          userId: who,
          niveau: "SUSPENSION",
          motif: "test",
          dureeJours: 7,
          sujetId: null,
          expireAt: day(7),
          appliedByUserId: ids.admin,
          now: NOW,
        });
      }
      const at1 = at(1);
      for (const who of [ids.member, ids.mod]) {
        const forbidden = { ok: false, error: "FORBIDDEN" };
        expect(await service.get({ announcementId: id, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.list({ groupId, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.listForUne({ groupId, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.recordView({ announcementId: id, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.confirmRead({ announcementId: id, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.readers({ announcementId: id, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.getSettings({ groupId, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.update({ announcementId: id, requestingUserId: who, titre: "x", now: at1 })).toMatchObject(forbidden);
        expect(await service.retire({ announcementId: id, requestingUserId: who, now: at1 })).toMatchObject(forbidden);
        expect(await service.setPinned({ announcementId: id, requestingUserId: who, pinned: true, now: at1 })).toMatchObject(forbidden);
      }
      expect(announcementRepo.views).toHaveLength(0);
      expect(announcementRepo.confirmations).toHaveLength(0);
    });

    it("la sanction expiree rend l'acces", async () => {
      const created = await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!created.ok) throw new Error("create");
      await moderationRepo.createSanction({
        groupId,
        userId: ids.member,
        niveau: "SUSPENSION",
        motif: "test",
        dureeJours: 1,
        sujetId: null,
        expireAt: at(10),
        appliedByUserId: ids.admin,
        now: NOW,
      });
      expect(await service.confirmRead({ announcementId: created.value.id, requestingUserId: ids.member, now: at(5) })).toMatchObject({ ok: false });
      expect(await service.confirmRead({ announcementId: created.value.id, requestingUserId: ids.member, now: at(10) })).toMatchObject({ ok: true });
    });
  });

  describe("publication : validation", () => {
    it("Urgent exige la confirmation explicite", async () => {
      expect(await service.create({ ...base(), niveau: "URGENT" })).toMatchObject({ ok: false, error: "URGENT_CONFIRMATION_REQUIRED" });
      expect(await service.create({ ...base(), niveau: "URGENT", confirmeUrgent: false })).toMatchObject({
        ok: false,
        error: "URGENT_CONFIRMATION_REQUIRED",
      });
      expect(announcementRepo.announcements).toHaveLength(0);
    });

    it("titre 1-120 et texte 1-5000, apres rognage des espaces", async () => {
      expect(await service.create({ ...base(), titre: "   " })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.create({ ...base(), titre: "x".repeat(121) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect((await service.create({ ...base(), titre: "x".repeat(120) })).ok).toBe(true);
      expect(await service.create({ ...base(), texte: "" })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.create({ ...base(), texte: "y".repeat(5001) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect((await service.create({ ...base(), texte: "y".repeat(5000) })).ok).toBe(true);
    });

    it("NUL, surrogate isole et saut de ligne dans le titre sont refuses meme sans passer par la route (defense en profondeur)", async () => {
      for (const titre of ["a\u0000b", "a\ud800b", "a\nb", "a\u{2028}b"]) {
        expect(await service.create({ ...base(), titre }), JSON.stringify(titre)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      }
      expect(await service.create({ ...base(), texte: "a\u0000b" })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect((await service.create({ ...base(), texte: "l1\nl2" })).ok).toBe(true);
      expect(announcementRepo.announcements).toHaveLength(1);
    });

    it("endsAt doit etre strictement posterieur a la publication", async () => {
      expect(await service.create({ ...base(), endsAt: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.create({ ...base(), endsAt: at(-5) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect((await service.create({ ...base(), endsAt: new Date(NOW.getTime() + 1) })).ok).toBe(true);
      expect(await service.create({ ...base(), publishAt: day(2), endsAt: day(1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    });

    it("dates invalides et programmation au-dela d'un an refusees", async () => {
      expect(await service.create({ ...base(), publishAt: new Date("nope") })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.create({ ...base(), publishAt: day(400) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    });

    it("rattachement : projet du groupe accepte, projet d'un autre groupe ou inconnu = 404", async () => {
      const mine = await projectRepo.createProject({ groupId, name: "Lac", createdByUserId: ids.admin });
      const otherGroup = await groupRepo.createGroup({ name: "Ailleurs" });
      const foreign = await projectRepo.createProject({ groupId: otherGroup.id, name: "Autre", createdByUserId: ids.admin });
      expect((await service.create({ ...base(), projectId: mine.id })).ok).toBe(true);
      expect(await service.create({ ...base(), projectId: foreign.id })).toMatchObject({ ok: false, error: "NOT_FOUND" });
      expect(await service.create({ ...base(), projectId: "inconnu" })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    });

    it("un projet clos refuse l'annonce rattachee (PROJECT_CLOSED)", async () => {
      const p = await projectRepo.createProject({ groupId, name: "Lac", createdByUserId: ids.admin });
      await projectRepo.closeProjectIfOpen(p.id, ids.admin, NOW);
      expect(await service.create({ ...base(), projectId: p.id })).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
      // Tout le groupe reste possible.
      expect((await service.create(base())).ok).toBe(true);
    });
  });

  describe("notifications a la publication", () => {
    it("publication immediate : tous les membres actifs sauf l'auteur, une fois", async () => {
      const r = await service.create({ ...base(), niveau: "IMPORTANT" });
      expect(r.ok).toBe(true);
      const recipients = (await Promise.all(Object.values(ids).map((id) => notificationRepo.listForUser(id)))).flat();
      expect(recipients.map((n) => n.userId).sort()).toEqual([ids.mod, ids.member, ids.other].sort());
      expect(recipients.every((n) => n.type === "ANNONCE_PUBLIEE" && n.important)).toBe(true);
      expect(await notificationRepo.listForUser(ids.admin)).toHaveLength(0);
      expect(await notificationRepo.listForUser(ids.pending)).toHaveLength(0);
      expect(await notificationRepo.listForUser(ids.outsider)).toHaveLength(0);
    });

    it("un membre suspendu par sanction ne recoit rien", async () => {
      await moderationRepo.createSanction({
        groupId,
        userId: ids.member,
        niveau: "SUSPENSION",
        motif: "test",
        dureeJours: 7,
        sujetId: null,
        expireAt: day(7),
        appliedByUserId: ids.admin,
        now: NOW,
      });
      await service.create(base());
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(0);
      expect(await notificationRepo.listForUser(ids.other)).toHaveLength(1);
    });

    it("Urgent : e-mail meme pour qui a choisi « aucune »", async () => {
      await notificationRepo.upsertPreference(ids.member, "AUCUNE", NOW);
      await service.create({ ...base(), niveau: "URGENT", confirmeUrgent: true });
      expect(mail.sent.map((m) => m.to)).toContain("member@example.test");
    });

    it("Information : pas d'e-mail par defaut, mais la notification existe", async () => {
      await service.create(base());
      expect(mail.sent).toHaveLength(0);
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(1);
    });

    it("evenement SSE home vers les membres actifs a la publication", async () => {
      await service.create(base());
      const home = realtime.published.filter((e) => e.kind === "home");
      expect(home).toHaveLength(1);
      expect(home[0]!.targetUserIds.sort()).toEqual([ids.admin, ids.mod, ids.member, ids.other].sort());
    });

    it("un echec de diffusion n'annule pas la publication", async () => {
      const failing = createAnnouncementService({
        groupRepo,
        projectRepo,
        announcementRepo,
        authRepo,
        notificationService: {
          async emit() {
            throw new Error("smtp down");
          },
        } as unknown as ReturnType<typeof createNotificationService>,
      });
      const r = await failing.create(base());
      expect(r.ok).toBe(true);
      expect(announcementRepo.announcements).toHaveLength(1);
      // Rien n'a ete diffuse : l'annonce n'est PAS marquee notifiee (le balayage / pg-boss la reprendra).
      expect(announcementRepo.announcements[0]!.notifiedAt).toBeNull();
    });
  });

  describe("diffusion : reprise apres crash, echec partiel, deduplication", () => {
    const RETRY = NOTIFY_CLAIM_RETRY_MS;

    /** Annonce publiee mais jamais diffusee (creee directement dans le depot, sans passer par le service). */
    async function dueAnnouncement(niveau: "IMPORTANT" | "URGENT" = "IMPORTANT") {
      return announcementRepo.create({
        groupId,
        projectId: null,
        createdByUserId: ids.admin,
        titre: "Coupure d'eau",
        texte: "Jeudi.",
        niveau,
        publishAt: NOW,
        endsAt: null,
        readConfirmationRequired: false,
        now: NOW,
      });
    }
    const countFor = async (id: string) => (await notificationRepo.listForUser(id)).length;

    it("crash apres la revendication, avant l'emission : le balayage reprend APRES le delai, jamais avant", async () => {
      const a = await dueAnnouncement();
      expect(await announcementRepo.claimNotification(a.id, NOW, RETRY)).not.toBeNull(); // le travailleur « plante » ici
      expect(await service.publishDue({ announcementId: a.id, now: at(2) })).toEqual({ notified: false }); // revendication fraiche
      expect(await service.sweepDue({ now: at(9) })).toBe(0);
      expect(await countFor(ids.member)).toBe(0);
      // L'annonce n'est pas restee « notifiee » a tort.
      expect(announcementRepo.announcements[0]!.notifiedAt).toBeNull();
      expect(await service.sweepDue({ now: at(11) })).toBe(1);
      for (const who of [ids.mod, ids.member, ids.other]) expect(await countFor(who)).toBe(1);
      expect(await countFor(ids.admin)).toBe(0);
      expect(announcementRepo.announcements[0]!.notifiedAt).toEqual(at(11));
      expect(await service.sweepDue({ now: at(30) })).toBe(0);
    });

    it("rejeu apres un crash tardif (emission faite, fin non enregistree) : aucun doublon, aucun nouvel e-mail ni evenement", async () => {
      const a = await dueAnnouncement("URGENT");
      expect(await service.publishDue({ announcementId: a.id, now: NOW })).toEqual({ notified: true });
      const mailsBefore = mail.sent.length;
      const eventsBefore = realtime.published.filter((e) => e.kind === "notification").length;
      expect(mailsBefore).toBeGreaterThan(0);
      // On simule le crash juste avant « terminee » : la revendication existe mais pas notifiedAt.
      const stored = announcementRepo.announcements[0]!;
      stored.notifiedAt = null;
      expect(await service.sweepDue({ now: at(11) })).toBe(1);
      for (const who of [ids.mod, ids.member, ids.other]) expect(await countFor(who)).toBe(1);
      expect(mail.sent).toHaveLength(mailsBefore);
      expect(realtime.published.filter((e) => e.kind === "notification")).toHaveLength(eventsBefore);
      expect(stored.notifiedAt).toEqual(at(11));
    });

    it("rejeu apres une emission partielle : les personnes deja notifiees ne le sont pas deux fois, les autres le sont", async () => {
      const a = await dueAnnouncement();
      await notificationRepo.createForAnnouncementOnce({
        userId: ids.member,
        groupId,
        announcementId: a.id,
        titre: "Annonce importante : Coupure d'eau",
        lienUrl: "/x",
        important: true,
        now: NOW,
      });
      expect(await service.sweepDue({ now: at(11) })).toBe(1);
      for (const who of [ids.mod, ids.member, ids.other]) expect(await countFor(who)).toBe(1);
    });

    it("l'e-mail Urgent non parti lors de la premiere tentative part au rejeu (sans doublon des autres)", async () => {
      const a = await dueAnnouncement("URGENT");
      await notificationRepo.createForAnnouncementOnce({
        userId: ids.member,
        groupId,
        announcementId: a.id,
        titre: "Annonce urgente : Coupure d'eau",
        lienUrl: "/x",
        important: true,
        now: NOW,
      });
      await service.sweepDue({ now: at(11) });
      expect(mail.sent.filter((m) => m.to === "member@example.test")).toHaveLength(1);
      expect(mail.sent.filter((m) => m.to === "mod@example.test")).toHaveLength(1);
    });

    it("echec partiel : les autres destinataires sont notifies, l'echec est journalise, l'annonce est terminee", async () => {
      const a = await dueAnnouncement();
      notificationRepo.failForUserIds.add(ids.member);
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        expect(await service.publishDue({ announcementId: a.id, now: NOW })).toEqual({ notified: true });
        expect(spy).toHaveBeenCalled();
        expect(spy.mock.calls.flat().map(String).join(" ")).toContain(ids.member);
      } finally {
        spy.mockRestore();
      }
      expect(await countFor(ids.mod)).toBe(1);
      expect(await countFor(ids.other)).toBe(1);
      expect(await countFor(ids.member)).toBe(0);
      expect(announcementRepo.announcements[0]!.notifiedAt).toEqual(NOW);
    });

    it("echec total : l'exception remonte (retry pg-boss), la revendication est liberee, la reprise notifie sans doublon", async () => {
      const a = await dueAnnouncement();
      for (const id of [ids.mod, ids.member, ids.other]) notificationRepo.failForUserIds.add(id);
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        await expect(service.publishDue({ announcementId: a.id, now: NOW })).rejects.toThrow();
      } finally {
        spy.mockRestore();
      }
      const stored = announcementRepo.announcements[0]!;
      expect(stored.notifiedAt).toBeNull();
      expect(stored.notifyClaimedAt).toBeNull();
      notificationRepo.failForUserIds.clear();
      // Nouvelle tentative immediate (pg-boss, 30 s plus tard) : possible tout de suite.
      expect(await service.publishDue({ announcementId: a.id, now: new Date(NOW.getTime() + 30_000) })).toEqual({ notified: true });
      for (const who of [ids.mod, ids.member, ids.other]) expect(await countFor(who)).toBe(1);
    });

    it("la creation reussit meme si la diffusion echoue entierement ; une relance est planifiee et le balayage rattrape", async () => {
      for (const id of [ids.mod, ids.member, ids.other]) notificationRepo.failForUserIds.add(id);
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      let created;
      try {
        created = await service.create(base());
      } finally {
        spy.mockRestore();
      }
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(announcementRepo.announcements[0]!.notifiedAt).toBeNull();
      expect(scheduler.scheduled.at(-1)).toMatchObject({ announcementId: created.value.id });
      notificationRepo.failForUserIds.clear();
      expect(await service.sweepDue({ now: at(1) })).toBe(1);
      for (const who of [ids.mod, ids.member, ids.other]) expect(await countFor(who)).toBe(1);
    });

    it("le balayage continue avec les autres annonces quand l'une echoue", async () => {
      const first = await dueAnnouncement();
      await dueAnnouncement();
      const original = announcementRepo.claimNotification.bind(announcementRepo);
      announcementRepo.claimNotification = async (id, now, retry) => {
        if (id === first.id) throw new Error("base indisponible");
        return original(id, now, retry);
      };
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        expect(await service.sweepDue({ now: at(1) })).toBe(1);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe("droits de l'auteur reverifies a l'heure de publication (SEC-M1)", () => {
    const modMembership = () => groupRepo.memberships.find((m) => m.userId === ids.mod)!;
    const nothingSent = async () => {
      for (const who of [ids.admin, ids.mod, ids.member, ids.other]) expect(await notificationRepo.listForUser(who)).toHaveLength(0);
      expect(mail.sent).toHaveLength(0);
    };

    async function scheduleAsMod(niveau: "INFORMATION" | "URGENT") {
      await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { moderateursPeuventPublierUrgent: true }, now: NOW });
      const r = await service.create({ ...base(), requestingUserId: ids.mod, niveau, confirmeUrgent: niveau === "URGENT", publishAt: at(60) });
      if (!r.ok) throw new Error(r.error);
      return r.value;
    }

    it("moderateur retrograde en membre apres avoir programme : rien n'est envoye, annonce retiree par le systeme, journal", async () => {
      const a = await scheduleAsMod("INFORMATION");
      modMembership().role = "MEMBRE";
      expect(await service.publishDue({ announcementId: a.id, now: at(60) })).toEqual({ notified: false });
      await nothingSent();
      const stored = announcementRepo.announcements.find((x) => x.id === a.id)!;
      expect(stored.retireeAt).toEqual(at(60));
      expect(stored.retireeParUserId).toBeNull();
      const journal = await moderationRepo.listJournalForGroup(groupId);
      expect(journal.filter((j) => j.type === "ANNONCE_RETIREE_SYSTEME")).toHaveLength(1);
      expect(journal.at(-1)!.resumeJson).toMatchObject({ annonceId: a.id, raison: "DROIT_PERDU" });
    });

    it("reglage « moderateurs peuvent publier l'Urgent » coupe entre-temps : l'Urgent programme ne force aucun e-mail", async () => {
      const a = await scheduleAsMod("URGENT");
      await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { moderateursPeuventPublierUrgent: false }, now: at(10) });
      expect(await service.publishDue({ announcementId: a.id, now: at(60) })).toEqual({ notified: false });
      await nothingSent();
      expect(announcementRepo.announcements.find((x) => x.id === a.id)!.retireeAt).not.toBeNull();
    });

    it("auteur exclu ou parti (adhesion non active) : rien n'est envoye", async () => {
      const a = await scheduleAsMod("INFORMATION");
      modMembership().status = "PARTI";
      expect(await service.publishDue({ announcementId: a.id, now: at(60) })).toEqual({ notified: false });
      await nothingSent();
    });

    it("auteur suspendu par sanction a l'heure de publication : rien n'est envoye", async () => {
      const a = await scheduleAsMod("URGENT");
      await moderationRepo.createSanction({
        groupId,
        userId: ids.mod,
        niveau: "SUSPENSION",
        motif: "test",
        dureeJours: 7,
        sujetId: null,
        expireAt: day(7),
        appliedByUserId: ids.admin,
        now: at(5),
      });
      expect(await service.publishDue({ announcementId: a.id, now: at(60) })).toEqual({ notified: false });
      await nothingSent();
    });

    it("le balayage applique la meme verification", async () => {
      const a = await scheduleAsMod("INFORMATION");
      modMembership().role = "MEMBRE";
      expect(await service.sweepDue({ now: at(61) })).toBe(0);
      await nothingSent();
      expect(announcementRepo.announcements.find((x) => x.id === a.id)!.retireeAt).not.toBeNull();
    });

    it("un auteur qui a toujours le droit est diffuse normalement (administrateur, ou moderateur avec l'Urgent autorise)", async () => {
      const a = await scheduleAsMod("URGENT");
      const b = await service.create({ ...base(), publishAt: at(60) });
      if (!b.ok) throw new Error(b.error);
      expect(await service.publishDue({ announcementId: a.id, now: at(60) })).toEqual({ notified: true });
      expect(await service.publishDue({ announcementId: b.value.id, now: at(60) })).toEqual({ notified: true });
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(2);
      expect(announcementRepo.announcements.every((x) => x.retireeAt === null)).toBe(true);
    });
  });

  describe("plafonds de debit (SEC-m1)", () => {
    const urgent = (over: Record<string, unknown> = {}) => ({ ...base(), niveau: "URGENT" as const, confirmeUrgent: true, ...over });

    it("au plus 5 annonces Urgent par groupe sur 24 h : la 6e est refusee (TOO_MANY_ANNOUNCEMENTS), puis possible 24 h apres la 1re", async () => {
      for (let i = 0; i < URGENT_MAX_PER_GROUP_PER_DAY; i++) {
        expect((await service.create(urgent({ now: at(i) }))).ok, `urgent ${i + 1}`).toBe(true);
      }
      const refused = await service.create(urgent({ now: at(10) }));
      expect(refused).toMatchObject({ ok: false, error: "TOO_MANY_ANNOUNCEMENTS" });
      expect(announcementRepo.announcements).toHaveLength(URGENT_MAX_PER_GROUP_PER_DAY);
      // Une annonce non urgente reste possible.
      expect((await service.create({ ...base(), now: at(10) })).ok).toBe(true);
      // La fenetre glisse : 24 h apres la premiere, une place se libere.
      expect(await service.create(urgent({ now: at(24 * 60 - 1) }))).toMatchObject({ ok: false, error: "TOO_MANY_ANNOUNCEMENTS" });
      expect((await service.create(urgent({ now: at(24 * 60) }))).ok).toBe(true);
    });

    it("le plafond Urgent est propre a chaque groupe", async () => {
      const other = await groupRepo.createGroup({ name: "Autre village" });
      await groupRepo.createMembership({ userId: ids.admin, groupId: other.id, role: "ADMINISTRATEUR", status: "ACTIF" });
      for (let i = 0; i < URGENT_MAX_PER_GROUP_PER_DAY; i++) await service.create(urgent({ now: at(i) }));
      expect(await service.create(urgent({ now: at(10) }))).toMatchObject({ error: "TOO_MANY_ANNOUNCEMENTS" });
      expect((await service.create(urgent({ groupId: other.id, now: at(10) }))).ok).toBe(true);
    });

    it("au plus 20 annonces par auteur et par heure, tous niveaux", async () => {
      for (let i = 0; i < ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR; i++) {
        expect((await service.create({ ...base(), now: at(i % 30) })).ok, `annonce ${i + 1}`).toBe(true);
      }
      expect(await service.create({ ...base(), now: at(30) })).toMatchObject({ ok: false, error: "TOO_MANY_ANNOUNCEMENTS" });
      // Un autre auteur n'est pas concerne.
      expect((await service.create({ ...base(), requestingUserId: ids.mod, now: at(30) })).ok).toBe(true);
      // Une heure plus tard, c'est a nouveau possible.
      expect((await service.create({ ...base(), now: at(61) })).ok).toBe(true);
    });

    it("un refus de plafond n'ecrit rien et n'envoie rien", async () => {
      for (let i = 0; i < URGENT_MAX_PER_GROUP_PER_DAY; i++) await service.create(urgent({ now: at(i) }));
      const stored = announcementRepo.announcements.length;
      const sent = mail.sent.length;
      await service.create(urgent({ now: at(10) }));
      expect(announcementRepo.announcements).toHaveLength(stored);
      expect(mail.sent).toHaveLength(sent);
    });

    it("passer une annonce existante en Urgent est soumis au meme plafond de groupe", async () => {
      for (let i = 0; i < URGENT_MAX_PER_GROUP_PER_DAY; i++) await service.create(urgent({ now: at(i) }));
      const info = await service.create({ ...base(), now: at(10) });
      if (!info.ok) throw new Error(info.error);
      const r = await service.update({ announcementId: info.value.id, requestingUserId: ids.admin, niveau: "URGENT", confirmeUrgent: true, now: at(11) });
      expect(r).toMatchObject({ ok: false, error: "TOO_MANY_ANNOUNCEMENTS" });
    });

    it("la publication d'un Urgent est inscrite au journal de moderation (auteur, titre, programmee ou non) ; pas pour les autres niveaux", async () => {
      const now = await service.create(urgent({ titre: "Alerte orages" }));
      const later = await service.create(urgent({ titre: "Alerte demain", publishAt: at(120) }));
      await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!now.ok || !later.ok) throw new Error("create");
      const entries = (await moderationRepo.listJournalForGroup(groupId)).filter((j) => j.type === "ANNONCE_URGENTE_PUBLIEE");
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({ authorUserId: ids.admin, resumeJson: { annonceId: now.value.id, titre: "Alerte orages", programmee: false } });
      expect(entries[1]!.resumeJson).toMatchObject({ annonceId: later.value.id, programmee: true });
    });

    it("l'Urgent obtenu par modification est journalise aussi", async () => {
      const info = await service.create(base());
      if (!info.ok) throw new Error(info.error);
      await service.update({ announcementId: info.value.id, requestingUserId: ids.admin, niveau: "URGENT", confirmeUrgent: true, now: NOW });
      const entries = (await moderationRepo.listJournalForGroup(groupId)).filter((j) => j.type === "ANNONCE_URGENTE_PUBLIEE");
      expect(entries).toHaveLength(1);
    });
  });

  describe("publication programmee", () => {
    it("planifiee, invisible et sans notification avant l'heure", async () => {
      const r = await service.create({ ...base(), publishAt: at(60) });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(scheduler.scheduled).toEqual([{ announcementId: r.value.id, at: at(60) }]);
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(0);
      expect(realtime.published).toHaveLength(0);
      // Invisible : liste, a la une, detail.
      const list = await service.list({ groupId, requestingUserId: ids.member, now: NOW });
      expect(list.ok && list.value.items).toHaveLength(0);
      const une = await service.listForUne({ groupId, requestingUserId: ids.member, now: NOW });
      expect(une.ok && une.value).toHaveLength(0);
      expect(await service.get({ announcementId: r.value.id, requestingUserId: ids.member, now: NOW })).toMatchObject({
        ok: false,
        error: "NOT_FOUND",
      });
    });

    it("visible de l'auteur et des administrateurs, avec le statut programmee", async () => {
      const r = await service.create({ ...base(), requestingUserId: ids.mod, publishAt: at(60) });
      if (!r.ok) throw new Error("create");
      for (const who of [ids.mod, ids.admin]) {
        const d = await service.get({ announcementId: r.value.id, requestingUserId: who, now: NOW });
        expect(d.ok && d.value.status).toBe("PROGRAMMEE");
      }
      const other = await service.get({ announcementId: r.value.id, requestingUserId: ids.member, now: NOW });
      expect(other.ok).toBe(false);
      const progs = await service.list({ groupId, requestingUserId: ids.admin, section: "PROGRAMMEES", now: NOW });
      expect(progs.ok && progs.value.items).toHaveLength(1);
      const noProgs = await service.list({ groupId, requestingUserId: ids.member, section: "PROGRAMMEES", now: NOW });
      expect(noProgs.ok && noProgs.value.items).toHaveLength(0);
    });

    it("la tache differee notifie exactement une fois, meme executee deux fois", async () => {
      const r = await service.create({ ...base(), publishAt: at(60) });
      if (!r.ok) throw new Error("create");
      expect(await service.publishDue({ announcementId: r.value.id, now: at(59) })).toEqual({ notified: false });
      expect(await service.publishDue({ announcementId: r.value.id, now: at(60) })).toEqual({ notified: true });
      expect(await service.publishDue({ announcementId: r.value.id, now: at(61) })).toEqual({ notified: false });
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(1);
      const list = await service.list({ groupId, requestingUserId: ids.member, now: at(60) });
      expect(list.ok && list.value.items).toHaveLength(1);
    });

    it("retiree avant l'heure : rien n'est envoye", async () => {
      const r = await service.create({ ...base(), publishAt: at(60) });
      if (!r.ok) throw new Error("create");
      expect((await service.retire({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(10) })).ok).toBe(true);
      expect(await service.publishDue({ announcementId: r.value.id, now: at(60) })).toEqual({ notified: false });
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(0);
    });

    it("deja terminee a l'heure de la tache : rien n'est envoye", async () => {
      const r = await service.create({ ...base(), publishAt: at(60), endsAt: at(120) });
      if (!r.ok) throw new Error("create");
      expect(await service.publishDue({ announcementId: r.value.id, now: at(120) })).toEqual({ notified: false });
    });

    it("echec de planification : l'annonce existe et le filet periodique la publie", async () => {
      scheduler.fail = true;
      const r = await service.create({ ...base(), publishAt: at(60) });
      expect(r.ok).toBe(true);
      expect(await service.sweepDue({ now: at(30) })).toBe(0);
      expect(await service.sweepDue({ now: at(61) })).toBe(1);
      expect(await service.sweepDue({ now: at(62) })).toBe(0);
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(1);
    });

    it("publishAt == now : publiee tout de suite, non programmee", async () => {
      const r = await service.create({ ...base(), publishAt: NOW });
      expect(r.ok).toBe(true);
      expect(scheduler.scheduled).toHaveLength(0);
      expect(await notificationRepo.listForUser(ids.member)).toHaveLength(1);
    });

    it("reprogrammer une annonce programmee replanifie, modifier la date d'une annonce publiee est refuse", async () => {
      const r = await service.create({ ...base(), publishAt: at(60) });
      if (!r.ok) throw new Error("create");
      const moved = await service.update({ announcementId: r.value.id, requestingUserId: ids.admin, publishAt: at(120), now: NOW });
      expect(moved.ok).toBe(true);
      expect(scheduler.scheduled.at(-1)).toEqual({ announcementId: r.value.id, at: at(120) });
      // Une tache tardive a l'ancienne heure ne publie rien.
      expect(await service.publishDue({ announcementId: r.value.id, now: at(61) })).toEqual({ notified: false });

      const published = await service.create(base());
      if (!published.ok) throw new Error("create");
      expect(await service.update({ announcementId: published.value.id, requestingUserId: ids.admin, publishAt: at(500), now: NOW })).toMatchObject({
        ok: false,
        error: "INVALID_INPUT",
      });
    });
  });

  describe("statut, archives, retrait", () => {
    it("endsAt == now : archivee, absente de « a la une » mais presente dans les archives", async () => {
      const r = await service.create({ ...base(), endsAt: at(30) });
      if (!r.ok) throw new Error("create");
      const before = await service.listForUne({ groupId, requestingUserId: ids.member, now: at(29) });
      expect(before.ok && before.value).toHaveLength(1);
      const onBorder = await service.listForUne({ groupId, requestingUserId: ids.member, now: at(30) });
      expect(onBorder.ok && onBorder.value).toHaveLength(0);
      const current = await service.list({ groupId, requestingUserId: ids.member, now: at(30) });
      expect(current.ok && current.value.items).toHaveLength(0);
      const archives = await service.list({ groupId, requestingUserId: ids.member, section: "ARCHIVEES", now: at(30) });
      expect(archives.ok && archives.value.items.map((i) => i.status)).toEqual(["ARCHIVEE"]);
    });

    it("retiree : disparait des listes pour un membre, reste consultable par l'auteur et l'administrateur", async () => {
      const r = await service.create({ ...base(), requestingUserId: ids.mod });
      if (!r.ok) throw new Error("create");
      expect((await service.retire({ announcementId: r.value.id, requestingUserId: ids.mod, now: at(1) })).ok).toBe(true);
      const member = await service.get({ announcementId: r.value.id, requestingUserId: ids.member, now: at(2) });
      expect(member).toMatchObject({ ok: false, error: "NOT_FOUND" });
      const admin = await service.get({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(2) });
      expect(admin.ok && admin.value.status).toBe("RETIREE");
      const retirees = await service.list({ groupId, requestingUserId: ids.admin, section: "RETIREES", now: at(2) });
      expect(retirees.ok && retirees.value.items).toHaveLength(1);
      // Retirer deux fois : erreur typee, pas d'ecrasement.
      expect(await service.retire({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(3) })).toMatchObject({
        ok: false,
        error: "ALREADY_RETIRED",
      });
      expect(announcementRepo.announcements[0]!.retireeParUserId).toBe(ids.mod);
    });

    it("un moderateur retire l'annonce d'un administrateur, un membre simple ne retire rien", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      expect(await service.retire({ announcementId: r.value.id, requestingUserId: ids.member, now: at(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      expect((await service.retire({ announcementId: r.value.id, requestingUserId: ids.mod, now: at(1) })).ok).toBe(true);
    });

    it("retrait : evenement SSE home pour les membres", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      realtime.published.length = 0;
      await service.retire({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(1) });
      expect(realtime.published.filter((e) => e.kind === "home")).toHaveLength(1);
    });

    it("epingler / desepingler : idempotent, administrateur ou moderateur", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      const pin = await service.setPinned({ announcementId: r.value.id, requestingUserId: ids.mod, pinned: true, now: at(1) });
      expect(pin.ok && pin.value.epingleeAt).toEqual(at(1));
      const again = await service.setPinned({ announcementId: r.value.id, requestingUserId: ids.admin, pinned: true, now: at(5) });
      expect(again.ok && again.value.epingleeAt).toEqual(at(1));
      const unpin = await service.setPinned({ announcementId: r.value.id, requestingUserId: ids.admin, pinned: false, now: at(6) });
      expect(unpin.ok && unpin.value.epingleeAt).toBeNull();
      expect(await service.setPinned({ announcementId: r.value.id, requestingUserId: ids.member, pinned: true, now: at(7) })).toMatchObject({
        ok: false,
        error: "FORBIDDEN",
      });
    });
  });

  describe("modification", () => {
    it("l'auteur moderateur modifie la sienne, pas celle d'un autre ; l'administrateur modifie toutes", async () => {
      const mine = await service.create({ ...base(), requestingUserId: ids.mod });
      const theirs = await service.create(base());
      if (!mine.ok || !theirs.ok) throw new Error("create");
      const edit = await service.update({ announcementId: mine.value.id, requestingUserId: ids.mod, titre: "Nouveau titre", now: at(1) });
      expect(edit.ok && edit.value.titre).toBe("Nouveau titre");
      expect(await service.update({ announcementId: theirs.value.id, requestingUserId: ids.mod, titre: "Pirate", now: at(1) })).toMatchObject({
        ok: false,
        error: "FORBIDDEN",
      });
      expect((await service.update({ announcementId: mine.value.id, requestingUserId: ids.admin, texte: "Corrige", now: at(2) })).ok).toBe(true);
    });

    it("un moderateur ne peut pas elever une annonce au niveau Urgent, ni sans confirmation", async () => {
      const mine = await service.create({ ...base(), requestingUserId: ids.mod });
      if (!mine.ok) throw new Error("create");
      expect(await service.update({ announcementId: mine.value.id, requestingUserId: ids.mod, niveau: "URGENT", confirmeUrgent: true, now: at(1) })).toMatchObject({
        ok: false,
        error: "FORBIDDEN",
      });
      expect(await service.update({ announcementId: mine.value.id, requestingUserId: ids.admin, niveau: "URGENT", now: at(1) })).toMatchObject({
        ok: false,
        error: "URGENT_CONFIRMATION_REQUIRED",
      });
      expect((await service.update({ announcementId: mine.value.id, requestingUserId: ids.admin, niveau: "URGENT", confirmeUrgent: true, now: at(1) })).ok).toBe(true);
    });

    it("une annonce retiree ne se modifie plus ; validations rejouees ; fin supprimable", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      expect(await service.update({ announcementId: r.value.id, requestingUserId: ids.admin, titre: "", now: at(1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.update({ announcementId: r.value.id, requestingUserId: ids.admin, endsAt: NOW, now: at(1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      const noEnd = await service.update({ announcementId: r.value.id, requestingUserId: ids.admin, endsAt: null, now: at(1) });
      expect(noEnd.ok && noEnd.value.endsAt).toBeNull();
      await service.retire({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(2) });
      expect(await service.update({ announcementId: r.value.id, requestingUserId: ids.admin, titre: "Tard", now: at(3) })).toMatchObject({
        ok: false,
        error: "ALREADY_RETIRED",
      });
    });

    it("modifier une annonce d'un projet clos est refuse", async () => {
      const p = await projectRepo.createProject({ groupId, name: "Lac", createdByUserId: ids.admin });
      const r = await service.create({ ...base(), projectId: p.id });
      if (!r.ok) throw new Error("create");
      await projectRepo.closeProjectIfOpen(p.id, ids.admin, at(1));
      expect(await service.update({ announcementId: r.value.id, requestingUserId: ids.admin, titre: "Autre", now: at(2) })).toMatchObject({
        ok: false,
        error: "PROJECT_CLOSED",
      });
      // Retirer reste possible.
      expect((await service.retire({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(3) })).ok).toBe(true);
    });
  });

  describe("lecture : vues et confirmations", () => {
    it("la vue est enregistree une seule fois, jamais pour l'auteur", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      const id = r.value.id;
      expect(await service.recordView({ announcementId: id, requestingUserId: ids.member, now: at(1) })).toMatchObject({ ok: true, value: { recorded: true } });
      await service.recordView({ announcementId: id, requestingUserId: ids.member, now: at(2) });
      expect(await service.recordView({ announcementId: id, requestingUserId: ids.admin, now: at(3) })).toMatchObject({ ok: true, value: { recorded: false } });
      expect(announcementRepo.views).toHaveLength(1);
      expect(announcementRepo.views[0]!.vuLeAt).toEqual(at(1));
    });

    it("jamais de vue pour un non-membre ni un membre en attente", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      for (const who of [ids.outsider, ids.pending]) {
        expect(await service.recordView({ announcementId: r.value.id, requestingUserId: who, now: at(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      }
      expect(announcementRepo.views).toHaveLength(0);
    });

    it("« J'ai lu » est idempotent et l'action attendue disparait", async () => {
      const r = await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!r.ok) throw new Error("create");
      const id = r.value.id;
      realtime.published.length = 0;
      expect(await service.confirmRead({ announcementId: id, requestingUserId: ids.member, now: at(1) })).toMatchObject({ ok: true, value: { alreadyConfirmed: false } });
      expect(await service.confirmRead({ announcementId: id, requestingUserId: ids.member, now: at(2) })).toMatchObject({ ok: true, value: { alreadyConfirmed: true } });
      expect(announcementRepo.confirmations).toHaveLength(1);
      // Evenement SSE home : une seule fois, pour la seule personne qui confirme.
      const home = realtime.published.filter((e) => e.kind === "home");
      expect(home).toHaveLength(1);
      expect(home[0]!.targetUserIds).toEqual([ids.member]);
      const detail = await service.get({ announcementId: id, requestingUserId: ids.member, now: at(3) });
      expect(detail.ok && detail.value.confirmedByMe).toBe(true);
    });

    it("confirmer une annonce sans confirmation demandee, ou la sienne, est refuse", async () => {
      const info = await service.create(base());
      const imp = await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!info.ok || !imp.ok) throw new Error("create");
      expect(await service.confirmRead({ announcementId: info.value.id, requestingUserId: ids.member, now: at(1) })).toMatchObject({ ok: false, error: "NOT_REQUIRED" });
      expect(await service.confirmRead({ announcementId: imp.value.id, requestingUserId: ids.admin, now: at(1) })).toMatchObject({ ok: false, error: "NOT_REQUIRED" });
      expect(await service.confirmRead({ announcementId: imp.value.id, requestingUserId: ids.outsider, now: at(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    });

    it("auteur et moderateurs voient « Vu par X » et les non-confirmes ; un membre simple non", async () => {
      const r = await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!r.ok) throw new Error("create");
      const id = r.value.id;
      await service.recordView({ announcementId: id, requestingUserId: ids.member, now: at(1) });
      await service.recordView({ announcementId: id, requestingUserId: ids.other, now: at(1) });
      await service.confirmRead({ announcementId: id, requestingUserId: ids.member, now: at(2) });
      const readers = await service.readers({ announcementId: id, requestingUserId: ids.admin, now: at(3) });
      expect(readers.ok && readers.value).toMatchObject({ vuPar: 2, destinataires: 3, confirmes: 1 });
      expect(readers.ok && readers.value.nonConfirmes?.map((n) => n.nom)).toEqual(["mod", "other"]);
      expect((await service.readers({ announcementId: id, requestingUserId: ids.mod, now: at(3) })).ok).toBe(true);
      expect(await service.readers({ announcementId: id, requestingUserId: ids.member, now: at(3) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      const detail = await service.get({ announcementId: id, requestingUserId: ids.admin, now: at(3) });
      expect(detail.ok && detail.value.vuPar).toBe(2);
      const memberDetail = await service.get({ announcementId: id, requestingUserId: ids.member, now: at(3) });
      expect(memberDetail.ok && memberDetail.value.vuPar).toBeNull();
    });

    it("un auteur retrograde en membre simple ne voit plus « Vu par N » ni la liste des non-confirmes (SEC-m2)", async () => {
      const r = await service.create({ ...base(), requestingUserId: ids.mod, niveau: "IMPORTANT" });
      if (!r.ok) throw new Error("create");
      const id = r.value.id;
      await service.recordView({ announcementId: id, requestingUserId: ids.member, now: at(1) });
      const before = await service.get({ announcementId: id, requestingUserId: ids.mod, now: at(2) });
      expect(before.ok && before.value).toMatchObject({ isAuthor: true, canSeeReaders: true, vuPar: 1 });
      expect((await service.readers({ announcementId: id, requestingUserId: ids.mod, now: at(2) })).ok).toBe(true);

      groupRepo.memberships.find((m) => m.userId === ids.mod)!.role = "MEMBRE";
      const after = await service.get({ announcementId: id, requestingUserId: ids.mod, now: at(3) });
      expect(after.ok && after.value).toMatchObject({ isAuthor: true, canSeeReaders: false, vuPar: null, canEdit: false, canManage: false });
      expect(await service.readers({ announcementId: id, requestingUserId: ids.mod, now: at(3) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    });

    it("sans confirmation demandee : pas de liste de non-confirmes", async () => {
      const r = await service.create(base());
      if (!r.ok) throw new Error("create");
      const readers = await service.readers({ announcementId: r.value.id, requestingUserId: ids.admin, now: at(1) });
      expect(readers.ok && readers.value.nonConfirmes).toBeNull();
    });
  });

  describe("liste, filtres, recherche, pagination", () => {
    it("ordre : plus recente d'abord ; filtres projet et niveau ; recherche titre et texte", async () => {
      const p = await projectRepo.createProject({ groupId, name: "Lac", createdByUserId: ids.admin });
      await service.create({ ...base(), titre: "Repas des anciens", texte: "Salle des fetes", now: at(0) });
      await service.create({ ...base(), titre: "Nettoyage du lac", texte: "Gants fournis", projectId: p.id, niveau: "IMPORTANT", now: at(1) });
      await service.create({ ...base(), titre: "Alerte orages", texte: "Rivière", niveau: "URGENT", confirmeUrgent: true, now: at(2) });
      const all = await service.list({ groupId, requestingUserId: ids.member, now: at(5) });
      expect(all.ok && all.value.items.map((i) => i.announcement.titre)).toEqual(["Alerte orages", "Nettoyage du lac", "Repas des anciens"]);
      const byProject = await service.list({ groupId, requestingUserId: ids.member, projectId: p.id, now: at(5) });
      expect(byProject.ok && byProject.value.items.map((i) => i.announcement.titre)).toEqual(["Nettoyage du lac"]);
      expect(byProject.ok && byProject.value.items[0]!.projectName).toBe("Lac");
      const byLevel = await service.list({ groupId, requestingUserId: ids.member, niveau: "URGENT", now: at(5) });
      expect(byLevel.ok && byLevel.value.items).toHaveLength(1);
      const search = await service.list({ groupId, requestingUserId: ids.member, q: "FETES", now: at(5) });
      expect(search.ok && search.value.items.map((i) => i.announcement.titre)).toEqual(["Repas des anciens"]);
    });

    it("recherche avec jokers et quotes : traitee comme du texte", async () => {
      await service.create({ ...base(), titre: "Remise 50%", texte: "x" });
      await service.create({ ...base(), titre: "Autre", texte: "y" });
      const pct = await service.list({ groupId, requestingUserId: ids.member, q: "%", now: at(1) });
      expect(pct.ok && pct.value.items.map((i) => i.announcement.titre)).toEqual(["Remise 50%"]);
      const underscore = await service.list({ groupId, requestingUserId: ids.member, q: "_", now: at(1) });
      expect(underscore.ok && underscore.value.items).toHaveLength(0);
      const quote = await service.list({ groupId, requestingUserId: ids.member, q: "'; DROP TABLE announcements; --", now: at(1) });
      expect(quote.ok && quote.value.items).toHaveLength(0);
    });

    it("pagination bornee", async () => {
      for (let i = 0; i < 5; i++) await service.create({ ...base(), titre: `A${i}`, now: at(i) });
      const page = await service.list({ groupId, requestingUserId: ids.member, limit: 2, offset: 2, now: at(10) });
      expect(page.ok && page.value).toMatchObject({ total: 5, limit: 2, offset: 2 });
      expect(page.ok && page.value.items.map((i) => i.announcement.titre)).toEqual(["A2", "A1"]);
      const huge = await service.list({ groupId, requestingUserId: ids.member, limit: 9999, now: at(10) });
      expect(huge.ok && huge.value.limit).toBe(50);
      const negative = await service.list({ groupId, requestingUserId: ids.member, limit: -3, offset: -9, now: at(10) });
      expect(negative.ok && negative.value).toMatchObject({ limit: 1, offset: 0 });
    });

    it("aucune fuite : non-membre, membre en attente, autre groupe", async () => {
      await service.create(base());
      for (const who of [ids.outsider, ids.pending]) {
        expect(await service.list({ groupId, requestingUserId: who, now: at(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
        expect(await service.listForUne({ groupId, requestingUserId: who, now: at(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      }
      const otherGroup = await groupRepo.createGroup({ name: "Ailleurs" });
      await groupRepo.createMembership({ userId: ids.outsider, groupId: otherGroup.id, role: "MEMBRE", status: "ACTIF" });
      const stolen = await service.get({ announcementId: announcementRepo.announcements[0]!.id, requestingUserId: ids.outsider, now: at(1) });
      expect(stolen).toMatchObject({ ok: false, error: "FORBIDDEN" });
      const own = await service.list({ groupId: otherGroup.id, requestingUserId: ids.outsider, now: at(1) });
      expect(own.ok && own.value.items).toHaveLength(0);
      // Filtrer par un projet d'un autre groupe : 404.
      const foreign = await projectRepo.createProject({ groupId: otherGroup.id, name: "X", createdByUserId: ids.outsider });
      expect(await service.list({ groupId, requestingUserId: ids.member, projectId: foreign.id, now: at(1) })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    });

    it("recherche trop longue refusee", async () => {
      expect(await service.list({ groupId, requestingUserId: ids.member, q: "a".repeat(101), now: at(1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    });
  });

  describe("« A la une »", () => {
    it("au plus trois annonces : urgente, epinglee, importante, recente", async () => {
      const info = await service.create({ ...base(), titre: "info recente", now: at(0) });
      const pinned = await service.create({ ...base(), titre: "epinglee", now: at(-30) });
      await service.create({ ...base(), titre: "importante", niveau: "IMPORTANT", now: at(-20) });
      await service.create({ ...base(), titre: "urgente", niveau: "URGENT", confirmeUrgent: true, now: at(-90) });
      if (!info.ok || !pinned.ok) throw new Error("create");
      await service.setPinned({ announcementId: pinned.value.id, requestingUserId: ids.admin, pinned: true, now: at(1) });
      const une = await service.listForUne({ groupId, requestingUserId: ids.member, now: at(2) });
      expect(une.ok && une.value.map((i) => i.announcement.titre)).toEqual(["urgente", "epinglee", "importante"]);
    });

    it("vide quand rien n'est en cours", async () => {
      const une = await service.listForUne({ groupId, requestingUserId: ids.member, now: NOW });
      expect(une.ok && une.value).toEqual([]);
    });

    it("l'etat « confirme par moi » accompagne chaque annonce", async () => {
      const r = await service.create({ ...base(), niveau: "IMPORTANT" });
      if (!r.ok) throw new Error("create");
      await service.confirmRead({ announcementId: r.value.id, requestingUserId: ids.member, now: at(1) });
      const mine = await service.listForUne({ groupId, requestingUserId: ids.member, now: at(2) });
      const theirs = await service.listForUne({ groupId, requestingUserId: ids.other, now: at(2) });
      expect(mine.ok && mine.value[0]!.confirmedByMe).toBe(true);
      expect(theirs.ok && theirs.value[0]!.confirmedByMe).toBe(false);
    });
  });

  describe("parametres du groupe", () => {
    it("valeurs par defaut, compteur d'urgentes sur 30 jours reserve aux administrateurs", async () => {
      const s = await service.getSettings({ groupId, requestingUserId: ids.admin, now: NOW });
      expect(s.ok && s.value).toEqual({
        moderateursPeuventPublierUrgent: false,
        confirmationLectureParDefaut: { INFORMATION: false, IMPORTANT: true, URGENT: true },
        dureeParDefautJours: 14,
        urgentesSur30Jours: 0,
      });
      await service.create({ ...base(), niveau: "URGENT", confirmeUrgent: true, now: day(-40) });
      await service.create({ ...base(), niveau: "URGENT", confirmeUrgent: true, now: day(-29) });
      await service.create({ ...base(), niveau: "URGENT", confirmeUrgent: true, now: day(-1) });
      await service.create({ ...base(), niveau: "IMPORTANT", now: day(-1) });
      const later = await service.getSettings({ groupId, requestingUserId: ids.admin, now: NOW });
      expect(later.ok && later.value.urgentesSur30Jours).toBe(2);
      const asMember = await service.getSettings({ groupId, requestingUserId: ids.member, now: NOW });
      expect(asMember.ok && asMember.value.urgentesSur30Jours).toBeNull();
    });

    it("modifiables par un administrateur seulement ; durees invalides refusees", async () => {
      const patch = { annonceLectureInformation: true };
      expect(await service.updateSettings({ groupId, requestingUserId: ids.mod, patch, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      expect(await service.updateSettings({ groupId, requestingUserId: ids.member, patch, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      expect(await service.updateSettings({ groupId, requestingUserId: ids.outsider, patch, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      expect(await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { annonceDureeJours: 0 }, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { annonceDureeJours: 366 }, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      expect(await service.updateSettings({ groupId, requestingUserId: ids.admin, patch: { annonceDureeJours: 1.5 }, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
      const ok = await service.updateSettings({ groupId, requestingUserId: ids.admin, patch, now: NOW });
      expect(ok.ok && ok.value.confirmationLectureParDefaut.INFORMATION).toBe(true);
      const r = await service.create(base());
      expect(r.ok && r.value.readConfirmationRequired).toBe(true);
      const journal = await moderationRepo.listJournalForGroup(groupId);
      expect(journal.some((j) => j.type === "PARAMETRE_MODIFIE")).toBe(true);
    });
  });
});
