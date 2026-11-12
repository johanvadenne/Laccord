import type { MailPort } from "../../src/domain/mailPort";

export class MemoryMail implements MailPort {
  sent: Array<{ to: string; code: string; linkUrl: string; invitedGroupName?: string | null }> = [];

  async enqueue(message: {
    to: string;
    code: string;
    linkUrl: string;
    invitedGroupName?: string | null;
  }): Promise<void> {
    this.sent.push(message);
  }
}
