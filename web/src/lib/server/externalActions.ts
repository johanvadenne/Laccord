import { fail, type RequestEvent } from "@sveltejs/kit";
import { api } from "./api";
import { ApiError } from "./apiClient";
import { isValidId } from "./apiPath";
import { fromLocalInput } from "$lib/announcements";

/**
 * Actions communes des pages « Partage / Invités » (annonce, événement, sondage) : création et désactivation d'un lien public,
 * invitation, renvoi et révocation d'une personne extérieure. Les identifiants sont vérifiés au DÉBUT de chaque action ; les droits
 * sont décidés par l'API (administrateur, modérateur ou organisateur de l'événement).
 */
type Event = Pick<RequestEvent, "request" | "cookies">;
type Scope = "liens" | "invites";

const INVALID = "Adresse invalide : cet élément est introuvable.";

function failFrom(err: unknown, scope: Scope, keep: Record<string, string> = {}) {
  if (err instanceof ApiError) {
    // Une panne de l'API (5xx) n'est pas une erreur de saisie : elle remonte (page d'erreur de service), jamais déguisée en 400.
    if (err.status >= 500) throw err;
    const status = err.status === 403 || err.status === 404 || err.status === 409 || err.status === 429 ? err.status : 400;
    return fail(status, { scope, error: err.message, ...keep });
  }
  throw err;
}

export async function createLinkAction(event: Event & { request: Request }, cible: "ANNONCE" | "EVENEMENT", targetId: string) {
  if (!isValidId(targetId)) return fail(400, { scope: "liens" as const, error: INVALID });
  const form = await event.request.formData();
  const raw = form.get("echeance");
  const day = typeof raw === "string" ? raw.trim() : "";
  let expiresAt: string | null = null;
  if (day !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return fail(400, { scope: "liens" as const, error: "La date d'expiration n'est pas valide." });
    // Fin de la journée choisie, heure de Paris.
    expiresAt = fromLocalInput(`${day}T23:59`);
    if (expiresAt === null) return fail(400, { scope: "liens" as const, error: "La date d'expiration n'existe pas." });
  }
  try {
    const created = await api.createPublicLink(event, { cible, cibleId: targetId, expiresAt });
    return { scope: "liens" as const, message: "Lien public créé. Copiez-le maintenant : il ne sera plus affiché.", created: { url: created.url } };
  } catch (err) {
    return failFrom(err, "liens");
  }
}

export async function disableLinkAction(event: Event) {
  const form = await event.request.formData();
  const linkId = form.get("linkId");
  if (!isValidId(linkId)) return fail(400, { scope: "liens" as const, error: INVALID });
  try {
    await api.disablePublicLink(event, linkId);
    return { scope: "liens" as const, message: "Le lien public est désactivé : il répond désormais comme un lien inconnu." };
  } catch (err) {
    return failFrom(err, "liens");
  }
}

export async function inviteAction(event: Event, cible: "EVENEMENT" | "SONDAGE", targetId: string) {
  if (!isValidId(targetId)) return fail(400, { scope: "invites" as const, error: INVALID });
  const form = await event.request.formData();
  const email = typeof form.get("email") === "string" ? String(form.get("email")).trim() : "";
  const nom = typeof form.get("nom") === "string" ? String(form.get("nom")).trim() : "";
  const keep = { email, nom };
  if (email === "") return fail(400, { scope: "invites" as const, error: "L'adresse e-mail est obligatoire.", ...keep });
  if (email.length > 254 || !email.includes("@")) return fail(400, { scope: "invites" as const, error: "L'adresse e-mail n'est pas valide.", ...keep });
  try {
    await api.inviteExternal(event, { cible, cibleId: targetId, email, nom: nom === "" ? null : nom });
    return { scope: "invites" as const, message: "Invitation créée : l'e-mail part dans un instant." };
  } catch (err) {
    return failFrom(err, "invites", keep);
  }
}

export async function invitationAction(event: Event, kind: "renvoyer" | "revoquer") {
  const form = await event.request.formData();
  const invitationId = form.get("invitationId");
  if (!isValidId(invitationId)) return fail(400, { scope: "invites" as const, error: INVALID });
  try {
    if (kind === "renvoyer") {
      await api.resendExternalInvitation(event, invitationId);
      return { scope: "invites" as const, message: "Invitation renvoyée : l'ancien lien ne fonctionne plus, un nouvel e-mail part dans un instant." };
    }
    await api.revokeExternalInvitation(event, invitationId);
    return { scope: "invites" as const, message: "Invitation révoquée : le lien ne fonctionne plus et l'adresse est effacée." };
  } catch (err) {
    return failFrom(err, "invites");
  }
}
