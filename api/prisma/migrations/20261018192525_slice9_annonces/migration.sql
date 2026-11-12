-- CreateEnum
CREATE TYPE "AnnouncementLevel" AS ENUM ('INFORMATION', 'IMPORTANT', 'URGENT');

-- AlterEnum (IF NOT EXISTS : rejouable)
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ANNONCE_PUBLIEE';

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "annonceDureeJours" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "annonceLectureImportant" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "annonceLectureInformation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "annonceLectureUrgent" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "moderateursPeuventPublierUrgent" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "announcements" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "projectId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "niveau" "AnnouncementLevel" NOT NULL DEFAULT 'INFORMATION',
    "epingleeAt" TIMESTAMP(3),
    "publishAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "readConfirmationRequired" BOOLEAN NOT NULL DEFAULT false,
    "retireeAt" TIMESTAMP(3),
    "retireeParUserId" TEXT,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_views" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vuLeAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "announcement_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_read_confirmations" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "confirmeLeAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "announcement_read_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "announcements_groupId_publishAt_idx" ON "announcements"("groupId", "publishAt");

-- CreateIndex
CREATE INDEX "announcements_projectId_idx" ON "announcements"("projectId");

-- CreateIndex
CREATE INDEX "announcements_createdByUserId_idx" ON "announcements"("createdByUserId");

-- CreateIndex
CREATE INDEX "announcements_notifiedAt_publishAt_idx" ON "announcements"("notifiedAt", "publishAt");

-- CreateIndex
CREATE INDEX "announcement_views_userId_idx" ON "announcement_views"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_views_announcementId_userId_key" ON "announcement_views"("announcementId", "userId");

-- CreateIndex
CREATE INDEX "announcement_read_confirmations_userId_idx" ON "announcement_read_confirmations"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_read_confirmations_announcementId_userId_key" ON "announcement_read_confirmations"("announcementId", "userId");

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_views" ADD CONSTRAINT "announcement_views_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_views" ADD CONSTRAINT "announcement_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_read_confirmations" ADD CONSTRAINT "announcement_read_confirmations_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_read_confirmations" ADD CONSTRAINT "announcement_read_confirmations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Une date de fin est toujours strictement posterieure a la publication (invariant garanti en base).
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_ends_after_publish" CHECK ("endsAt" IS NULL OR "endsAt" > "publishAt");

-- Un titre et un texte non vides, bornes (le domaine valide deja, la base garde le dernier mot).
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_lengths" CHECK (char_length("titre") BETWEEN 1 AND 120 AND char_length("texte") BETWEEN 1 AND 5000);
