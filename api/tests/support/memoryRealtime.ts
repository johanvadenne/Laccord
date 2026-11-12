import type { RealtimeEvent, RealtimePort } from "../../src/domain/realtimePort";

export class MemoryRealtime implements RealtimePort {
  published: RealtimeEvent[] = [];

  async publish(event: RealtimeEvent): Promise<void> {
    this.published.push(event);
  }
}
