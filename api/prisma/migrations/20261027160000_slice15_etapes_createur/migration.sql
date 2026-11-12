-- Tranche 15 (B.5, R-1725) : carte « Prochaines etapes » fermee par un administrateur. Colonne nullable (aucune reecriture de table).
SET LOCAL lock_timeout = '5s';
ALTER TABLE "groups" ADD COLUMN "etapesFermeesAt" TIMESTAMP(3);
