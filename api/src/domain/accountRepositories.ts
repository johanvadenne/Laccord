/**
 * Depots du compte (tranche 15). Chaque operation qui porte un plafond ou une transition est ATOMIQUE cote depot
 * (verrou consultatif + UPDATE conditionnel), jamais « lire puis ecrire » dans le service.
 */
export interface EmailChangeRecord {
  id: string;
  userId: string;
  newEmail: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export type CreateEmailChangeResult = { created: true; id: string } | { created: false; reason: "USER_RATE" | "GAP" };

export interface EmailChangeRepository {
  /**
   * Cree la demande si les plafonds le permettent (sous verrou par personne) : delai minimal entre deux demandes et demandes par heure
   * et par personne. Aucun plafond PAR ADRESSE cible : il permettrait a un malveillant de bloquer le proprietaire legitime de l'adresse. Une nouvelle demande
   * REMPLACE les precedentes non consommees de la personne (marquees consommees).
   */
  create(input: {
    userId: string;
    newEmail: string;
    codeHash: string;
    expiresAt: Date;
    now: Date;
    gapMs: number;
    maxPerUserPerHour: number;
  }): Promise<CreateEmailChangeResult>;
  /** Reserve un essai AVANT toute comparaison sur la demande en cours (non consommee, non expiree, moins de `maxAttempts` essais) ; `null` sinon. */
  reserveAttempt(input: { userId: string; now: Date; maxAttempts: number }): Promise<EmailChangeRecord | null>;
  /** Bascule : consomme la demande (transition unique) et change l'adresse du compte, dans la meme transaction. Les autres demandes sont conservees (marquees consommees) jusqu'a leur purge : elles servent a retrouver les adresses saisies lors d'une suppression de compte. */
  apply(input: { requestId: string; userId: string; now: Date }): Promise<{ ok: true; oldEmail: string; newEmail: string } | { ok: false; reason: "TAKEN" | "GONE" }>;
  /** Supprime par lots les demandes expirees (l'adresse saisie est une donnee personnelle). */
  purgeExpired(before: Date, limit: number): Promise<number>;
}

export type DeviceRecordOutcome = "FIRST" | "KNOWN" | "NEW_ALERT" | "NEW_SILENT";

export interface KnownDeviceRepository {
  /**
   * Enregistre l'appareil. `FIRST` : aucun appareil connu pour ce compte (toute premiere connexion : jamais d'alerte). `KNOWN` : deja vu.
   * `NEW_ALERT` : nouvel appareil, alerte a envoyer (marquee en meme temps, une seule fois par appareil, dans la limite de `maxAlertsPerDay`).
   * `NEW_SILENT` : nouvel appareil mais plafond d'alertes du jour atteint.
   */
  record(input: { userId: string; fingerprintHash: string; label: string; now: Date; maxAlertsPerDay: number }): Promise<DeviceRecordOutcome>;
}
