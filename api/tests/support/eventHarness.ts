import { createEventNotifier, type EventNotifier } from "../../src/domain/eventNotifier";
import type { EventSchedulerPort } from "../../src/domain/eventSchedulerPort";
import { createEventService, type EventService } from "../../src/domain/eventService";
import { createHomeInvalidator } from "../../src/domain/homeInvalidation";
import { createNotificationService } from "../../src/domain/notificationService";
import type { MembershipRole } from "../../src/domain/types";
import { MemoryAuthRepo } from "./memoryAuthRepo";
import { MemoryEventRepo } from "./memoryEventRepo";
import { MemoryGroupRepo } from "./memoryGroupRepo";
import { MemoryModerationRepo } from "./memoryModerationRepo";
import { MemoryNotificationMail } from "./memoryNotificationMail";
import { MemoryNotificationRepo } from "./memoryNotificationRepo";
import { MemoryProjectRepo } from "./memoryProjectRepo";
import { MemoryRealtime } from "./memoryRealtime";

export class FakeEventScheduler implements EventSchedulerPort {
  reminders: Array<{ eventId: string; at: Date }> = [];
  notices: Array<{ eventId: string; at: Date }> = [];
  fail = false;
  async scheduleReminder(input: { eventId: string; at: Date }): Promise<void> {
    if (this.fail) throw new Error("boss down");
    this.reminders.push(input);
  }
  async scheduleNotice(input: { eventId: string; at: Date }): Promise<void> {
    if (this.fail) throw new Error("boss down");
    this.notices.push(input);
  }
}

export type EventUserKey = "admin" | "mod" | "member" | "other" | "third" | "outsider" | "pending";

/** Pile complète des événements sur des dépôts en mémoire (service, notifier, notifications, e-mail, temps réel). */
export async function buildEventHarness() {
  const moderationRepo = new MemoryModerationRepo();
  const groupRepo = new MemoryGroupRepo({ sanctions: moderationRepo.sanctions });
  const projectRepo = new MemoryProjectRepo();
  const eventRepo = new MemoryEventRepo();
  const authRepo = new MemoryAuthRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();
  const scheduler = new FakeEventScheduler();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const notifier: EventNotifier = createEventNotifier({ groupRepo, eventRepo, notificationService, homeInvalidator, scheduler, moderationRepo });
  const service: EventService = createEventService({ groupRepo, projectRepo, eventRepo, authRepo, notifier, homeInvalidator, moderationRepo, webBaseUrl: "http://localhost:3000" });

  const groupId = (await groupRepo.createGroup({ name: "Village" })).id;
  eventRepo.isActiveMember = async (g, u) => groupRepo.memberships.some((m) => m.groupId === g && m.userId === u && m.status === "ACTIF");
  const ids = {} as Record<EventUserKey, string>;
  async function addUser(key: EventUserKey, role: MembershipRole | null, status: "ACTIF" | "EN_ATTENTE" = "ACTIF", group = groupId) {
    const user = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    ids[key] = user.id;
    if (role) await groupRepo.createMembership({ userId: user.id, groupId: group, role, status });
    return user.id;
  }
  await addUser("admin", "ADMINISTRATEUR");
  await addUser("mod", "MODERATEUR");
  await addUser("member", "MEMBRE");
  await addUser("other", "MEMBRE");
  await addUser("third", "MEMBRE");
  await addUser("pending", "MEMBRE", "EN_ATTENTE");
  await addUser("outsider", null);

  return { groupId, ids, addUser, groupRepo, projectRepo, eventRepo, authRepo, notificationRepo, mail, realtime, scheduler, notificationService, notifier, service, moderationRepo };
}

export type EventHarness = Awaited<ReturnType<typeof buildEventHarness>>;
