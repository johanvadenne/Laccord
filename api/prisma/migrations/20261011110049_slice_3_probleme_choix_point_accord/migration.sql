-- CreateEnum
CREATE TYPE "ProblemeStatus" AS ENUM ('OUVERT', 'RESOLU', 'NON_RESOLU');

-- CreateEnum
CREATE TYPE "ProblemeAvisValeur" AS ENUM ('OUI', 'NON', 'JE_NE_SAIS_PAS');

-- CreateEnum
CREATE TYPE "ChoixStatus" AS ENUM ('DISCUSSION', 'VOTE', 'OPTION_RETENUE', 'NON_DETERMINE');

-- CreateEnum
CREATE TYPE "ChoixAvantageInconvenientType" AS ENUM ('AVANTAGE', 'INCONVENIENT');

-- CreateEnum
CREATE TYPE "ChoixReactionType" AS ENUM ('D_ACCORD', 'PAS_D_ACCORD');

-- CreateEnum
CREATE TYPE "PointAccordStatut" AS ENUM ('EN_COURS', 'VALIDE');

-- CreateTable
CREATE TABLE "problemes" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "status" "ProblemeStatus" NOT NULL DEFAULT 'OUVERT',
    "retainedSolutionId" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedByUserId" TEXT,
    "closureComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "problemes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "probleme_avis" (
    "id" TEXT NOT NULL,
    "problemeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "valeur" "ProblemeAvisValeur" NOT NULL,
    "firstGivenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "probleme_avis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solutions" (
    "id" TEXT NOT NULL,
    "problemeId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "parentSolutionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solution_supports" (
    "id" TEXT NOT NULL,
    "solutionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solution_supports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solution_replies" (
    "id" TEXT NOT NULL,
    "solutionId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solution_replies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "status" "ChoixStatus" NOT NULL DEFAULT 'DISCUSSION',
    "voteDebutAt" TIMESTAMP(3) NOT NULL,
    "voteDeadlineAt" TIMESTAMP(3),
    "retainedOptionId" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix_options" (
    "id" TEXT NOT NULL,
    "choixId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix_avantages_inconvenients" (
    "id" TEXT NOT NULL,
    "choixOptionId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "type" "ChoixAvantageInconvenientType" NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_avantages_inconvenients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix_ai_reactions" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "ChoixReactionType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_ai_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix_avis_rapide" (
    "id" TEXT NOT NULL,
    "choixId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "optionId" TEXT,
    "jeNeSaisPas" BOOLEAN NOT NULL DEFAULT false,
    "firstGivenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_avis_rapide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix_votes" (
    "id" TEXT NOT NULL,
    "choixId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lesDeuxConvient" BOOLEAN NOT NULL DEFAULT false,
    "aucuneConvient" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "choix_vote_options" (
    "id" TEXT NOT NULL,
    "voteId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "choix_vote_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "points_accord" (
    "id" TEXT NOT NULL,
    "argumentId" TEXT NOT NULL,
    "statut" "PointAccordStatut" NOT NULL DEFAULT 'EN_COURS',
    "validatedAt" TIMESTAMP(3),
    "validatedByUserId" TEXT,
    "snapshotPourDAccord" INTEGER,
    "snapshotPourPasDAccord" INTEGER,
    "snapshotContreDAccord" INTEGER,
    "snapshotContrePasDAccord" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "points_accord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "problemes_sujetId_idx" ON "problemes"("sujetId");

-- CreateIndex
CREATE UNIQUE INDEX "probleme_avis_problemeId_userId_key" ON "probleme_avis"("problemeId", "userId");

-- CreateIndex
CREATE INDEX "solutions_problemeId_idx" ON "solutions"("problemeId");

-- CreateIndex
CREATE INDEX "solutions_parentSolutionId_idx" ON "solutions"("parentSolutionId");

-- CreateIndex
CREATE UNIQUE INDEX "solution_supports_solutionId_userId_key" ON "solution_supports"("solutionId", "userId");

-- CreateIndex
CREATE INDEX "solution_replies_solutionId_idx" ON "solution_replies"("solutionId");

-- CreateIndex
CREATE INDEX "choix_sujetId_idx" ON "choix"("sujetId");

-- CreateIndex
CREATE INDEX "choix_options_choixId_idx" ON "choix_options"("choixId");

-- CreateIndex
CREATE INDEX "choix_avantages_inconvenients_choixOptionId_type_idx" ON "choix_avantages_inconvenients"("choixOptionId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "choix_ai_reactions_itemId_userId_key" ON "choix_ai_reactions"("itemId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "choix_avis_rapide_choixId_userId_key" ON "choix_avis_rapide"("choixId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "choix_votes_choixId_userId_key" ON "choix_votes"("choixId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "choix_vote_options_voteId_optionId_key" ON "choix_vote_options"("voteId", "optionId");

-- CreateIndex
CREATE UNIQUE INDEX "points_accord_argumentId_key" ON "points_accord"("argumentId");

-- AddForeignKey
ALTER TABLE "problemes" ADD CONSTRAINT "problemes_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "probleme_avis" ADD CONSTRAINT "probleme_avis_problemeId_fkey" FOREIGN KEY ("problemeId") REFERENCES "problemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solutions" ADD CONSTRAINT "solutions_problemeId_fkey" FOREIGN KEY ("problemeId") REFERENCES "problemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solutions" ADD CONSTRAINT "solutions_parentSolutionId_fkey" FOREIGN KEY ("parentSolutionId") REFERENCES "solutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solution_supports" ADD CONSTRAINT "solution_supports_solutionId_fkey" FOREIGN KEY ("solutionId") REFERENCES "solutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solution_replies" ADD CONSTRAINT "solution_replies_solutionId_fkey" FOREIGN KEY ("solutionId") REFERENCES "solutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix" ADD CONSTRAINT "choix_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_options" ADD CONSTRAINT "choix_options_choixId_fkey" FOREIGN KEY ("choixId") REFERENCES "choix"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_avantages_inconvenients" ADD CONSTRAINT "choix_avantages_inconvenients_choixOptionId_fkey" FOREIGN KEY ("choixOptionId") REFERENCES "choix_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_ai_reactions" ADD CONSTRAINT "choix_ai_reactions_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "choix_avantages_inconvenients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_avis_rapide" ADD CONSTRAINT "choix_avis_rapide_choixId_fkey" FOREIGN KEY ("choixId") REFERENCES "choix"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_avis_rapide" ADD CONSTRAINT "choix_avis_rapide_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "choix_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_votes" ADD CONSTRAINT "choix_votes_choixId_fkey" FOREIGN KEY ("choixId") REFERENCES "choix"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_vote_options" ADD CONSTRAINT "choix_vote_options_voteId_fkey" FOREIGN KEY ("voteId") REFERENCES "choix_votes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "choix_vote_options" ADD CONSTRAINT "choix_vote_options_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "choix_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_accord" ADD CONSTRAINT "points_accord_argumentId_fkey" FOREIGN KEY ("argumentId") REFERENCES "arguments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
