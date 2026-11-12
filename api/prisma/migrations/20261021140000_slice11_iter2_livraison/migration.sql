-- Diffusions des sondages (LIVRAISON-1) : un compteur d'echecs PAR ETAPE (publication, rappel, resultats) au lieu d'un compteur
-- partage, etapes abandonnees des que le sondage est termine, index partiels bornes par le nombre de tentatives.
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "publishAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "reminderAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "resultsAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "polls" DROP COLUMN IF EXISTS "notifyAttempts";

-- Rattrapage : publication et rappel jamais diffuses d'un sondage deja termine sont abandonnes (marque = fin du sondage).
UPDATE "polls" SET "publishNotifiedAt" = LEAST("endsAt", COALESCE("closedAt", "endsAt"))
 WHERE "publishNotifiedAt" IS NULL AND LEAST("endsAt", COALESCE("closedAt", "endsAt")) <= (clock_timestamp() AT TIME ZONE 'UTC');
UPDATE "polls" SET "reminderSentAt" = LEAST("endsAt", COALESCE("closedAt", "endsAt"))
 WHERE "reminderSentAt" IS NULL AND "reminderAt" IS NOT NULL AND LEAST("endsAt", COALESCE("closedAt", "endsAt")) <= (clock_timestamp() AT TIME ZONE 'UTC');

DROP INDEX IF EXISTS "polls_publish_pending_idx";
DROP INDEX IF EXISTS "polls_reminder_due_idx";
DROP INDEX IF EXISTS "polls_results_pending_idx";
CREATE INDEX "polls_publish_pending_idx" ON "polls"("createdAt") WHERE "publishNotifiedAt" IS NULL AND "publishAttempts" < 8;
CREATE INDEX "polls_reminder_due_idx" ON "polls"("reminderAt") WHERE "reminderAt" IS NOT NULL AND "reminderSentAt" IS NULL AND "reminderAttempts" < 8;
CREATE INDEX "polls_results_pending_idx" ON "polls"("endsAt") WHERE "resultsNotifiedAt" IS NULL AND "resultsAttempts" < 8;
