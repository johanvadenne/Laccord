import type { NotificationMailPort } from "../../src/domain/notificationMailPort";

export class MemoryNotificationMail implements NotificationMailPort {
  sent: Array<{ to: string; subject: string; text: string; html: string }> = [];

  async send(message: { to: string; subject: string; text: string; html: string }): Promise<void> {
    this.sent.push(message);
  }

  async enqueue(message: { to: string; subject: string; text: string; html: string }): Promise<void> {
    this.sent.push(message);
  }
}
