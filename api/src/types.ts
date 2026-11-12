export type AppEnv = {
  Variables: {
    userId: string | null;
    /** Session serveur courante (tranche 14) ; `null` sans session valide. */
    sessionId?: string | null;
    /** Pourquoi la session présentée a été refusée (message de 401 plus clair) ; absent si aucun cookie. */
    /** Vrai dès qu'un cookie de session (pose OU suppression) a été écrit sur la réponse : jamais deux Set-Cookie de session. */
    sessionCookieWritten?: boolean;
    /** Tranche 15 : suppression du compte demandée (30 jours) : la session ne permet que de consulter son état et d'annuler. */
    deletionPending?: boolean;
    sessionProblem?: "REVOKED" | "EXPIRED" | "LEGACY_EXPIRED" | "UNKNOWN" | null;
  };
};
