-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('REPONSE_CONTRIBUTION', 'VOTE_FINAL_OUVERT', 'RESULTATS_DISPONIBLES', 'COMPTE_RENDU_A_RELIRE', 'DESIGNATION_RESPONSABLE', 'AIDE_PROPOSEE', 'NOUVELLE_DEMANDE_ADHESION', 'ADHESION_DECISION', 'SANCTION_APPLIQUEE', 'CONTENU_MASQUE');

-- CreateEnum
CREATE TYPE "NotificationCanalEmail" AS ENUM ('TOUTES', 'IMPORTANTES', 'AUCUNE');

-- CreateEnum
CREATE TYPE "GroupNotificationMode" AS ENUM ('DEFAUT', 'IMPORTANTES', 'AUCUNE');

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "sujetId" TEXT,
    "type" "NotificationType" NOT NULL,
    "titre" TEXT NOT NULL,
    "lienUrl" TEXT NOT NULL,
    "important" BOOLEAN NOT NULL DEFAULT false,
    "groupedCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "luAt" TIMESTAMP(3),
    "emailEnvoyeAt" TIMESTAMP(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "userId" TEXT NOT NULL,
    "canalEmail" "NotificationCanalEmail" NOT NULL DEFAULT 'IMPORTANTES',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "group_notification_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "mode" "GroupNotificationMode" NOT NULL DEFAULT 'DEFAUT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_userId_luAt_createdAt_idx" ON "notifications"("userId", "luAt", "createdAt");

-- CreateIndex
CREATE INDEX "notifications_userId_type_groupId_sujetId_luAt_idx" ON "notifications"("userId", "type", "groupId", "sujetId", "luAt");

-- CreateIndex
CREATE INDEX "notifications_groupId_idx" ON "notifications"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "group_notification_preferences_userId_groupId_key" ON "group_notification_preferences"("userId", "groupId");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_notification_preferences" ADD CONSTRAINT "group_notification_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_notification_preferences" ADD CONSTRAINT "group_notification_preferences_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
