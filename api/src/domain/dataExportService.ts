import { randomBytes } from "node:crypto";
import { hashSecret } from "../lib/crypto";
import { exportReadyMail, type AccountMail } from "./accountMails";
import { claimAndDeliver, sweepEach } from "./deliveryEngine";
import type { AuthRepository } from "./repositories";
import { fail, ok, type Result } from "./types";

/**
 * « Telecharger mes donnees » (RGPD, doc/parametres-utilisateur.md §7.1, R-1330 a R-1332).
 *  - demande -> preparation en ARRIERE-PLAN (tache pg-boss idempotente + balayage de reprise) -> e-mail avec un lien valable 7 jours ;
 *  - jeton aleatoire de 256 bits, seule son empreinte est stockee ; 10 telechargements au plus ; revocable ; reponse neutre (404) pour un
 *    lien inconnu, expire, revoque ou epuise ;
 *  - une demande ACTIVE a la fois, 3 demandes par 24 h au plus (atomique cote depot) ;
 *  - le fichier ne contient que les donnees de la personne (voir prismaExportCollector.ts) : aucun vote secret, aucune donnee d'autrui.
 */
export const EXPORT_VALIDITY_MS = 7 * 24 * 3_600_000;
export const EXPORT_MAX_DOWNLOADS = 10;
export const EXPORT_MAX_PER_DAY = 3;
/** Une preparation non terminee depuis 10 minutes est consideree comme abandonnee (arret de l'API) : le balayage la reprend. */
export const EXPORT_CLAIM_RETRY_MS = 10 * 60_000;
export const EXPORT_MAX_ATTEMPTS = 5;

export type ExportState = "DEMANDEE" | "EN_PREPARATION" | "PRETE" | "EXPIREE" | "REVOQUEE" | "ECHEC";

export interface ExportRecord {
  id: string;
  userId: string;
  status: ExportState;
  requestedAt: Date;
  claimedAt: Date | null;
  preparedAt: Date | null;
  expiresAt: Date;
  downloads: number;
  attempts: number;
}

export type ExportBundle = Record<string, unknown>;

export interface ExportCollector {
  /** Les donnees de CETTE personne (voir la liste d'exclusions dans l'implementation) ; `null` si le compte n'existe pas. */
  collect(userId: string): Promise<ExportBundle | null>;
}

export interface DataExportRepository {
  /** Atomique (verrou par personne) : refuse s'il existe deja une demande active ou si le plafond de 24 h est atteint. */
  create(input: { userId: string; now: Date; expiresAt: Date; maxPerDay: number }): Promise<{ created: true; record: ExportRecord } | { created: false; reason: "ACTIVE" | "DAILY_LIMIT" }>;
  latestFor(userId: string): Promise<ExportRecord | null>;
  /** DEMANDEE -> EN_PREPARATION (ou reprise d'une preparation abandonnee depuis `retryMs`) ; `null` s'il n'y a rien a faire. */
  claim(id: string, now: Date, retryMs: number): Promise<ExportRecord | null>;
  /** Enregistre le fichier et l'empreinte du jeton, seulement si la revendication est toujours la notre. */
  savePrepared(id: string, claimedAt: Date, tokenHash: string, payload: string, now: Date): Promise<boolean>;
  /** EN_PREPARATION -> PRETE (seulement si la revendication est la notre). */
  complete(id: string, claimedAt: Date, now: Date): Promise<boolean>;
  /** Rend la demande a la file (DEMANDEE) ; passe en ECHEC apres `maxAttempts` tentatives. */
  release(id: string, claimedAt: Date, maxAttempts: number): Promise<void>;
  /**
   * Atomique : un telechargement de plus si le jeton est valable (PRETE, non expire, moins de `maxDownloads`). Avec `count: false` (le lisez-moi) le
   * compteur n'est ni consulte ni incremente : donnees + lisez-moi = UN telechargement ; le lien doit seulement etre valable.
   */
  download(tokenHash: string, now: Date, maxDownloads: number, count: boolean): Promise<{ payload: string; preparedAt: Date } | null>;
  /** Revoque la demande active de la personne (efface le fichier et l'empreinte) ; `false` s'il n'y en avait pas. */
  revoke(userId: string, id: string): Promise<boolean>;
  /** Demandes a preparer (DEMANDEE, ou preparation abandonnee). */
  listDue(now: Date, retryMs: number, limit: number): Promise<string[]>;
  /** PRETE expiree -> EXPIREE : fichier et empreinte effaces. */
  expireDue(now: Date, limit: number): Promise<number>;
  /** Supprime les lignes terminees depuis plus de 30 jours. */
  purgeOld(before: Date, limit: number): Promise<number>;
}

/** Envoi DIRECT depuis la tache (jamais empile avec l'adresse ou le lien dans pg-boss). */
export interface DirectMailPort {
  send(message: { to: string } & AccountMail): Promise<void>;
}

export interface ExportScheduler {
  enqueuePrepare(exportId: string): Promise<void>;
}

export type RequestExportError = "ACTIVE" | "DAILY_LIMIT" | "NOT_FOUND";

export interface ExportStatusView {
  state: ExportState | "AUCUNE";
  id: string | null;
  requestedAt: Date | null;
  expiresAt: Date | null;
  downloadsLeft: number | null;
}

export interface DataExportService {
  request(input: { userId: string; now: Date }): Promise<Result<ExportStatusView, RequestExportError>>;
  status(input: { userId: string; now: Date }): Promise<ExportStatusView>;
  revoke(input: { userId: string; exportId: string }): Promise<Result<Record<string, never>, "NOT_FOUND">>;
  /** Telechargement par le lien : `null` pour tout lien inconnu, expire, revoque ou epuise (reponse neutre). */
  download(input: { token: string; file: "donnees" | "lisez-moi"; now: Date }): Promise<{ filename: string; contentType: string; body: string } | null>;
  /** Tache : prepare un export (idempotent). Retourne vrai si l'e-mail est parti. */
  prepare(input: { exportId: string; now: Date }): Promise<boolean>;
  /** Balayage : prepare les demandes en attente, expire les liens, purge les vieilles lignes. */
  sweep(now: Date): Promise<{ prepared: number; expired: number; purged: number }>;
}

export function readmeText(now: Date): string {
  return [
    "Laccord — copie de vos données personnelles",
    `Préparée le ${now.toISOString().slice(0, 10)}.`,
    "",
    "Le fichier « donnees.json » contient : votre profil et votre adresse e-mail, votre méthode de connexion et vos appareils, les groupes dont vous faites",
    "partie avec votre rôle, vos préférences, vos contributions (sujets, arguments, questions, réponses, problèmes, solutions, choix, notes), les annonces,",
    "événements et sondages que vous avez créés, vos inscriptions aux événements, vos réponses aux sondages NOMINATIFS, les sanctions que vous avez reçues",
    "(avec leur motif, sans le nom de la personne qui les a prononcées), les signalements que vous avez émis, vos responsabilités et aides de tâches, vos groupes",
    "épinglés et vos réactions (« d'accord / pas d'accord », soutiens : type et date seulement).",
    "Chaque rubrique est limitée à 20 000 lignes ; si l'une est tronquée, elle est nommée dans « rubriquesTronquees ».",
    "",
    "Ce qui n'y figure PAS, volontairement :",
    "- vos votes (vote d'intérêt, vote final, votes sur les choix), vos avis et les réponses aux sondages anonymes : ils sont secrets et ne sont jamais reliés à votre identité (R-1331) ;",
    "- toute donnée d'une autre personne (noms, adresses, messages d'autrui) ;",
    "- vos jetons de connexion et codes (conservés uniquement sous forme d'empreintes).",
    "",
    "Les dates sont au format ISO 8601 (UTC). Le lien de téléchargement est valable 7 jours, personnel, et peut être révoqué depuis Paramètres, Mes données.",
  ].join("\n");
}

export function createDataExportService(deps: {
  repo: DataExportRepository;
  collector: ExportCollector;
  authRepo: Pick<AuthRepository, "findUserById">;
  mail: DirectMailPort;
  scheduler: ExportScheduler;
  serverKey: string;
  webBaseUrl: string;
}): DataExportService {
  const { repo, collector, authRepo, mail, scheduler, serverKey, webBaseUrl } = deps;
  const hashToken = (token: string) => hashSecret(`data-export:${token}`, serverKey);

  function view(record: ExportRecord | null, now: Date): ExportStatusView {
    if (!record) return { state: "AUCUNE", id: null, requestedAt: null, expiresAt: null, downloadsLeft: null };
    // Un lien dont l'echeance est passee est presente comme expire sans attendre le balayage.
    const state: ExportState = record.status === "PRETE" && record.expiresAt.getTime() <= now.getTime() ? "EXPIREE" : record.status;
    return { state, id: record.id, requestedAt: record.requestedAt, expiresAt: state === "PRETE" ? record.expiresAt : null, downloadsLeft: state === "PRETE" ? Math.max(EXPORT_MAX_DOWNLOADS - record.downloads, 0) : null };
  }

  async function prepare({ exportId, now }: { exportId: string; now: Date }): Promise<boolean> {
    const { delivered } = await claimAndDeliver<ExportRecord & { claimedAt: Date }>({
      label: "export-donnees",
      claim: async () => {
        const claimed = await repo.claim(exportId, now, EXPORT_CLAIM_RETRY_MS);
        return claimed && claimed.claimedAt ? { ...claimed, claimedAt: claimed.claimedAt } : null;
      },
      run: async (claimed) => {
        const user = await authRepo.findUserById(claimed.userId);
        // Compte supprime ou introuvable : rien a envoyer, la demande se termine (le fichier n'est jamais cree).
        if (!user || user.deletedAt !== null) return "release";
        const bundle = await collector.collect(claimed.userId);
        if (!bundle) return "release";
        const payload = JSON.stringify({ lisezMoi: "Voir le fichier lisez-moi.txt : ce fichier ne contient ni vote secret ni donnée d'autrui.", prepareLe: now.toISOString(), ...bundle }, null, 2);
        const token = randomBytes(32).toString("base64url");
        // L'empreinte est enregistree AVANT l'envoi : si l'envoi echoue, la reprise genere un autre jeton (l'ancien n'a jamais quitte le serveur).
        if (!(await repo.savePrepared(claimed.id, claimed.claimedAt, hashToken(token), payload, now))) return "abandon";
        try {
          await mail.send({ to: user.email, ...exportReadyMail(`${webBaseUrl}/donnees/telechargement/${token}`, claimed.expiresAt) });
        } catch {
          // Une erreur d'envoi contient souvent l'adresse du destinataire : erreur NEUTRE (code seul), jamais journalisee avec son contenu.
          throw new Error("EXPORT_MAIL_FAILED");
        }
        return "done";
      },
      release: (claimed) => repo.release(claimed.id, claimed.claimedAt, EXPORT_MAX_ATTEMPTS),
      complete: (claimed) => repo.complete(claimed.id, claimed.claimedAt, now),
      partial: "release",
    });
    return delivered;
  }

  return {
    async request({ userId, now }) {
      const user = await authRepo.findUserById(userId);
      if (!user || user.deletedAt !== null) return fail("NOT_FOUND", "Compte introuvable.");
      const created = await repo.create({ userId, now, expiresAt: new Date(now.getTime() + EXPORT_VALIDITY_MS), maxPerDay: EXPORT_MAX_PER_DAY });
      if (!created.created) {
        return created.reason === "ACTIVE"
          ? fail("ACTIVE", "Une demande est déjà en cours : attendez l'e-mail ou révoquez-la pour en faire une nouvelle.")
          : fail("DAILY_LIMIT", "Vous avez déjà demandé 3 copies aujourd'hui. Réessayez demain.");
      }
      await scheduler.enqueuePrepare(created.record.id);
      return ok(view(created.record, now));
    },

    async status({ userId, now }) {
      return view(await repo.latestFor(userId), now);
    },

    async revoke({ userId, exportId }) {
      return (await repo.revoke(userId, exportId)) ? ok({}) : fail("NOT_FOUND", "Aucune demande active à révoquer.");
    },

    async download({ token, file, now }) {
      if (token.length < 20 || token.length > 100) return null;
      const found = await repo.download(hashToken(token), now, EXPORT_MAX_DOWNLOADS, file === "donnees");
      if (!found) return null;
      const day = found.preparedAt.toISOString().slice(0, 10);
      // Nom de fichier FIXE a partir d'une date : aucune donnee de la personne dans l'en-tete.
      return file === "donnees"
        ? { filename: `laccord-donnees-${day}.json`, contentType: "application/json; charset=utf-8", body: found.payload }
        : { filename: `laccord-lisez-moi-${day}.txt`, contentType: "text/plain; charset=utf-8", body: readmeText(found.preparedAt) };
    },

    prepare,

    async sweep(now) {
      const due = await repo.listDue(now, EXPORT_CLAIM_RETRY_MS, 20);
      const prepared = await sweepEach(
        "export-donnees",
        due,
        (id) => id,
        (id) => prepare({ exportId: id, now }),
        (id) => `[export-donnees] balayage : ${id} impossible`,
      );
      const expired = await repo.expireDue(now, 200);
      const purged = await repo.purgeOld(new Date(now.getTime() - 30 * 86_400_000), 200);
      return { prepared, expired, purged };
    },
  };
}
