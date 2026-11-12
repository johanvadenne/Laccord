-- CreateEnum
CREATE TYPE "AnonymatMode" AS ENUM ('NOMINATIF', 'ANONYME', 'MIXTE');

-- CreateEnum
CREATE TYPE "SignalementContentType" AS ENUM ('ARGUMENT', 'QUESTION', 'PROBLEME', 'CHOIX');

-- CreateEnum
CREATE TYPE "SignalementMotif" AS ENUM ('INSULTE', 'HORS_SUJET', 'INFO_FAUSSE', 'DONNEES_PERSO', 'AUTRE');

-- CreateEnum
CREATE TYPE "SignalementStatut" AS ENUM ('EN_ATTENTE', 'TRAITE');

-- CreateEnum
CREATE TYPE "SignalementAction" AS ENUM ('MASQUE', 'RETABLI', 'IGNORE');

-- CreateEnum
CREATE TYPE "SanctionNiveau" AS ENUM ('AVERTISSEMENT', 'RESTRICTION', 'SUSPENSION', 'EXCLUSION');

-- CreateEnum
CREATE TYPE "ContestationStatut" AS ENUM ('AUCUNE', 'EN_ATTENTE', 'MAINTENUE', 'REDUITE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "ModerationJournalType" AS ENUM ('SIGNALEMENT_TRAITE', 'SANCTION_APPLIQUEE', 'CONTESTATION_EXAMINEE', 'IDENTITE_REVELEE', 'PARAMETRE_MODIFIE');

-- AlterTable
ALTER TABLE "arguments" ADD COLUMN     "estAnonyme" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueAt" TIMESTAMP(3),
ADD COLUMN     "masqueAutomatique" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueByUserId" TEXT,
ADD COLUMN     "masqueMotif" TEXT;

-- AlterTable
ALTER TABLE "choix" ADD COLUMN     "estAnonyme" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueAt" TIMESTAMP(3),
ADD COLUMN     "masqueAutomatique" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueByUserId" TEXT,
ADD COLUMN     "masqueMotif" TEXT;

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "anonymatMode" "AnonymatMode" NOT NULL DEFAULT 'NOMINATIF',
ADD COLUMN     "seuilMasquageAuto" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "exclu" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "problemes" ADD COLUMN     "estAnonyme" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueAt" TIMESTAMP(3),
ADD COLUMN     "masqueAutomatique" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueByUserId" TEXT,
ADD COLUMN     "masqueMotif" TEXT;

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "estAnonyme" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueAt" TIMESTAMP(3),
ADD COLUMN     "masqueAutomatique" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "masqueByUserId" TEXT,
ADD COLUMN     "masqueMotif" TEXT;

-- AlterTable
ALTER TABLE "sujets" ADD COLUMN     "anonymatMode" "AnonymatMode";

-- CreateTable
CREATE TABLE "sujet_pseudonymes" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sujet_pseudonymes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signalements" (
    "id" TEXT NOT NULL,
    "contentType" "SignalementContentType" NOT NULL,
    "contentId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "motif" "SignalementMotif" NOT NULL,
    "commentaire" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "statut" "SignalementStatut" NOT NULL DEFAULT 'EN_ATTENTE',
    "traiteAt" TIMESTAMP(3),
    "traiteByUserId" TEXT,
    "actionPrise" "SignalementAction",
    "identiteReveleeAt" TIMESTAMP(3),
    "identiteReveleeByUserId" TEXT,

    CONSTRAINT "signalements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sanctions" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "niveau" "SanctionNiveau" NOT NULL,
    "motif" TEXT NOT NULL,
    "dureeJours" INTEGER,
    "sujetId" TEXT,
    "expireAt" TIMESTAMP(3),
    "appliedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contestationCommentaire" TEXT,
    "contestationStatut" "ContestationStatut" NOT NULL DEFAULT 'AUCUNE',
    "contestationAt" TIMESTAMP(3),
    "contestationExamineByUserId" TEXT,
    "contestationReponse" TEXT,

    CONSTRAINT "sanctions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_journal_entries" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "type" "ModerationJournalType" NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "resumeJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sujet_pseudonymes_sujetId_userId_key" ON "sujet_pseudonymes"("sujetId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "sujet_pseudonymes_sujetId_numero_key" ON "sujet_pseudonymes"("sujetId", "numero");

-- CreateIndex
CREATE INDEX "signalements_groupId_statut_idx" ON "signalements"("groupId", "statut");

-- CreateIndex
CREATE INDEX "signalements_contentType_contentId_idx" ON "signalements"("contentType", "contentId");

-- CreateIndex
CREATE UNIQUE INDEX "signalements_contentType_contentId_reporterUserId_key" ON "signalements"("contentType", "contentId", "reporterUserId");

-- CreateIndex
CREATE INDEX "sanctions_groupId_userId_idx" ON "sanctions"("groupId", "userId");

-- CreateIndex
CREATE INDEX "sanctions_userId_niveau_expireAt_idx" ON "sanctions"("userId", "niveau", "expireAt");

-- CreateIndex
CREATE INDEX "sanctions_sujetId_userId_niveau_expireAt_idx" ON "sanctions"("sujetId", "userId", "niveau", "expireAt");

-- CreateIndex
CREATE INDEX "moderation_journal_entries_groupId_createdAt_idx" ON "moderation_journal_entries"("groupId", "createdAt");

-- AddForeignKey
ALTER TABLE "sujet_pseudonymes" ADD CONSTRAINT "sujet_pseudonymes_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sanctions" ADD CONSTRAINT "sanctions_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sanctions" ADD CONSTRAINT "sanctions_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_journal_entries" ADD CONSTRAINT "moderation_journal_entries_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

