-- CreateIndex
CREATE INDEX "notifications_userId_groupId_createdAt_idx" ON "notifications"("userId", "groupId", "createdAt" DESC);
