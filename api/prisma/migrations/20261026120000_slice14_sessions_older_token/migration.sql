-- Tranche 14 (corrections) : trois jetons valables au plus par session (courant, précédent, plus ancien), pour qu'une ré-émission du jeton
-- (réponse de rotation perdue) n'invalide jamais le jeton courant porté par un autre onglet. Additive.
ALTER TABLE "sessions" ADD COLUMN "olderTokenHash" TEXT;
CREATE UNIQUE INDEX "sessions_olderTokenHash_key" ON "sessions"("olderTokenHash");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_older_token_hash_format" CHECK ("olderTokenHash" IS NULL OR "olderTokenHash" ~ '^[0-9a-f]{64}$');
