import type { Cookies } from "@sveltejs/kit";

/**
 * Adresse e-mail en cours de connexion, retenue entre « Recevoir mon code » et la saisie du code : un cookie court, httpOnly, limité au
 * chemin /connexion. L'adresse n'apparaît donc plus dans l'adresse de la page (historique, journaux d'accès, Referer). Jamais de code ici.
 */
export const LOGIN_EMAIL_COOKIE = "laccord_login_email";
const MAX_AGE_SECONDS = 15 * 60;
const MAX_LENGTH = 254;

export function rememberLoginEmail(cookies: Pick<Cookies, "set">, email: string, secure: boolean): void {
  if (email.length === 0 || email.length > MAX_LENGTH) return;
  cookies.set(LOGIN_EMAIL_COOKIE, email, { path: "/connexion", httpOnly: true, sameSite: "lax", secure, maxAge: MAX_AGE_SECONDS });
}

export function readLoginEmail(cookies: Pick<Cookies, "get">): string | null {
  const value = cookies.get(LOGIN_EMAIL_COOKIE);
  return value && value.length <= MAX_LENGTH && value.includes("@") ? value : null;
}

export function forgetLoginEmail(cookies: Pick<Cookies, "delete">): void {
  cookies.delete(LOGIN_EMAIL_COOKIE, { path: "/connexion" });
}
