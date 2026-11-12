import PgBoss from "pg-boss";
import nodemailer, { type Transporter } from "nodemailer";
import type { MailPort } from "../domain/mailPort";
import type { ExternalMailSender } from "../domain/externalMail";
import type { NotificationMailPort } from "../domain/notificationMailPort";
import { maskEmail } from "./publicToken";
import { env } from "../env";

let smtpTransporter: Transporter | undefined;

function getSmtpTransporter(): Transporter {
  if (smtpTransporter) {
    return smtpTransporter;
  }

  if (!env.smtpHost || !env.smtpPort || !env.smtpUser || !env.smtpPassword) {
    throw new Error(
      "MAIL_DRIVER=smtp nécessite SMTP_HOST, SMTP_PORT, SMTP_USER et SMTP_PASSWORD.",
    );
  }

  smtpTransporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure, // true pour le port 465 (TLS direct), false pour 587 (STARTTLS)
    auth: {
      user: env.smtpUser,
      pass: env.smtpPassword,
    },
  });

  return smtpTransporter;
}

function renderConnexionEmail(message: EmailJobData): { text: string; html: string } {
  const { code, linkUrl, invitedGroupName } = message;
  const inviteLine = invitedGroupName
    ? `Vous rejoignez une invitation au groupe : ${invitedGroupName}\n\n`
    : "";
  const inviteLineHtml = invitedGroupName
    ? `<p>Vous rejoignez une invitation au groupe : <strong>${invitedGroupName}</strong></p>`
    : "";

  const text =
    `${inviteLine}Connexion à Laccord\n\n` +
    `Cliquez sur ce lien pour vous connecter : ${linkUrl}\n\n` +
    `Ou saisissez ce code dans l'application : ${code}\n\n` +
    "Ce code et ce lien sont valables 15 minutes et à usage unique.\n" +
    "Si vous n'avez pas demandé cette connexion, ignorez cet e-mail.";

  const html =
    `${inviteLineHtml}` +
    `<p>Connexion à Laccord</p>` +
    `<p><a href="${linkUrl}">Cliquez ici pour vous connecter</a></p>` +
    `<p>Ou saisissez ce code dans l'application : <strong>${code}</strong></p>` +
    `<p style="color:#666;font-size:0.9em">Ce code et ce lien sont valables 15 minutes et à usage unique. ` +
    `Si vous n'avez pas demandé cette connexion, ignorez cet e-mail.</p>`;

  return { text, html };
}

export const SEND_EMAIL_QUEUE = "send-email";

export interface EmailJobData {
  to: string;
  code: string;
  linkUrl: string;
  invitedGroupName?: string | null;
}

/**
 * File d'attente pg-boss : l'envoi réel ne se fait jamais pendant la requête
 * API. `enqueue` empile seulement une tâche ; un worker séparé (voir
 * `registerMailWorker`) la traite ensuite de façon asynchrone.
 */
export function createPgBossMailPort(boss: PgBoss): MailPort {
  return {
    async enqueue(message) {
      await boss.send(SEND_EMAIL_QUEUE, message);
    },
  };
}

/**
 * Enregistre le worker qui "envoie" les e-mails. En mode `MAIL_DRIVER=console`
 * (développement local), il écrit simplement le contenu dans les logs
 * serveur au lieu d'utiliser le SMTP Infomaniak.
 */
export async function registerMailWorker(boss: PgBoss): Promise<void> {
  await boss.work<EmailJobData>(SEND_EMAIL_QUEUE, async (job) => {
    const { to, code, linkUrl, invitedGroupName } = job.data;

    if (env.mailDriver === "console") {
      // eslint-disable-next-line no-console
      console.log(
        [
          "",
          "============================================================",
          `[mail:console] Connexion à Laccord`,
          `À : ${to}`,
          invitedGroupName ? `Invitation au groupe : ${invitedGroupName}` : null,
          `Lien de connexion instantanée : ${linkUrl}`,
          `Ou saisissez ce code : ${code}`,
          "Ce code et ce lien sont valables 15 minutes et à usage unique.",
          "============================================================",
          "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
      return;
    }

    if (env.mailDriver === "smtp") {
      const { text, html } = renderConnexionEmail(job.data);
      const transporter = getSmtpTransporter();
      await transporter.sendMail({
        from: env.mailFrom,
        to,
        subject: invitedGroupName
          ? `Invitation à rejoindre ${invitedGroupName} — Laccord`
          : "Votre code de connexion — Laccord",
        text,
        html,
      });
      return;
    }

    throw new Error(
      `MAIL_DRIVER=${env.mailDriver} n'est pas reconnu. Utilisez "console" ou "smtp".`,
    );
  });
}

// ---------------------------------------------------------------------------
// Tranche 6 : e-mail de notification générique (R-1613). Même file pg-boss,
// même driver SMTP/nodemailer que ci-dessus — un nouveau type de job, pas un
// nouveau mécanisme d'envoi (gan-harness/spec.md).
// ---------------------------------------------------------------------------

export const SEND_NOTIFICATION_EMAIL_QUEUE = "send-notification-email";

export interface NotificationEmailJobData {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export function createPgBossNotificationMailPort(boss: PgBoss): NotificationMailPort {
  return {
    async enqueue(message) {
      await boss.send(SEND_NOTIFICATION_EMAIL_QUEUE, message);
    },
  };
}

export async function registerNotificationMailWorker(boss: PgBoss): Promise<void> {
  await boss.work<NotificationEmailJobData>(SEND_NOTIFICATION_EMAIL_QUEUE, async (job) => {
    const { to, subject, text, html } = job.data;

    if (env.mailDriver === "console") {
      // eslint-disable-next-line no-console
      console.log(
        [
          "",
          "============================================================",
          `[mail:console] ${subject}`,
          `À : ${to}`,
          text,
          "============================================================",
          "",
        ].join("\n"),
      );
      return;
    }

    if (env.mailDriver === "smtp") {
      const transporter = getSmtpTransporter();
      await transporter.sendMail({ from: env.mailFrom, to, subject, text, html });
      return;
    }

    throw new Error(
      `MAIL_DRIVER=${env.mailDriver} n'est pas reconnu. Utilisez "console" ou "smtp".`,
    );
  });
}

// ---------------------------------------------------------------------------
// Tranche 12 : e-mail d'invitation d'une personne extérieure. Envoi DIRECT depuis le travailleur de la file des invitations
// (le jeton de l'invitation n'est lisible que là, déchiffré le temps de l'envoi) : aucun message n'est empilé avec l'adresse ou
// le jeton dans pg-boss. Le pilote « console » masque l'adresse (a***@domaine) : le contenu apparaît, jamais l'adresse entière.
// ---------------------------------------------------------------------------
/**
 * Envoi DIRECT des e-mails du compte qui portent un lien secret ou doivent survivre a l'effacement de l'adresse (export prêt, suppression du
 * compte) : appele depuis la tache, rien n'est empile avec l'adresse dans pg-boss. En cas d'echec le message d'origine (qui contient souvent
 * l'adresse du destinataire) est ABANDONNE : seule une erreur neutre remonte. Le pilote « console » masque l'adresse.
 */
export function createDirectMailSender(): { send(message: { to: string; subject: string; text: string; html: string }): Promise<void> } {
  return {
    async send(message) {
      if (env.mailDriver === "console") {
        // eslint-disable-next-line no-console
        console.log(["", "============================================================", `[mail:console] ${message.subject}`, `À : ${maskEmail(message.to)}`, message.text, "============================================================", ""].join("\n"));
        return;
      }
      if (env.mailDriver === "smtp") {
        try {
          await getSmtpTransporter().sendMail({ from: env.mailFrom, to: message.to, subject: message.subject, text: message.text, html: message.html });
        } catch {
          throw new Error("MAIL_SEND_FAILED");
        }
        return;
      }
      throw new Error("MAIL_DRIVER_UNKNOWN");
    },
  };
}

export function createExternalMailSender(): ExternalMailSender {
  return {
    async send(message) {
      if (env.mailDriver === "console") {
        // eslint-disable-next-line no-console
        console.log(["", "============================================================", `[mail:console] ${message.subject}`, `À : ${maskEmail(message.to)}`, message.text, "============================================================", ""].join("\n"));
        return;
      }
      if (env.mailDriver === "smtp") {
        await getSmtpTransporter().sendMail({ from: env.mailFrom, to: message.to, subject: message.subject, text: message.text, html: message.html, headers: message.headers });
        return;
      }
      throw new Error(`MAIL_DRIVER=${env.mailDriver} n'est pas reconnu. Utilisez "console" ou "smtp".`);
    },
  };
}
