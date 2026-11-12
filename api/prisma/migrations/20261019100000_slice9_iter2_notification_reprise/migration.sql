-- AlterTable : revendication de la diffusion (reprise apres crash) et cle de deduplication des notifications d'annonce.
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "notifyClaimedAt" TIMESTAMP(3);

ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "announcementId" TEXT;

-- Une seule notification par (personne, annonce) : les NULL sont distincts en Postgres, les autres types ne sont pas concernes.
CREATE UNIQUE INDEX IF NOT EXISTS "notifications_userId_announcementId_key" ON "notifications"("userId", "announcementId");

-- Si l'annonce disparait, l'historique de notification reste (reference mise a NULL).
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "announcements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
