-- Tranche 14 : sessions cote serveur revocables. Additive : aucune donnee modifiee.
-- Les cookies existants (identifiant d'utilisateur signe) restent acceptes jusqu'a une date de grace courte, puis sont convertis en
-- session (colonne users.legacyCookiesUntil). Voir doc/sessions.md.
ALTER TABLE "users" ADD COLUMN "legacyCookiesUntil" TIMESTAMP(3);

CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "previousTokenHash" TEXT,
    "rotatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "device" TEXT NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");
CREATE UNIQUE INDEX "sessions_previousTokenHash_key" ON "sessions"("previousTokenHash");
CREATE INDEX "sessions_userId_revokedAt_idx" ON "sessions"("userId", "revokedAt");
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Jamais d'identifiant de session en clair : une empreinte HMAC-SHA256 hexadecimale (64 caracteres), jamais le jeton ("s1." + base64url).
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_token_hash_format" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$' AND ("previousTokenHash" IS NULL OR "previousTokenHash" ~ '^[0-9a-f]{64}$'));
