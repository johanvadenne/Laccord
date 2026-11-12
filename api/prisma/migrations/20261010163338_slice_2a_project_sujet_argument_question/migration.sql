-- CreateEnum
CREATE TYPE "SujetStatus" AS ENUM ('EN_ATTENTE_VALIDATION', 'PROPOSE', 'VOTE_INTERET', 'DEBAT', 'RELECTURE', 'VOTE_FINAL', 'VALIDE', 'REFUSE_AU_VOTE', 'REALISATION', 'TERMINE', 'PAS_RETENU', 'REFUSE');

-- CreateEnum
CREATE TYPE "AvisValeur" AS ENUM ('POUR', 'CONTRE', 'SANS_AVIS');

-- CreateEnum
CREATE TYPE "VoteInteretValeur" AS ENUM ('OUI', 'NON');

-- CreateEnum
CREATE TYPE "ArgumentOrientation" AS ENUM ('POUR', 'CONTRE');

-- CreateEnum
CREATE TYPE "ArgumentReactionType" AS ENUM ('D_ACCORD', 'PAS_D_ACCORD');

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('OUVERTE', 'REPONDUE', 'SANS_REPONSE');

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pourquoi" TEXT,
    "quoi" TEXT,
    "qui" TEXT,
    "quand" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sujets" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "status" "SujetStatus" NOT NULL DEFAULT 'EN_ATTENTE_VALIDATION',
    "voteInteretOuvertAt" TIMESTAMP(3),
    "voteInteretDeadlineAt" TIMESTAMP(3),
    "debatOuvertAt" TIMESTAMP(3),
    "debatDeadlineAt" TIMESTAMP(3),
    "refusMotif" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sujets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sujet_avis" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "valeur" "AvisValeur" NOT NULL,
    "firstGivenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sujet_avis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "votes_interet" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "valeur" "VoteInteretValeur" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "votes_interet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arguments" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "orientation" "ArgumentOrientation" NOT NULL,
    "text" TEXT,
    "detail" TEXT,
    "linkedFromArgumentId" TEXT,
    "withdrawnAt" TIMESTAMP(3),
    "withdrawnTextCleared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "arguments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "argument_reactions" (
    "id" TEXT NOT NULL,
    "argumentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "ArgumentReactionType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "argument_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "argument_replies" (
    "id" TEXT NOT NULL,
    "argumentId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "argument_replies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "status" "QuestionStatus" NOT NULL DEFAULT 'OUVERTE',
    "retainedResponseId" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedByUserId" TEXT,
    "closureComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_interests" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_responses" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_response_supports" (
    "id" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_response_supports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sujet_suivis" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sujet_suivis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_groupId_idx" ON "projects"("groupId");

-- CreateIndex
CREATE INDEX "sujets_projectId_idx" ON "sujets"("projectId");

-- CreateIndex
CREATE INDEX "sujets_groupId_status_idx" ON "sujets"("groupId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sujet_avis_sujetId_userId_key" ON "sujet_avis"("sujetId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "votes_interet_sujetId_userId_key" ON "votes_interet"("sujetId", "userId");

-- CreateIndex
CREATE INDEX "arguments_sujetId_orientation_idx" ON "arguments"("sujetId", "orientation");

-- CreateIndex
CREATE UNIQUE INDEX "argument_reactions_argumentId_userId_key" ON "argument_reactions"("argumentId", "userId");

-- CreateIndex
CREATE INDEX "argument_replies_argumentId_idx" ON "argument_replies"("argumentId");

-- CreateIndex
CREATE INDEX "questions_sujetId_idx" ON "questions"("sujetId");

-- CreateIndex
CREATE UNIQUE INDEX "question_interests_questionId_userId_key" ON "question_interests"("questionId", "userId");

-- CreateIndex
CREATE INDEX "question_responses_questionId_idx" ON "question_responses"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "question_response_supports_responseId_userId_key" ON "question_response_supports"("responseId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "sujet_suivis_sujetId_userId_key" ON "sujet_suivis"("sujetId", "userId");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sujets" ADD CONSTRAINT "sujets_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sujet_avis" ADD CONSTRAINT "sujet_avis_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes_interet" ADD CONSTRAINT "votes_interet_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arguments" ADD CONSTRAINT "arguments_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "argument_reactions" ADD CONSTRAINT "argument_reactions_argumentId_fkey" FOREIGN KEY ("argumentId") REFERENCES "arguments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "argument_replies" ADD CONSTRAINT "argument_replies_argumentId_fkey" FOREIGN KEY ("argumentId") REFERENCES "arguments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_interests" ADD CONSTRAINT "question_interests_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_responses" ADD CONSTRAINT "question_responses_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_response_supports" ADD CONSTRAINT "question_response_supports_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "question_responses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sujet_suivis" ADD CONSTRAINT "sujet_suivis_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
