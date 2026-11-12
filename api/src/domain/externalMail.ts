import { neutralizeOutgoingText } from "./externalAccessLifecycle";
import { formatParisWhen } from "./parisTime";

/**
 * Tranche 12 : e-mail d'invitation d'une personne extérieure (texte + HTML échappé), et ports d'envoi.
 *
 * Contenu (R-1135) : qui invite, à quoi servent les données, comment les faire supprimer, comment ne plus jamais être sollicité.
 * Aucun autre contenu du groupe que l'élément. Aucun champ d'en-tête n'est construit à partir d'un texte non nettoyé.
 */

export interface ExternalMailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** En-têtes supplémentaires (List-Unsubscribe, List-Unsubscribe-Post). */
  headers?: Record<string, string>;
}

/** Envoi direct (dans le travailleur de la file, jamais pendant une requête). */
export interface ExternalMailSender {
  send(message: ExternalMailMessage): Promise<void>;
}

/** Tâches différées : envoi de l'e-mail d'une invitation, effacement 30 jours après la fin. */
export interface ExternalAccessSchedulerPort {
  enqueueMail(invitationId: string): Promise<void>;
  scheduleErase(invitationId: string, at: Date): Promise<void>;
}

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
}

/** Contrôles, séparateurs de ligne et caractères bidi / invisibles : remplacés par une espace dans un texte d'en-tête. */
const HEADER_UNSAFE = new RegExp("[" + ["\u0000-\u001f", "\u007f-\u009f", "\u2028\u2029", "\u200b-\u200f", "\u202a-\u202e", "\u2066-\u2069", "\ufeff"].join("") + "]+", "g");

/** Texte destiné à un en-tête (objet) : une seule ligne, sans contrôle, borné. */
export function headerText(value: string, max = 90): string {
  const flat = value.replace(HEADER_UNSAFE, " ").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export interface InvitationMailInput {
  targetType: "EVENEMENT" | "SONDAGE";
  /** Titre de l'événement ou question du sondage. */
  title: string;
  /** Événement : début. Sondage : fin. */
  when: Date;
  lieu?: string | null;
  groupName: string;
  /** Nom de la personne qui invite (facultatif : sinon le groupe seul). */
  inviterName: string | null;
  recipientName: string | null;
  anonymous: boolean;
  responseUrl: string;
  /** Page « ne plus m'écrire » (jeton d'opposition dédié, sans durée). */
  optOutUrl: string;
  /** Adresse de désinscription en un clic (POST) annoncée dans List-Unsubscribe. */
  unsubscribeUrl: string;
  /** Page de confirmation « Supprimer mes données » (valable même après la fin de l'élément). */
  eraseUrl: string;
}

export function renderInvitationEmail(raw: InvitationMailInput): { subject: string; text: string; html: string; headers: Record<string, string> } {
  // Tout texte libre inséré dans un message envoyé à un inconnu perd ses liens et ses adresses (anti-hameçonnage, anti-publicité).
  const input: InvitationMailInput = {
    ...raw,
    title: neutralizeOutgoingText(raw.title),
    lieu: raw.lieu ? neutralizeOutgoingText(raw.lieu) : raw.lieu,
    groupName: neutralizeOutgoingText(raw.groupName),
    inviterName: raw.inviterName ? neutralizeOutgoingText(raw.inviterName) : raw.inviterName,
    recipientName: raw.recipientName ? neutralizeOutgoingText(raw.recipientName) : raw.recipientName,
  };
  const isEvent = input.targetType === "EVENEMENT";
  const who = input.inviterName ? `${input.inviterName} (groupe « ${input.groupName} »)` : `le groupe « ${input.groupName} »`;
  const hello = input.recipientName ? `Bonjour ${input.recipientName},` : "Bonjour,";
  const what = isEvent ? `à l'événement « ${input.title} »` : `à répondre au sondage « ${input.title} »`;
  const when = isEvent ? `Date : ${formatParisWhen(input.when)}${input.lieu ? `\nLieu : ${input.lieu}` : ""}` : `Réponses possibles jusqu'au ${formatParisWhen(input.when)}.`;
  const subject = headerText(isEvent ? `Invitation : ${input.title}` : `Votre avis est demandé : ${input.title}`);
  const dataUse = isEvent
    ? "Votre adresse e-mail, le nom éventuellement indiqué et votre réponse servent uniquement à organiser cet événement. Ils sont visibles des organisateurs du groupe."
    : input.anonymous
      ? "Votre adresse e-mail et le nom éventuellement indiqué servent uniquement à vous envoyer cette invitation. Le sondage est anonyme : votre réponse est chiffrée par le serveur puis mise sous scellé à la fin du sondage, sans lien avec votre adresse (les organisateurs du groupe n'y ont pas accès)."
      : "Votre adresse e-mail, le nom éventuellement indiqué et votre réponse servent uniquement à recueillir l'avis du groupe. Ils sont visibles des organisateurs du groupe (le sondage est nominatif).";
  const erase = "Ces données sont supprimées 30 jours après la fin (seuls les totaux sont conservés). Vous pouvez les faire supprimer tout de suite (« Supprimer mes données »), même après la fin :";
  const optOut = "Pour ne plus jamais recevoir d'invitation de Laccord à cette adresse :";
  const noAccount = "Aucun compte n'est nécessaire. Vous pouvez modifier votre réponse avec le même lien tant que l'invitation est ouverte.";
  const ignore = "Si vous ne connaissez pas cette personne, vous pouvez ignorer ce message ou utiliser les liens ci-dessus pour faire effacer vos données.";

  const text = [
    hello,
    "",
    `${who} vous invite ${what}.`,
    when,
    "",
    "Répondre (sans compte) :",
    input.responseUrl,
    "",
    noAccount,
    "",
    `À quoi servent vos données : ${dataUse}`,
    erase,
    input.eraseUrl,
    "",
    optOut,
    input.optOutUrl,
    "",
    ignore,
  ].join("\n");

  const e = escapeHtml;
  const html = [
    `<p>${e(hello)}</p>`,
    `<p><strong>${e(who)}</strong> vous invite ${e(what)}.</p>`,
    `<p>${e(when).replace(/\n/g, "<br>")}</p>`,
    `<p><a href="${e(input.responseUrl)}">Répondre (sans compte)</a></p>`,
    `<p>${e(noAccount)}</p>`,
    `<p><strong>À quoi servent vos données :</strong> ${e(dataUse)}</p>`,
    `<p>${e(erase)} <a href="${e(input.eraseUrl)}">supprimer mes données</a></p>`,
    `<p>${e(optOut)} <a href="${e(input.optOutUrl)}">ne plus jamais m'écrire</a></p>`,
    `<p style="color:#555;font-size:0.9em">${e(ignore)}</p>`,
  ].join("\n");

  // Signal standard de désinscription (RFC 2369 / RFC 8058) : délivrabilité, et un clic suffit dans les clients de messagerie.
  const headers = { "List-Unsubscribe": `<${input.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  return { subject, text, html, headers };
}

/**
 * Erreur d'envoi NEUTRE (SEC-D). Un transport SMTP met l'adresse du destinataire dans `message`, `response` et la pile de son erreur ;
 * pg-boss stocke l'erreur d'une tâche (`pgboss.job.output`, hors périmètre de l'effacement à J+30) et le balayage la journalise. On ne
 * laisse donc JAMAIS passer l'erreur d'origine : seul un code (réponse SMTP numérique, ou code système comme ECONNECTION) est conservé.
 */
export function neutralMailError(err: unknown): Error {
  let code = "UNKNOWN";
  if (typeof err === "object" && err !== null) {
    const { responseCode, code: raw } = err as { responseCode?: unknown; code?: unknown };
    if (typeof responseCode === "number" && Number.isInteger(responseCode) && responseCode >= 100 && responseCode <= 599) code = String(responseCode);
    else if (typeof raw === "string" && /^[A-Z0-9_]{2,24}$/.test(raw)) code = raw;
  }
  return new Error(`MAIL_SEND_FAILED:${code}`);
}
