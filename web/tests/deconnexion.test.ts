import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../src/routes/deconnexion/+server";

afterEach(() => vi.restoreAllMocks());

function event() {
  const deleted: string[] = [];
  return {
    ev: {
      request: new Request("http://localhost/deconnexion", { method: "POST", headers: { cookie: "laccord_session=s1.abc.sig" } }),
      cookies: { set: () => undefined, delete: (n: string) => deleted.push(n), get: () => undefined, getAll: () => [] },
    },
    deleted,
  };
}

async function redirectOf(fn: () => unknown) {
  try {
    await fn();
  } catch (e) {
    return e as { status: number; location: string };
  }
  return null;
}

describe("/deconnexion", () => {
  it("API injoignable : le cookie local est quand meme efface et la personne est renvoyee vers la connexion", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));
    const { ev, deleted } = event();
    const r = await redirectOf(() => POST(ev as never));
    expect(r).toMatchObject({ status: 303, location: "/connexion" });
    expect(deleted).toContain("laccord_session");
  });

  it("API disponible : meme resultat", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const { ev, deleted } = event();
    expect(await redirectOf(() => POST(ev as never))).toMatchObject({ status: 303, location: "/connexion" });
    expect(deleted).toContain("laccord_session");
  });
});
