import { formatParisWhen } from "./parisTime";

/**
 * E-mails du compte (tranche 15). Rendu pur : texte brut + HTML echappe. Aucun de ces messages ne contient d'adresse IP ni d'agent brut ;
 * le code de confirmation n'apparait que dans le message envoye a la NOUVELLE adresse.
 */
export interface AccountMail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Une seule ligne, sans caractere de controle ni separateur de ligne : jamais d'injection d'en-tete par un nom ou un libelle. */
export function oneLine(value: string): string {
  let out = "";
  for (const ch of value) {
    const c = ch.codePointAt(0) ?? 0;
    out += c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 ? " " : ch;
  }
  return out.replace(/ {2,}/g, " ").trim();
}

function wrap(subject: string, paragraphs: string[]): AccountMail {
  return {
    subject,
    text: paragraphs.join("\n\n"),
    html: paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join(""),
  };
}

/** Maquille une adresse (« m***@domaine ») : l'ancienne adresse apprend qu'un changement a eu lieu sans voir la nouvelle en entier. */
export function maskAddress(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

export const EMAIL_CHANGE_CODE_MINUTES = 15;

export function emailChangeCodeMail(code: string): AccountMail {
  return wrap("Confirmez votre nouvelle adresse e-mail — Laccord", [
    "Vous avez demandé à utiliser cette adresse pour votre compte Laccord.",
    `Saisissez ce code dans Laccord pour confirmer : ${code}`,
    `Ce code est valable ${EMAIL_CHANGE_CODE_MINUTES} minutes et ne peut servir qu'à cela. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : rien ne sera modifié.`,
  ]);
}

export function emailChangedNoticeMail(newEmail: string): AccountMail {
  return wrap("L'adresse e-mail de votre compte Laccord a changé", [
    `L'adresse de votre compte Laccord est maintenant ${maskAddress(newEmail)}. Vous ne recevrez plus de messages de Laccord à cette adresse.`,
    "Par sécurité, tous les autres appareils connectés à ce compte ont été déconnectés. Si ce changement n'est pas de vous, la personne qui l'a fait contrôle votre compte : prévenez au plus vite les administrateurs de vos groupes.",
  ]);
}

export function newDeviceMail(label: string, when: Date): AccountMail {
  return wrap("Nouvelle connexion à votre compte Laccord", [
    `Votre compte Laccord a été ouvert depuis un appareil que nous ne connaissions pas : ${oneLine(label)}, le ${formatParisWhen(when)} (heure de Paris).`,
    "Si c'est vous, vous n'avez rien à faire. Sinon, ouvrez Paramètres, Sécurité, « Mes appareils connectés », déconnectez l'appareil inconnu puis reconnectez-vous.",
  ]);
}

export function deletionRequestedMail(scheduledFor: Date): AccountMail {
  return wrap("Suppression de votre compte Laccord demandée", [
    `Vous avez demandé la suppression de votre compte Laccord. Elle sera définitive le ${formatParisWhen(scheduledFor)} (heure de Paris).`,
    "D'ici là, il vous suffit de vous reconnecter et de choisir « Annuler la suppression » pour tout conserver.",
    "Après la suppression, vos contributions restent visibles sous « Ancien membre » et ne peuvent plus être reliées à vous. Les sauvegardes réalisées avant la suppression conservent vos données jusqu'à leur rotation (7 jours).",
  ]);
}

export function deletionCancelledMail(): AccountMail {
  return wrap("Suppression de votre compte Laccord annulée", [
    "La suppression de votre compte Laccord a été annulée : votre compte est de nouveau actif, rien n'a été supprimé.",
    "Si vous n'êtes pas à l'origine de cette annulation, ouvrez Paramètres, Sécurité puis « Mes appareils connectés ».",
  ]);
}

export function deletionDoneMail(): AccountMail {
  return wrap("Votre compte Laccord a été supprimé", [
    "Votre compte Laccord est définitivement supprimé : votre adresse e-mail et votre nom ont été effacés de nos données. Vos contributions restent visibles sous « Ancien membre ».",
    "Les sauvegardes réalisées avant la suppression conservent vos données jusqu'à leur rotation (7 jours). Cette suppression est irréversible.",
  ]);
}

export function exportReadyMail(downloadUrl: string, expiresAt: Date): AccountMail {
  return wrap("Vos données Laccord sont prêtes", [
    `La copie de vos données est prête. Téléchargez-la avant le ${formatParisWhen(expiresAt)} (heure de Paris), soit 7 jours après la demande : ${downloadUrl}`,
    "Le lien est personnel : ne le partagez pas. Il peut être révoqué depuis Paramètres, Mes données. Les votes secrets ne figurent pas dans ce fichier, car ils ne sont jamais reliés à votre identité.",
  ]);
}
