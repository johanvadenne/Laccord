import { describe, expect, it, vi } from "vitest";
import { PURGE_SESSIONS_QUEUE, registerSessionWorkers } from "../src/lib/sessionQueue";

describe("purge planifiee des sessions", () => {
  it("enregistre un travailleur et une planification quotidienne ; le travailleur purge avec l'horloge du bord", async () => {
    const handlers: Array<() => Promise<void>> = [];
    const boss = { work: vi.fn(async (_q: string, h: () => Promise<void>) => void handlers.push(h)), schedule: vi.fn(async () => undefined) };
    const purge = vi.fn(async (_now: Date) => 3);
    await registerSessionWorkers(boss as never, { purgeStale: purge });
    expect(boss.schedule).toHaveBeenCalledWith(PURGE_SESSIONS_QUEUE, "17 3 * * *");
    await handlers[0]!();
    expect(purge).toHaveBeenCalledTimes(1);
    expect(purge.mock.calls[0]![0]).toBeInstanceOf(Date);
  });
  it("planification coupee (cron null) : rien n'est enregistre", async () => {
    const boss = { work: vi.fn(), schedule: vi.fn() };
    await registerSessionWorkers(boss as never, { purgeStale: async () => 0 }, { cron: null });
    expect(boss.work).not.toHaveBeenCalled();
  });
});
