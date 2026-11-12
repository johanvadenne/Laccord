import type { Cookies } from "@sveltejs/kit";

/**
 * Destination à retrouver après la connexion, sans paramètre d'URL libre (aucune redirection ouverte) : un cookie court, httpOnly,
 * qui ne peut contenir QUE l'une des destinations connues (liste blanche stricte). Utilisé par « Rejoindre le groupe dans
 * l'application » depuis un lien public : /p/<jeton>/rejoindre.
 */
export const NEXT_COOKIE = "laccord_next";
const NEXT_MAX_AGE_SECONDS = 30 * 60;
const ALLOWED = /^\/p\/[A-Za-z0-9_-]{43}\/rejoindre$/;

export function isAllowedNext(path: unknown): path is string {
  return typeof path === "string" && ALLOWED.test(path);
}

export function rememberNext(cookies: Pick<Cookies, "set">, path: string, secure: boolean): void {
  if (!isAllowedNext(path)) return;
  cookies.set(NEXT_COOKIE, path, { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: NEXT_MAX_AGE_SECONDS });
}

/** Lit la destination mémorisée SANS la consommer (`null` si absente ou hors liste blanche). */
export function peekNext(cookies: Pick<Cookies, "get">): string | null {
  const value = cookies.get(NEXT_COOKIE);
  return isAllowedNext(value) ? value : null;
}

/** Lit la destination mémorisée et l'efface (usage unique). */
export function takeNext(cookies: Pick<Cookies, "get" | "delete">): string | null {
  const value = peekNext(cookies);
  if (cookies.get(NEXT_COOKIE) !== undefined) cookies.delete(NEXT_COOKIE, { path: "/" });
  return value;
}
