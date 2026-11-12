import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import type { PollAnswerValue, PollLine } from "./types";

/**
 * Secret des sondages ANONYMES : les ENVELOPPES CHIFFRÉES (tranche 12, itération 2).
 *
 * Problème des conceptions précédentes (tranche 11) : tant que le sondage court, un bulletin clair existe en base à côté de la
 * participation de la personne. Même sans clé vers la personne, les colonnes système de Postgres (`xmin`, `ctid`) permettaient
 * de les rapprocher par un simple SELECT (bulletin N, participation N+1) — l'évaluateur a retrouvé 8 personnes sur 8.
 *
 * Conception retenue : PENDANT le sondage, le choix de la personne n'existe QUE chiffré, dans une colonne de SA ligne de
 * participation (`envelope`). AUCUN bulletin clair (`poll_ballots`, `poll_ballot_lines`) n'existe avant la clôture ; modifier sa
 * réponse remplace l'enveloppe (UPDATE). À la clôture, la tâche de scellement déchiffre toutes les enveloppes, insère les bulletins
 * dans un ordre aléatoire avec des identifiants aléatoires, puis vide les enveloppes. Les résultats ne sortent qu'après.
 *
 * Chiffrement : AES-256-GCM, IV aléatoire de 96 bits, sous-clé dédiée dérivée de POLL_BALLOT_KEY (jamais de AUTH_SECRET),
 * identifiant de clé dans l'enveloppe (versionnage / rotation : POLL_BALLOT_KEY_PREVIOUS), AAD = identifiant du sondage (une
 * enveloppe recopiée dans un autre sondage ne s'ouvre pas). Le texte clair est complété à une taille FIXE (1024 octets) : la
 * longueur du chiffré ne révèle pas le nombre de réponses cochées (tranche 14 : avant, des blocs de 512 octets laissaient voir 1 bloc ou plus).
 *
 * CE QUE CELA PROTÈGE : les autres membres, les administrateurs du groupe, et quiconque lit la base (SELECT, export, jointures sur
 * xmin / ctid / horodatages) SANS la clé du serveur. CE QUE CELA NE PROTÈGE PAS : celui qui détient la base ET la clé
 * POLL_BALLOT_KEY (il déchiffre les enveloppes d'un sondage en cours), ni l'exploitant qui modifierait le code du serveur ; les
 * sauvegardes et le WAL d'avant le scellement contiennent des enveloppes (chiffrées) : elles sont aussi inutiles sans la clé.
 * Après le scellement, les enveloppes sont vidées : plus aucun lien personne - bulletin n'existe, même avec la clé.
 *
 * Rotation : POLL_BALLOT_KEY_PREVIOUS déchiffre les enveloppes écrites avec l'ancienne clé ; toute modification de la réponse
 * l'écrit avec la clé courante. Retirer l'ancienne clé alors que des enveloppes la portent encore rend le SCELLEMENT impossible
 * (il échoue sans rien écrire et reprend dès que la clé est de nouveau déclarée) : conserver PREVIOUS jusqu'à la fin des
 * sondages anonymes en cours.
 */
export interface BallotKeys {
  current: string;
  previous?: string;
}

const ENVELOPE_PREFIX = "p1";
/** TAILLE FIXE du clair (octets) : 10 réponses au plus (POLL_MAX_OPTIONS) tiennent largement ; toutes les enveloppes ont la même longueur. */
const PAD_SIZE = 1024;

export function subKey(key: string, purpose: string): Buffer {
  return createHmac("sha256", key).update(`laccord:poll-ballot:${purpose}:v2`).digest();
}

/** Identifiant public d'une clé (32 bits d'un HMAC de sous-clé dédiée) : n'en révèle rien d'exploitable. */
export function keyId(key: string): string {
  return createHmac("sha256", subKey(key, "key-id")).update("id").digest("hex").slice(0, 8);
}

/** Forme d'une enveloppe, vérifiée aussi par un CHECK de la base. */
export const ENVELOPE_PATTERN = /^p1\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const VALUES: readonly PollAnswerValue[] = ["OUI", "SI_BESOIN", "NON"];

function encode(lines: PollLine[]): Buffer {
  const json = Buffer.from(JSON.stringify(lines.map((l) => [l.optionId, l.value])), "utf8");
  if (json.length > PAD_SIZE) throw new Error("POLL_ENVELOPE_TOO_LARGE");
  const out = Buffer.alloc(PAD_SIZE, 0x20); // espaces : JSON.parse les ignore en fin de texte
  json.copy(out);
  return out;
}

function decode(text: string): PollLine[] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return null;
    const lines: PollLine[] = [];
    for (const item of parsed) {
      if (!Array.isArray(item) || item.length !== 2) return null;
      const [optionId, value] = item as [unknown, unknown];
      if (typeof optionId !== "string" || typeof value !== "string" || !VALUES.includes(value as PollAnswerValue)) return null;
      lines.push({ optionId, value: value as PollAnswerValue });
    }
    return lines;
  } catch {
    return null;
  }
}

/**
 * Données authentifiées de l'enveloppe : le sondage ET l'identifiant de la PARTICIPATION qui la porte (id de la ligne ; jamais écrit dans
 * l'enveloppe). Une enveloppe recopiée en base sur la participation d'une autre personne - même dans le même sondage - ne s'ouvre pas :
 * le scellement ne peut pas compter deux fois la même voix. L'identifiant de participation disparaît de toute trace utile au scellement
 * (les bulletins n'ont aucune clé vers elle). Format `p1` conservé : aucune enveloppe n'existe en production ; les enveloppes de
 * développement écrites avec l'ancien AAD (sondage seul) ne s'ouvrent plus, volontairement (pas de repli qui rouvrirait la copie).
 */
function aad(pollId: string, holderId: string): Buffer {
  return Buffer.from(`poll:${pollId}:participation:${holderId}`, "utf8");
}

/** Chiffre le choix d'une personne pour un sondage. IV aléatoire : deux enveloppes identiques en clair diffèrent. */
export function sealEnvelope(lines: PollLine[], pollId: string, holderId: string, keys: BallotKeys): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey(keys.current, "envelope"), iv);
  cipher.setAAD(aad(pollId, holderId));
  const data = Buffer.concat([cipher.update(encode(lines)), cipher.final()]);
  return [ENVELOPE_PREFIX, keyId(keys.current), iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/**
 * Ouvre une enveloppe avec la clé dont l'identifiant correspond. `null` si elle est falsifiée, copiée d'un autre sondage,
 * illisible ou écrite par une clé inconnue (jamais d'exception : l'appelant décide).
 */
export function openEnvelope(stored: string, pollId: string, holderId: string, keys: BallotKeys): PollLine[] | null {
  const parts = stored.split(".");
  if (parts.length !== 5 || parts[0] !== ENVELOPE_PREFIX) return null;
  const [, id, ivText, tagText, dataText] = parts as [string, string, string, string, string];
  for (const key of [keys.current, keys.previous]) {
    if (!key || keyId(key) !== id) continue;
    try {
      const decipher = createDecipheriv("aes-256-gcm", subKey(key, "envelope"), Buffer.from(ivText, "base64url"));
      decipher.setAAD(aad(pollId, holderId));
      decipher.setAuthTag(Buffer.from(tagText, "base64url"));
      const text = Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
      return decode(text);
    } catch {
      return null;
    }
  }
  return null;
}

/** Ouvreur d'enveloppes transmis aux dépôts (ils ne connaissent ni la clé ni l'algorithme). */
export type EnvelopeOpener = (envelope: string, pollId: string, holderId: string) => PollLine[] | null;

export function envelopeOpener(keys: BallotKeys): EnvelopeOpener {
  return (envelope, pollId, holderId) => openEnvelope(envelope, pollId, holderId, keys);
}

/* ------------------------------------------------------------------------------------------------------------------------
 * MIGRATION des sondages anonymes déjà en cours avant les enveloppes (tranche 11) : leurs bulletins clairs portent un `claim`
 * (HMAC de la personne). Ces fonctions ne servent QU'À convertir ces bulletins en enveloppes au démarrage de l'API (puis plus
 * jamais, une fois la conversion faite). Voir convertLegacyBallots (pollLegacy.ts).
 * ---------------------------------------------------------------------------------------------------------------------- */
const CLAIM_VERSION = "v1";

function claimWith(key: string, pollId: string, userId: string): string {
  return createHmac("sha256", key).update(`poll-ballot:${CLAIM_VERSION}:${pollId}:${userId}`).digest("hex");
}

/** Claims possibles de l'ancien bulletin d'une personne : clé COURANTE d'abord, puis l'ancienne. */
export function legacyBallotClaims(keys: BallotKeys, pollId: string, userId: string): string[] {
  const claims = [claimWith(keys.current, pollId, userId)];
  if (keys.previous && keys.previous !== keys.current) claims.push(claimWith(keys.previous, pollId, userId));
  return claims;
}


/** Chiffrement des enveloppes tel que les dépôts le voient : ils ne manipulent ni la clé ni l'algorithme. */
export interface EnvelopeCodec {
  seal(pollId: string, holderId: string, lines: PollLine[]): string;
  open(envelope: string, pollId: string, holderId: string): PollLine[] | null;
  /** Claims de l'ancien bulletin clair (conversion seulement) ; `external` : référence d'une personne extérieure. */
  legacyClaims(pollId: string, ref: string, external: boolean): string[];
}

export function createEnvelopeCodec(keys: BallotKeys): EnvelopeCodec {
  return {
    seal: (pollId, holderId, lines) => sealEnvelope(lines, pollId, holderId, keys),
    open: (envelope, pollId, holderId) => openEnvelope(envelope, pollId, holderId, keys),
    // Les personnes extérieures avaient un claim dérivé de "ext:" + référence (aucune collision avec un compte).
    legacyClaims: (pollId, ref, external) => legacyBallotClaims(keys, pollId, external ? `ext:${ref}` : ref),
  };
}

/**
 * Le scellement s'est arrêté AVANT toute écriture : une enveloppe est illisible (clé perdue ou changée sans PREVIOUS, enveloppe falsifiée,
 * copiée d'une autre participation ou d'un autre sondage). Erreur typée : le sondage reste clos mais non scellé, la reprise est automatique
 * dès que la cause disparaît. Ne porte AUCUN identifiant de personne.
 */
export class SealingBlockedError extends Error {
  readonly code = "SEAL_ENVELOPE_UNREADABLE" as const;
  constructor(readonly pollId: string) {
    super("SEAL_ENVELOPE_UNREADABLE");
    this.name = "SealingBlockedError";
  }
}
