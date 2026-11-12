-- Tranche 15 (R-1242, R-1301) : nom par groupe et reglage « nom et prenom exiges ». Additive : colonnes nullables ou a defaut constant
-- (aucune reecriture de table sous PostgreSQL 11+), rejouable apres une base vierge.
SET LOCAL lock_timeout = '5s';
ALTER TABLE "memberships" ADD COLUMN "displayName" TEXT;
ALTER TABLE "groups" ADD COLUMN "nomPrenomExiges" BOOLEAN NOT NULL DEFAULT false;
