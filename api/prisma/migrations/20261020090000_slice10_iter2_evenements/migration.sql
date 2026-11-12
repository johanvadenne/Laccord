-- AlterTable
ALTER TABLE "events" ADD COLUMN     "contentRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "noticeAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "noticeBudgetCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "noticeBudgetSince" TIMESTAMP(3),
ADD COLUMN     "noticeDueAt" TIMESTAMP(3),
ADD COLUMN     "personnesMax" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "event_responses" ADD COLUMN     "promuAttempts" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "events_groupId_status_idx" ON "events"("groupId", "status");

-- Invariants gardes par la base.
ALTER TABLE "events" ADD CONSTRAINT "events_personnes_max_range" CHECK ("personnesMax" BETWEEN 1 AND 20);

-- Propositions en attente : panneau « a traiter » et plafond par auteur (index partiel, Prisma ne sait pas le decrire).
CREATE INDEX IF NOT EXISTS "events_proposals_idx" ON "events"("groupId", "createdAt") WHERE "status" = 'PROPOSE';
