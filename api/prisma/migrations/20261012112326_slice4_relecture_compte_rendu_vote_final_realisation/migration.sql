-- CreateEnum
CREATE TYPE "CompteRenduStatut" AS ENUM ('BROUILLON', 'EN_RELECTURE', 'APPROUVE');

-- CreateEnum
CREATE TYPE "CompteRenduNoteType" AS ENUM ('INTRODUCTION', 'CONCLUSION', 'NOTE');

-- CreateEnum
CREATE TYPE "CompteRenduSignalementMotif" AS ENUM ('ERREUR', 'OUBLI', 'REFORMULATION', 'AUTRE');

-- CreateEnum
CREATE TYPE "CompteRenduSignalementReponseStatut" AS ENUM ('EN_ATTENTE', 'CORRIGE', 'NON_CORRIGE');

-- CreateEnum
CREATE TYPE "VoteFinalValeur" AS ENUM ('POUR', 'CONTRE', 'ABSTENTION');

-- CreateEnum
CREATE TYPE "ResponsableStatut" AS ENUM ('PROPOSE', 'ACCEPTE', 'REFUSE');

-- CreateEnum
CREATE TYPE "TacheType" AS ENUM ('SIMPLE', 'LIEU', 'BENEVOLES');

-- CreateEnum
CREATE TYPE "TacheStatut" AS ENUM ('A_FAIRE', 'EN_COURS', 'FAIT');

-- CreateEnum
CREATE TYPE "TacheAideStatut" AS ENUM ('PROPOSE', 'ACCEPTE', 'DECLINE');

-- CreateEnum
CREATE TYPE "TacheLieuNiveau" AS ENUM ('PAYS', 'REGION', 'DEPARTEMENT', 'VILLE', 'ADRESSE');

-- AlterTable
ALTER TABLE "sujets" ADD COLUMN     "relectureDeadline" TIMESTAMP(3),
ADD COLUMN     "voteFinalDeadline" TIMESTAMP(3),
ADD COLUMN     "voteFinalOuvertAt" TIMESTAMP(3),
ADD COLUMN     "voteFinalProlongeAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "comptes_rendus" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "statut" "CompteRenduStatut" NOT NULL DEFAULT 'BROUILLON',
    "contenuOrigine" JSONB NOT NULL,
    "contenuActuel" JSONB NOT NULL,
    "relectureDeadline" TIMESTAMP(3),
    "approuveAt" TIMESTAMP(3),
    "approuveByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comptes_rendus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compte_rendu_notes" (
    "id" TEXT NOT NULL,
    "compteRenduId" TEXT NOT NULL,
    "type" "CompteRenduNoteType" NOT NULL,
    "text" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compte_rendu_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compte_rendu_retraits" (
    "id" TEXT NOT NULL,
    "compteRenduId" TEXT NOT NULL,
    "sectionCle" TEXT NOT NULL,
    "ligneCle" TEXT NOT NULL,
    "retireByUserId" TEXT NOT NULL,
    "retireAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compte_rendu_retraits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compte_rendu_signalements" (
    "id" TEXT NOT NULL,
    "compteRenduId" TEXT NOT NULL,
    "sectionCle" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "motif" "CompteRenduSignalementMotif" NOT NULL,
    "commentaire" TEXT NOT NULL,
    "reponseAdmin" TEXT,
    "reponseStatut" "CompteRenduSignalementReponseStatut" NOT NULL DEFAULT 'EN_ATTENTE',
    "repondByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compte_rendu_signalements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "votes_finaux" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "valeur" "VoteFinalValeur" NOT NULL,
    "commentaire" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commentaireMasqueAt" TIMESTAMP(3),
    "commentaireMasqueMotif" TEXT,
    "commentaireMasqueByUserId" TEXT,

    CONSTRAINT "votes_finaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "responsables" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "statut" "ResponsableStatut" NOT NULL DEFAULT 'PROPOSE',
    "proposedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "responsables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taches" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "type" "TacheType" NOT NULL DEFAULT 'SIMPLE',
    "description" TEXT,
    "statut" "TacheStatut" NOT NULL DEFAULT 'A_FAIRE',
    "echeance" TIMESTAMP(3),
    "chercheDeLAide" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "taches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_responsables" (
    "id" TEXT NOT NULL,
    "tacheId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "estCoResponsable" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tache_responsables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_aides" (
    "id" TEXT NOT NULL,
    "tacheId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "statut" "TacheAideStatut" NOT NULL DEFAULT 'PROPOSE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "tache_aides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_lieux" (
    "id" TEXT NOT NULL,
    "tacheId" TEXT NOT NULL,
    "niveau" "TacheLieuNiveau" NOT NULL,
    "lieuTexte" TEXT NOT NULL,
    "nomLieu" TEXT,
    "precisions" TEXT,

    CONSTRAINT "tache_lieux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_benevoles_creneaux" (
    "id" TEXT NOT NULL,
    "tacheId" TEXT NOT NULL,
    "debut" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3) NOT NULL,
    "placesDisponibles" INTEGER NOT NULL,

    CONSTRAINT "tache_benevoles_creneaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_benevoles_inscriptions" (
    "id" TEXT NOT NULL,
    "creneauId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quantite" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tache_benevoles_inscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tache_nouvelles" (
    "id" TEXT NOT NULL,
    "tacheId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tache_nouvelles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "comptes_rendus_sujetId_key" ON "comptes_rendus"("sujetId");

-- CreateIndex
CREATE INDEX "compte_rendu_notes_compteRenduId_idx" ON "compte_rendu_notes"("compteRenduId");

-- CreateIndex
CREATE UNIQUE INDEX "compte_rendu_retraits_compteRenduId_sectionCle_ligneCle_key" ON "compte_rendu_retraits"("compteRenduId", "sectionCle", "ligneCle");

-- CreateIndex
CREATE INDEX "compte_rendu_signalements_compteRenduId_idx" ON "compte_rendu_signalements"("compteRenduId");

-- CreateIndex
CREATE UNIQUE INDEX "votes_finaux_sujetId_userId_key" ON "votes_finaux"("sujetId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "responsables_sujetId_userId_key" ON "responsables"("sujetId", "userId");

-- CreateIndex
CREATE INDEX "taches_sujetId_idx" ON "taches"("sujetId");

-- CreateIndex
CREATE UNIQUE INDEX "tache_responsables_tacheId_userId_key" ON "tache_responsables"("tacheId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "tache_aides_tacheId_userId_key" ON "tache_aides"("tacheId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "tache_lieux_tacheId_key" ON "tache_lieux"("tacheId");

-- CreateIndex
CREATE INDEX "tache_benevoles_creneaux_tacheId_idx" ON "tache_benevoles_creneaux"("tacheId");

-- CreateIndex
CREATE UNIQUE INDEX "tache_benevoles_inscriptions_creneauId_userId_key" ON "tache_benevoles_inscriptions"("creneauId", "userId");

-- CreateIndex
CREATE INDEX "tache_nouvelles_tacheId_idx" ON "tache_nouvelles"("tacheId");

-- AddForeignKey
ALTER TABLE "comptes_rendus" ADD CONSTRAINT "comptes_rendus_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compte_rendu_notes" ADD CONSTRAINT "compte_rendu_notes_compteRenduId_fkey" FOREIGN KEY ("compteRenduId") REFERENCES "comptes_rendus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compte_rendu_retraits" ADD CONSTRAINT "compte_rendu_retraits_compteRenduId_fkey" FOREIGN KEY ("compteRenduId") REFERENCES "comptes_rendus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compte_rendu_signalements" ADD CONSTRAINT "compte_rendu_signalements_compteRenduId_fkey" FOREIGN KEY ("compteRenduId") REFERENCES "comptes_rendus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes_finaux" ADD CONSTRAINT "votes_finaux_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "responsables" ADD CONSTRAINT "responsables_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_responsables" ADD CONSTRAINT "tache_responsables_tacheId_fkey" FOREIGN KEY ("tacheId") REFERENCES "taches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_aides" ADD CONSTRAINT "tache_aides_tacheId_fkey" FOREIGN KEY ("tacheId") REFERENCES "taches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_lieux" ADD CONSTRAINT "tache_lieux_tacheId_fkey" FOREIGN KEY ("tacheId") REFERENCES "taches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_benevoles_creneaux" ADD CONSTRAINT "tache_benevoles_creneaux_tacheId_fkey" FOREIGN KEY ("tacheId") REFERENCES "taches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_benevoles_inscriptions" ADD CONSTRAINT "tache_benevoles_inscriptions_creneauId_fkey" FOREIGN KEY ("creneauId") REFERENCES "tache_benevoles_creneaux"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tache_nouvelles" ADD CONSTRAINT "tache_nouvelles_tacheId_fkey" FOREIGN KEY ("tacheId") REFERENCES "taches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

