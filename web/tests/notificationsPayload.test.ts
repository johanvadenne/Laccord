import { describe, expect, it } from "vitest";
import { parseContributionPayload, parseNotificationPayload } from "../src/lib/notificationsStream";

describe("validation du payload SSE", () => {
  it("notification : accepte un entier >= 0, en objet ou en JSON", () => {
    expect(parseNotificationPayload('{"unreadCount":3}')).toEqual({ unreadCount: 3 });
    expect(parseNotificationPayload({ unreadCount: 0 })).toEqual({ unreadCount: 0 });
  });
  it("notification : ignore tout le reste (jamais « undefined » ni « NaN » sur la cloche)", () => {
    for (const bad of ["pas du json", "null", "[]", "{}", '{"unreadCount":"3"}', '{"unreadCount":-1}', '{"unreadCount":1.5}', '{"unreadCount":null}', '{"unreadCount":99999999}', 42, null, undefined]) {
      expect(parseNotificationPayload(bad), String(bad)).toBeNull();
    }
    expect(parseNotificationPayload({ unreadCount: Number.NaN })).toBeNull();
    expect(parseNotificationPayload({ unreadCount: Number.POSITIVE_INFINITY })).toBeNull();
  });
  it("contribution : deux identifiants non vides et bornés", () => {
    expect(parseContributionPayload('{"groupId":"g1","sujetId":"s1"}')).toEqual({ groupId: "g1", sujetId: "s1" });
    for (const bad of ['{"groupId":"g1"}', '{"groupId":"","sujetId":"s"}', '{"groupId":1,"sujetId":"s"}', "x", "null", `{"groupId":"${"a".repeat(200)}","sujetId":"s"}`]) {
      expect(parseContributionPayload(bad), bad).toBeNull();
    }
  });
});
