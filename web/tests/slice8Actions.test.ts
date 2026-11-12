import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SEC-1 : les identifiants reçus d'un formulaire ou d'une URL sont validés
 * (/^[A-Za-z0-9_-]{1,64}$/) AVANT tout appel à l'API ; un identifiant hostile
 * (`../projects/x/close#`) est refusé en 400 et n'atteint jamais le client API.
 */
const calls: string[] = [];
vi.mock("$lib/server/api", () => {
  const record = (name: string) => async (...args: unknown[]) => {
    calls.push(`${name}:${args.slice(1).join("|")}`);
    return { unreadCount: 0 };
  };
  const names = [
    "markAllNotificationsRead",
    "getUnreadNotificationCount",
    "pinGroup",
    "unpinGroup",
    "moveGroup",
    "cancelMembershipRequest",
    "acknowledgeRefusal",
    "validateMembership",
    "refuseMembership",
  ];
  return { api: Object.fromEntries(names.map((n) => [n, record(n)])) };
});

import { actions as homeActions } from "../src/routes/groupes/+page.server";
import { actions as groupActions } from "../src/routes/groupes/[id]/+page.server";
import { actions as membresActions } from "../src/routes/groupes/[id]/membres/+page.server";
import { POST as luPost } from "../src/routes/groupes/[id]/lu/+server";

const HOSTILE = ["../projects/x/close#", "a/b", "a?b=c", "", " ", "x".repeat(65), "é"];

function eventWith(fields: Record<string, string>, params: Record<string, string> = { id: "g1" }) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return {
    request: new Request("http://localhost/x", { method: "POST", body }),
    params,
    cookies: {},
    locals: {},
  } as never;
}

beforeEach(() => {
  calls.length = 0;
});

describe("accueil : actions groupe", () => {
  for (const name of ["lire", "epingler", "desepingler", "monter", "descendre", "annuler", "acquitter"] as const) {
    it(`${name} : un groupId hostile est refusé en 400 sans appel à l'API ; un identifiant valide passe`, async () => {
      for (const bad of HOSTILE) {
        const result = (await homeActions[name]!(eventWith({ groupId: bad }))) as { status?: number };
        expect(result.status, `groupId=${JSON.stringify(bad)}`).toBe(400);
      }
      expect(calls).toEqual([]);
      const ok = (await homeActions[name]!(eventWith({ groupId: "ckx1_Z-9" }))) as { status?: number };
      expect(ok.status).toBeUndefined();
      expect(calls.length).toBeGreaterThan(0);
    });
  }
});

describe("page du groupe et membres : membershipId", () => {
  it("valider/refuser refusent un membershipId hostile", async () => {
    for (const bad of HOSTILE) {
      for (const action of [groupActions.valider, groupActions.refuser, membresActions.validate, membresActions.refuse]) {
        const result = (await action!(eventWith({ membershipId: bad }))) as { status?: number };
        expect(result.status, JSON.stringify(bad)).toBe(400);
      }
    }
    expect(calls).toEqual([]);
  });

  it("un membershipId valide passe", async () => {
    await groupActions.valider!(eventWith({ membershipId: "m-1" }));
    expect(calls).toEqual(["validateMembership:g1|m-1"]);
  });
});

describe("POST /groupes/[id]/lu", () => {
  it("refuse un identifiant de groupe hostile (400) sans appeler l'API", async () => {
    const event = { params: { id: "../projects/x/close#" }, request: new Request("http://localhost/x", { method: "POST" }), cookies: {}, locals: {} } as never;
    const res = await luPost(event);
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });
});
