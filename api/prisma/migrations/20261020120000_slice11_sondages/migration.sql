-- CreateEnum
CREATE TYPE "PollFormat" AS ENUM ('CHOIX', 'DATES');

-- CreateEnum
CREATE TYPE "PollAnswerValue" AS ENUM ('OUI', 'SI_BESOIN', 'NON');

-- AlterEnum (IF NOT EXISTS : rejouable)
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SONDAGE_PUBLIE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SONDAGE_RAPPEL';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SONDAGE_RESULTATS';

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "sondageDureeJours" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "sondageSeuilDebatPct" INTEGER NOT NULL DEFAULT 60;

-- CreateTable
CREATE TABLE "polls" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "projectId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "format" "PollFormat" NOT NULL,
    "multiple" BOOLEAN NOT NULL DEFAULT false,
    "anonyme" BOOLEAN NOT NULL DEFAULT true,
    "resultatsApresReponse" BOOLEAN NOT NULL DEFAULT false,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedByUserId" TEXT,
    "publishClaimedAt" TIMESTAMP(3),
    "publishNotifiedAt" TIMESTAMP(3),
    "reminderAt" TIMESTAMP(3),
    "reminderClaimedAt" TIMESTAMP(3),
    "reminderSentAt" TIMESTAMP(3),
    "resultsClaimedAt" TIMESTAMP(3),
    "resultsNotifiedAt" TIMESTAMP(3),
    "notifyAttempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "polls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poll_options" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "label" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),

    CONSTRAINT "poll_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poll_participations" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "poll_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poll_answers" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "value" "PollAnswerValue" NOT NULL DEFAULT 'OUI',

    CONSTRAINT "poll_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poll_ballots" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "claim" TEXT NOT NULL,

    CONSTRAINT "poll_ballots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poll_ballot_lines" (
    "id" TEXT NOT NULL,
    "ballotId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "value" "PollAnswerValue" NOT NULL DEFAULT 'OUI',

    CONSTRAINT "poll_ballot_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "polls_groupId_endsAt_idx" ON "polls"("groupId", "endsAt");

-- CreateIndex
CREATE INDEX "polls_projectId_idx" ON "polls"("projectId");

-- CreateIndex
CREATE INDEX "polls_createdByUserId_createdAt_idx" ON "polls"("createdByUserId", "createdAt");

-- CreateIndex
CREATE INDEX "polls_closedByUserId_idx" ON "polls"("closedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "poll_options_pollId_position_key" ON "poll_options"("pollId", "position");

-- CreateIndex
CREATE INDEX "poll_participations_userId_idx" ON "poll_participations"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "poll_participations_pollId_userId_key" ON "poll_participations"("pollId", "userId");

-- CreateIndex
CREATE INDEX "poll_answers_optionId_idx" ON "poll_answers"("optionId");

-- CreateIndex
CREATE INDEX "poll_answers_userId_idx" ON "poll_answers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "poll_answers_pollId_userId_optionId_key" ON "poll_answers"("pollId", "userId", "optionId");

-- CreateIndex
CREATE UNIQUE INDEX "poll_ballots_pollId_claim_key" ON "poll_ballots"("pollId", "claim");

-- CreateIndex
CREATE INDEX "poll_ballot_lines_optionId_idx" ON "poll_ballot_lines"("optionId");

-- CreateIndex
CREATE UNIQUE INDEX "poll_ballot_lines_ballotId_optionId_key" ON "poll_ballot_lines"("ballotId", "optionId");

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_participations" ADD CONSTRAINT "poll_participations_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_participations" ADD CONSTRAINT "poll_participations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_answers" ADD CONSTRAINT "poll_answers_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_answers" ADD CONSTRAINT "poll_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_answers" ADD CONSTRAINT "poll_answers_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "poll_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_ballots" ADD CONSTRAINT "poll_ballots_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_ballot_lines" ADD CONSTRAINT "poll_ballot_lines_ballotId_fkey" FOREIGN KEY ("ballotId") REFERENCES "poll_ballots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_ballot_lines" ADD CONSTRAINT "poll_ballot_lines_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "poll_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Contraintes (ecrites a la main : Prisma ne sait pas les decrire).
ALTER TABLE "groups" ADD CONSTRAINT "groups_sondage_duree_check" CHECK ("sondageDureeJours" BETWEEN 1 AND 90);
ALTER TABLE "groups" ADD CONSTRAINT "groups_sondage_seuil_check" CHECK ("sondageSeuilDebatPct" BETWEEN 50 AND 99);

ALTER TABLE "polls" ADD CONSTRAINT "polls_question_length_check" CHECK (char_length("question") BETWEEN 1 AND 200);
ALTER TABLE "polls" ADD CONSTRAINT "polls_ends_after_created_check" CHECK ("endsAt" > "createdAt");
ALTER TABLE "polls" ADD CONSTRAINT "polls_closed_after_created_check" CHECK ("closedAt" IS NULL OR "closedAt" >= "createdAt");
ALTER TABLE "polls" ADD CONSTRAINT "polls_dates_not_multiple_check" CHECK (NOT ("format" = 'DATES' AND "multiple"));
-- Secret : un sondage anonyme ne montre jamais de resultats avant la fin (sinon fuite par difference entre deux consultations).
ALTER TABLE "polls" ADD CONSTRAINT "polls_anonymous_results_at_end_check" CHECK (NOT ("anonyme" AND "resultatsApresReponse"));

ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_position_check" CHECK ("position" BETWEEN 0 AND 9);
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_shape_check" CHECK (
  ("label" IS NOT NULL AND char_length("label") BETWEEN 1 AND 100 AND "startsAt" IS NULL AND "endsAt" IS NULL)
  OR ("label" IS NULL AND "startsAt" IS NOT NULL AND ("endsAt" IS NULL OR "endsAt" > "startsAt"))
);

-- Index partiels des balayages (diffusions jamais terminees).
CREATE INDEX "polls_publish_pending_idx" ON "polls"("createdAt") WHERE "publishNotifiedAt" IS NULL;
CREATE INDEX "polls_reminder_due_idx" ON "polls"("reminderAt") WHERE "reminderAt" IS NOT NULL AND "reminderSentAt" IS NULL;
CREATE INDEX "polls_results_pending_idx" ON "polls"("endsAt") WHERE "resultsNotifiedAt" IS NULL;
