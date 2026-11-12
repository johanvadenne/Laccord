import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { keyId, subKey, type BallotKeys } from "./pollSecret";
import type { VoteFinalValeur } from "./types";

/**
 * Secret du VOTE FINAL : enveloppes chiffrees (tranche 14), meme conception que les sondages anonymes (domain/pollSecret.ts).
 *
 * Avant : `votes_finaux` stockait l'identifiant de la personne ET sa valeur dans la meme ligne. Le secret n'etait tenu qu'au
 * niveau de l'API : quiconque lisait la base voyait qui avait vote quoi (et quand : createdAt / updatedAt).
 *
 * Maintenant : PENDANT le vote, le choix d'une personne (valeur + commentaire facultatif) n'existe QUE chiffre, dans l'enveloppe de
 * SA ligne de participation (`vote_final_participations.envelope`, sans aucun horodatage). Aucun bulletin clair n'existe avant la
 * cloture ; modifier son vote remplace l'enveloppe. A la cloture, le scellement ouvre toutes les enveloppes, insere les bulletins
 * (`vote_final_ballots`, sans cle vers la personne ni horodatage) d'un coup dans un ordre aleatoire avec des identifiants
 * aleatoires, vide les enveloppes et pose le sceau, dans UNE transaction (un seul xmin pour tous les bulletins).
 *
 * Chiffrement : AES-256-GCM, IV aleatoire de 96 bits, sous-cle DEDIEE au vote final derivee de POLL_BALLOT_KEY (aucune nouvelle
 * variable d'environnement ; sous-cle distincte de celle des sondages), identifiant de cle dans l'enveloppe (rotation :
 * POLL_BALLOT_KEY_PREVIOUS), AAD = identifiant du sujet + identifiant de la PARTICIPATION. Une enveloppe recopiee sur la
 * participation d'une autre personne ne s'ouvre pas. Le clair est complete jusqu'a un multiple de 4096 octets : la longueur du
 * chiffre ne revele ni la valeur ni la presence d'un commentaire.
 *
 * LIMITES (identiques aux sondages) : protege contre les autres membres, les administrateurs et quiconque lit la base SANS la cle du
 * serveur ; pas contre celui qui detient la base ET POLL_BALLOT_KEY (il ouvre les enveloppes d'un vote en cours, et celles des
 * sauvegardes d'avant le scellement). Apres le scellement : plus aucun lien personne - valeur, meme avec la cle.
 */
export interface VoteChoice {
  valeur: VoteFinalValeur;
  commentaire: string | null;
}

const ENVELOPE_PREFIX = "v1";
/**
 * TAILLE FIXE du clair, en OCTETS UTF-8 (jamais en caractères : un accent, un emoji ou du CJK pèsent 2 à 4 octets). Le pire commentaire autorisé
 * (1000 caractères, tous à échapper en \uXXXX = 6 octets) tient en 6100 octets : toutes les enveloppes ont EXACTEMENT la même longueur.
 */
const PAD_SIZE = 8192;
const VALEURS: readonly VoteFinalValeur[] = ["POUR", "CONTRE", "ABSTENTION"];

/** Forme d'une enveloppe, verifiee aussi par un CHECK de la base. */
export const VOTE_ENVELOPE_PATTERN = /^v1\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function encodeBytes(choice: VoteChoice): Buffer | null {
  const json = Buffer.from(JSON.stringify([choice.valeur, choice.commentaire]), "utf8");
  if (json.length > PAD_SIZE) return null;
  const out = Buffer.alloc(PAD_SIZE, 0x20); // espaces : JSON.parse les ignore en fin de texte
  json.copy(out);
  return out;
}

/** Le choix tient-il dans la taille fixe ? À vérifier AVANT de chiffrer (le service répond alors 400, jamais une enveloppe plus longue). */
export function voteChoiceFits(choice: VoteChoice): boolean {
  return encodeBytes(choice) !== null;
}

/** Commentaire trop long une fois encodé en octets : refusé avant tout chiffrement. */
export class VoteCommentTooLongError extends Error {
  readonly code = "VOTE_COMMENT_TOO_LONG" as const;
  constructor() {
    super("VOTE_COMMENT_TOO_LONG");
    this.name = "VoteCommentTooLongError";
  }
}

function decode(text: string): VoteChoice | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [valeur, commentaire] = parsed as [unknown, unknown];
    if (typeof valeur !== "string" || !VALEURS.includes(valeur as VoteFinalValeur)) return null;
    if (commentaire !== null && typeof commentaire !== "string") return null;
    return { valeur: valeur as VoteFinalValeur, commentaire };
  } catch {
    return null;
  }
}

function aad(sujetId: string, participationId: string): Buffer {
  return Buffer.from(`votefinal:${sujetId}:participation:${participationId}`, "utf8");
}

const PURPOSE = "vote-final-envelope";

export function sealVoteEnvelope(choice: VoteChoice, sujetId: string, participationId: string, keys: BallotKeys): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey(keys.current, PURPOSE), iv);
  cipher.setAAD(aad(sujetId, participationId));
  const plain = encodeBytes(choice);
  if (!plain) throw new VoteCommentTooLongError();
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return [ENVELOPE_PREFIX, keyId(keys.current), iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** `null` si l'enveloppe est falsifiee, copiee d'une autre participation / d'un autre sujet, illisible ou ecrite par une cle inconnue. */
export function openVoteEnvelope(stored: string, sujetId: string, participationId: string, keys: BallotKeys): VoteChoice | null {
  const parts = stored.split(".");
  if (parts.length !== 5 || parts[0] !== ENVELOPE_PREFIX) return null;
  const [, id, ivText, tagText, dataText] = parts as [string, string, string, string, string];
  for (const key of [keys.current, keys.previous]) {
    if (!key || keyId(key) !== id) continue;
    try {
      const decipher = createDecipheriv("aes-256-gcm", subKey(key, PURPOSE), Buffer.from(ivText, "base64url"));
      decipher.setAAD(aad(sujetId, participationId));
      decipher.setAuthTag(Buffer.from(tagText, "base64url"));
      const text = Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
      return decode(text);
    } catch {
      return null;
    }
  }
  return null;
}

/** Chiffrement tel que le depot le voit : il ne manipule ni la cle ni l'algorithme. */
export interface VoteEnvelopeCodec {
  seal(sujetId: string, participationId: string, choice: VoteChoice): string;
  open(envelope: string, sujetId: string, participationId: string): VoteChoice | null;
}

export function createVoteEnvelopeCodec(keys: BallotKeys): VoteEnvelopeCodec {
  return {
    seal: (sujetId, participationId, choice) => sealVoteEnvelope(choice, sujetId, participationId, keys),
    open: (envelope, sujetId, participationId) => openVoteEnvelope(envelope, sujetId, participationId, keys),
  };
}

/**
 * Le scellement s'est arrete AVANT toute ecriture : une enveloppe est illisible (cle perdue ou changee sans PREVIOUS, enveloppe
 * falsifiee ou copiee). Le vote reste clos mais non scelle ; la reprise est automatique des que la cause disparait. Ne porte AUCUN
 * identifiant de personne.
 */
export class VoteSealingBlockedError extends Error {
  readonly code = "VOTE_SEAL_ENVELOPE_UNREADABLE" as const;
  constructor(readonly sujetId: string) {
    super("VOTE_SEAL_ENVELOPE_UNREADABLE");
    this.name = "VoteSealingBlockedError";
  }
}

/**
 * Des votes de l'ANCIENNE table (userId + valeur) n'ont pas encore été convertis pour ce sujet : ni scellement, ni vote, ni résultat tant
 * que la conversion n'est pas faite (sinon un scellement « à vide » détruirait des votes). La conversion est relancée automatiquement.
 */
export class VoteConversionPendingError extends Error {
  readonly code = "VOTE_CONVERSION_PENDING" as const;
  constructor(readonly sujetId: string) {
    super("VOTE_CONVERSION_PENDING");
    this.name = "VoteConversionPendingError";
  }
}
