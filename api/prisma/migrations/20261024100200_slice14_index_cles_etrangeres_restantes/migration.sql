-- Tranche 14 : index sur les cinq clés étrangères existantes qui n'en avaient pas en tête (jointures, ON DELETE).
-- Additive, sans effet sur les données.
CREATE INDEX "choix_avis_rapide_optionId_idx" ON "choix_avis_rapide"("optionId");
CREATE INDEX "choix_vote_options_optionId_idx" ON "choix_vote_options"("optionId");
CREATE INDEX "invitations_createdByUserId_idx" ON "invitations"("createdByUserId");
CREATE INDEX "invitations_groupId_idx" ON "invitations"("groupId");
CREATE INDEX "notifications_announcementId_idx" ON "notifications"("announcementId");
