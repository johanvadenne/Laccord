-- CreateIndex
CREATE INDEX "arguments_linkedFromArgumentId_idx" ON "arguments"("linkedFromArgumentId");

-- AddForeignKey
ALTER TABLE "arguments" ADD CONSTRAINT "arguments_linkedFromArgumentId_fkey" FOREIGN KEY ("linkedFromArgumentId") REFERENCES "arguments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
