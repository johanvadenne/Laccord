-- Scellement des bulletins d'un sondage anonyme a sa cloture (SECRET-1) : date a laquelle les bulletins ont ete reecrits
-- dans UNE seule transaction (nouveaux identifiants aleatoires, ordre aleatoire). Les resultats anonymes ne sont publies
-- qu'apres. IF NOT EXISTS : rejouable.
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "sealedAt" TIMESTAMP(3);
