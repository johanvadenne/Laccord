-- AlterTable
ALTER TABLE "polls" ADD COLUMN     "debatSujetId" TEXT,
ADD COLUMN     "evenementId" TEXT;

-- CreateIndex
CREATE INDEX "polls_debatSujetId_idx" ON "polls"("debatSujetId");

-- CreateIndex
CREATE INDEX "polls_evenementId_idx" ON "polls"("evenementId");

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_debatSujetId_fkey" FOREIGN KEY ("debatSujetId") REFERENCES "sujets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_evenementId_fkey" FOREIGN KEY ("evenementId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

