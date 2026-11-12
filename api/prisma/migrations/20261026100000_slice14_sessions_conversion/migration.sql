-- Tranche 14 (corrections) : conversion idempotente des anciens cookies, début de la grâce au déploiement, index de purge.
-- Additive : une colonne avec valeur par défaut, une table, deux index. Aucune donnée existante n'est modifiée.
ALTER TABLE "sessions" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'LOGIN';
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_origin_check" CHECK ("origin" IN ('LOGIN', 'LEGACY'));
CREATE INDEX "sessions_revokedAt_idx" ON "sessions"("revokedAt");
CREATE INDEX "sessions_userId_createdAt_idx" ON "sessions"("userId", "createdAt");

CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- La période de grâce des anciens cookies démarre au DÉPLOIEMENT de cette migration (et se termine 7 jours après, ou le 15 novembre 2026 si plus tôt).
INSERT INTO "app_settings" ("key", "value") VALUES ('legacy_cookie_grace_start', (now() AT TIME ZONE 'UTC')) ON CONFLICT ("key") DO NOTHING;
