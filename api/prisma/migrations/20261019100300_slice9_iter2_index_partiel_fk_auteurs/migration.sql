-- Index partiel du balayage des annonces dues (DB-m5) : seules les lignes encore a diffuser et non retirees sont
-- indexees. Il remplace l'index (notifiedAt, publishAt), devenu redondant. Ecrit a la main : Prisma ne decrit pas
-- les index partiels (et ne les considere pas comme une derive).
CREATE INDEX IF NOT EXISTS "announcements_publishAt_unnotified_idx" ON "announcements" ("publishAt") WHERE "notifiedAt" IS NULL AND "retireeAt" IS NULL;
DROP INDEX IF EXISTS "announcements_notifiedAt_publishAt_idx";

-- Index de la cle etrangere de retrait (DB-m7).
CREATE INDEX IF NOT EXISTS "announcements_retireeParUserId_idx" ON "announcements"("retireeParUserId");

-- Cles etrangeres des auteurs (DB-m7), posees NOT VALID : appliquees a toute nouvelle ligne ou modification, sans
-- verifier ni modifier les lignes deja presentes (aucun code applicatif ne cree d'annonce d'un auteur inconnu ; seules
-- des donnees de test historiques pourraient en contenir). Une base saine peut les valider avec :
--   ALTER TABLE "announcements" VALIDATE CONSTRAINT "announcements_createdByUserId_fkey";
-- RESTRICT : un compte ayant publie n'est pas supprimable en silence.
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
-- SET NULL : la trace du retrait (retireeAt) reste ; NULL = retrait par le systeme (droits de l'auteur perdus).
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_retireeParUserId_fkey" FOREIGN KEY ("retireeParUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
