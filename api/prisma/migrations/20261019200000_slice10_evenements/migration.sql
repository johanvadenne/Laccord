-- CreateEnum
CREATE TYPE "EventCategory" AS ENUM ('FETE', 'REUNION', 'CHANTIER', 'SORTIE', 'AUTRE');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('PROPOSE', 'PUBLIE', 'REFUSE', 'ANNULE');

-- CreateEnum
CREATE TYPE "EventParticipantsVisibility" AS ENUM ('LISTE', 'NOMBRE');

-- CreateEnum
CREATE TYPE "EventResponseKind" AS ENUM ('VIENT', 'PEUT_ETRE', 'NE_VIENT_PAS', 'EN_ATTENTE');

-- CreateEnum
CREATE TYPE "EventNoticeKind" AS ENUM ('PROPOSE', 'PUBLIE', 'MODIFIE', 'ANNULE', 'REFUSE');

-- AlterEnum


ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_PUBLIE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_MODIFIE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_ANNULE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_RAPPEL';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_PLACE_LIBEREE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_PROPOSE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'EVENEMENT_DECISION';

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "dedupKey" TEXT;

-- CreateTable
CREATE TABLE "events" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "projectId" TEXT,
    "organizerUserId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "categorie" "EventCategory" NOT NULL DEFAULT 'AUTRE',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "lieu" TEXT,
    "inscriptionActive" BOOLEAN NOT NULL DEFAULT true,
    "placesMax" INTEGER,
    "repondreAvant" TIMESTAMP(3),
    "listeAttenteActive" BOOLEAN NOT NULL DEFAULT false,
    "visibiliteParticipants" "EventParticipantsVisibility" NOT NULL DEFAULT 'LISTE',
    "status" "EventStatus" NOT NULL DEFAULT 'PUBLIE',
    "motifRefus" TEXT,
    "motifAnnulation" TEXT,
    "annuleAt" TIMESTAMP(3),
    "noticeRevision" INTEGER NOT NULL DEFAULT 1,
    "noticedRevision" INTEGER NOT NULL DEFAULT 0,
    "noticeKind" "EventNoticeKind" NOT NULL DEFAULT 'PUBLIE',
    "noticeDetail" JSONB,
    "noticeClaimedAt" TIMESTAMP(3),
    "rappelAt" TIMESTAMP(3),
    "rappelEnvoyeAt" TIMESTAMP(3),
    "rappelClaimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_responses" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reponse" "EventResponseKind" NOT NULL,
    "personnes" INTEGER NOT NULL DEFAULT 1,
    "respondedAt" TIMESTAMP(3) NOT NULL,
    "promuAt" TIMESTAMP(3),
    "promuNotifieAt" TIMESTAMP(3),

    CONSTRAINT "event_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "events_groupId_startsAt_idx" ON "events"("groupId", "startsAt");

-- CreateIndex
CREATE INDEX "events_projectId_idx" ON "events"("projectId");

-- CreateIndex
CREATE INDEX "events_organizerUserId_idx" ON "events"("organizerUserId");

-- CreateIndex
CREATE INDEX "events_createdByUserId_createdAt_idx" ON "events"("createdByUserId", "createdAt");

-- CreateIndex
CREATE INDEX "event_responses_userId_idx" ON "event_responses"("userId");

-- CreateIndex
CREATE INDEX "event_responses_eventId_reponse_respondedAt_idx" ON "event_responses"("eventId", "reponse", "respondedAt");

-- CreateIndex
CREATE UNIQUE INDEX "event_responses_eventId_userId_key" ON "event_responses"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_dedupKey_key" ON "notifications"("userId", "dedupKey");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_organizerUserId_fkey" FOREIGN KEY ("organizerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_responses" ADD CONSTRAINT "event_responses_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_responses" ADD CONSTRAINT "event_responses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Invariants gardes par la base (le domaine valide deja : la base a le dernier mot).
ALTER TABLE "events" ADD CONSTRAINT "events_ends_after_start" CHECK ("endsAt" IS NULL OR "endsAt" > "startsAt");
ALTER TABLE "events" ADD CONSTRAINT "events_places_positive" CHECK ("placesMax" IS NULL OR "placesMax" >= 1);
ALTER TABLE "events" ADD CONSTRAINT "events_respond_before_start" CHECK ("repondreAvant" IS NULL OR "repondreAvant" <= "startsAt");
ALTER TABLE "events" ADD CONSTRAINT "events_waitlist_needs_places" CHECK (NOT "listeAttenteActive" OR "placesMax" IS NOT NULL);
ALTER TABLE "events" ADD CONSTRAINT "events_lengths" CHECK (
  char_length("titre") BETWEEN 1 AND 120
  AND ("description" IS NULL OR char_length("description") <= 5000)
  AND ("lieu" IS NULL OR char_length("lieu") <= 200)
  AND ("motifRefus" IS NULL OR char_length("motifRefus") <= 500)
  AND ("motifAnnulation" IS NULL OR char_length("motifAnnulation") <= 500)
);
ALTER TABLE "event_responses" ADD CONSTRAINT "event_responses_personnes_range" CHECK ("personnes" BETWEEN 1 AND 20);

-- Index partiels des balayages (reprise apres crash) : Prisma ne sait pas les decrire.
CREATE INDEX IF NOT EXISTS "events_notice_pending_idx" ON "events"("updatedAt") WHERE "noticedRevision" < "noticeRevision";
CREATE INDEX IF NOT EXISTS "events_rappel_due_idx" ON "events"("rappelAt") WHERE "rappelAt" IS NOT NULL AND "rappelEnvoyeAt" IS NULL AND "status" = 'PUBLIE';
CREATE INDEX IF NOT EXISTS "event_responses_promotion_pending_idx" ON "event_responses"("promuAt") WHERE "promuAt" IS NOT NULL AND "promuNotifieAt" IS NULL;
