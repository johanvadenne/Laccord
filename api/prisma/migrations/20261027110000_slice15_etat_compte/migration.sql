-- Tranche 15 (R-1335) : etat de suppression du compte. Colonnes nullables (aucune reecriture de table). L'anonymisation se fait EN PLACE :
-- la ligne « users » n'est jamais supprimee, les cles etrangeres RESTRICT de la tranche 14 restent donc valables.
SET LOCAL lock_timeout = '5s';
ALTER TABLE "users" ADD COLUMN "deletionRequestedAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "deletedAt" TIMESTAMP(3);
-- Le balayage de la suppression differee ne parcourt que les comptes dont la suppression est demandee.
CREATE INDEX "users_deletionRequestedAt_idx" ON "users"("deletionRequestedAt");
