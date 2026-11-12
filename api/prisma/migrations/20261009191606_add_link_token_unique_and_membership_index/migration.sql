-- DropIndex
-- Redondant : prefixe strict de "auth_requests_email_createdAt_idx" ci-dessous.
DROP INDEX "auth_requests_email_idx";

-- CreateIndex
-- Le jeton de lien (hache) doit etre unique : garantie d'integrite en plus de
-- l'indexation deja implicite pour les recherches par findAuthRequestByLinkTokenHash.
-- linkTokenHash n'est jamais nul (colonne obligatoire) : aucun risque de conflit
-- entre plusieurs lignes NULL.
CREATE UNIQUE INDEX "auth_requests_linkTokenHash_key" ON "auth_requests"("linkTokenHash");

-- CreateIndex
-- Accelere listMembershipsForGroupByStatus(groupId, status).
CREATE INDEX "memberships_groupId_status_idx" ON "memberships"("groupId", "status");
