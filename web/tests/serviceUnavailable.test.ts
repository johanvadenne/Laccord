import { beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.fn();
const unread = vi.fn();
vi.mock("$lib/server/api", () => ({
  api: { me: (...a: unknown[]) => me(...a), getUnreadNotificationCount: (...a: unknown[]) => unread(...a) },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { isNetworkError, SERVICE_UNAVAILABLE_MESSAGE } from "../src/lib/server/networkError";
import { load } from "../src/routes/+layout.server";
import { handleError } from "../src/hooks.server";

function fetchFailed(code: string): TypeError {
  const err = new TypeError("fetch failed");
  (err as TypeError & { cause?: unknown }).cause = Object.assign(new Error(code), { code });
  return err;
}

const layoutEvent = (routeId: string) => ({ route: { id: routeId } }) as never;

beforeEach(() => {
  me.mockReset();
  unread.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("isNetworkError", () => {
  it("reconnait fetch failed / ECONNREFUSED / timeout / abort", () => {
    expect(isNetworkError(fetchFailed("ECONNREFUSED"))).toBe(true);
    expect(isNetworkError(new TypeError("fetch failed"))).toBe(true);
    expect(isNetworkError(new DOMException("The operation timed out.", "TimeoutError"))).toBe(true);
    expect(isNetworkError(new DOMException("aborted", "AbortError"))).toBe(true);
    expect(isNetworkError(fetchFailed("ECONNRESET"))).toBe(true);
  });
  it("ne confond pas avec une erreur de l'API ou un bug", () => {
    expect(isNetworkError(new ApiError(500, { error: "X", message: "m" }))).toBe(false);
    expect(isNetworkError(new Error("boom"))).toBe(false);
    expect(isNetworkError(undefined)).toBe(false);
  });
});

describe("+layout.server — API injoignable", () => {
  it("sur une page ordinaire : erreur 503 francaise (jamais une 500 brute)", async () => {
    me.mockRejectedValue(fetchFailed("ECONNREFUSED"));
    await expect(load(layoutEvent("/projets/[projectId]"))).rejects.toMatchObject({
      status: 503,
      body: { message: SERVICE_UNAVAILABLE_MESSAGE },
    });
  });

  it("sur l'accueil : renvoie apiDown pour que la page atteigne son etat d'erreur « Réessayer »", async () => {
    me.mockRejectedValue(fetchFailed("ECONNREFUSED"));
    const data = await load(layoutEvent("/groupes"));
    expect(data).toMatchObject({ user: null, unreadCount: 0, apiDown: true });
  });

  it("401 : visiteur anonyme, pas une panne", async () => {
    me.mockRejectedValue(new ApiError(401, { error: "UNAUTHENTICATED", message: "x" }));
    expect(await load(layoutEvent("/groupes"))).toMatchObject({ user: null, apiDown: false });
  });

  it("autre erreur inattendue : relancee telle quelle", async () => {
    me.mockRejectedValue(new Error("bug"));
    await expect(load(layoutEvent("/groupes"))).rejects.toThrow("bug");
  });

  it("nominal", async () => {
    me.mockResolvedValue({ id: "u", email: "e", name: "N" });
    unread.mockResolvedValue({ unreadCount: 3 });
    expect(await load(layoutEvent("/groupes"))).toMatchObject({ unreadCount: 3, apiDown: false });
  });
});

describe("handleError", () => {
  it("une erreur reseau survenue ailleurs (action, route) donne le message de service indisponible", async () => {
    const result = await handleError({ error: fetchFailed("ECONNREFUSED"), event: {} as never, status: 500, message: "Internal Error" });
    expect(result).toMatchObject({ message: SERVICE_UNAVAILABLE_MESSAGE, unavailable: true });
  });
  it("une autre erreur garde le message par defaut", async () => {
    const result = await handleError({ error: new Error("x"), event: {} as never, status: 500, message: "Internal Error" });
    expect(result).toBeUndefined();
  });
});
