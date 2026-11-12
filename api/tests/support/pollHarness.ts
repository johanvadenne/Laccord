import { createHomeInvalidator } from "../../src/domain/homeInvalidation";
import { createPollNotifier, type PollNotifier } from "../../src/domain/pollNotifier";
import { createPollService, type PollService } from "../../src/domain/pollService";
import type { PollSchedulerPort } from "../../src/domain/pollSchedulerPort";
import type { PollDeliveryStage } from "../../src/domain/repositories";
import { createSujetService } from "../../src/domain/sujetService";
import { buildEventHarness } from "./eventHarness";
import { MemoryPollRepo } from "./memoryPollRepo";
import { MemorySujetRepo } from "./memorySujetRepo";

export class FakePollScheduler implements PollSchedulerPort {
  jobs: Array<{ pollId: string; stage: PollDeliveryStage; at: Date }> = [];
  fail = false;
  async scheduleDelivery(input: { pollId: string; stage: PollDeliveryStage; at: Date }): Promise<void> {
    if (this.fail) throw new Error("boss down");
    this.jobs.push(input);
  }
}

export const T0 = new Date("2026-10-20T10:00:00.000Z");
export const hours = (n: number, from: Date = T0) => new Date(from.getTime() + n * 3_600_000);
export const days = (n: number, from: Date = T0) => new Date(from.getTime() + n * 86_400_000);

/** Pile complète des sondages sur des dépôts en mémoire, au-dessus de la pile des événements (membres, notifications, e-mail, temps réel). */
export async function buildPollHarness(options: { resultsCacheMs?: number } = {}) {
  const base = await buildEventHarness();
  // Les membres du décor sont là depuis toujours : la date d'adhésion borne les destinataires des résultats.
  for (const m of base.groupRepo.memberships) m.createdAt = new Date(0);
  const pollRepo = new MemoryPollRepo();
  const scheduler = new FakePollScheduler();
  const homeInvalidator = createHomeInvalidator({ groupRepo: base.groupRepo, realtime: base.realtime });
  const sujetRepo = new MemorySujetRepo({ projectRepo: base.projectRepo });
  const sujetService = createSujetService({ groupRepo: base.groupRepo, projectRepo: base.projectRepo, sujetRepo, homeInvalidator });
  const notifier: PollNotifier = createPollNotifier({
    groupRepo: base.groupRepo,
    pollRepo,
    notificationService: base.notificationService,
    scheduler,
    moderationRepo: base.moderationRepo,
    homeInvalidator,
  });
  const service: PollService = createPollService({
    groupRepo: base.groupRepo,
    projectRepo: base.projectRepo,
    pollRepo,
    authRepo: base.authRepo,
    notifier,
    homeInvalidator,
    sujetService,
    eventService: base.service,
    
    resultsCacheMs: options.resultsCacheMs,
  });
  return { ...base, pollRepo, scheduler, sujetRepo, sujetService, pollNotifier: notifier, pollService: service };
}

export type PollHarness = Awaited<ReturnType<typeof buildPollHarness>>;
