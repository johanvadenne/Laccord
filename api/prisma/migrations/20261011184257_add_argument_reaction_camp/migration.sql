-- CreateEnum
CREATE TYPE "ArgumentReactionCamp" AS ENUM ('POUR', 'CONTRE');

-- AlterTable
ALTER TABLE "argument_reactions" ADD COLUMN     "camp" "ArgumentReactionCamp";

-- Backfill ponctuel (choix documenté, gan-harness revue "camp manipulable") :
-- il n'existe aucune donnée de production, seulement des données de
-- développement/test. Plutôt que de laisser `camp = NULL` pour toutes les
-- réactions déjà en base (ce qui les exclurait silencieusement des deux
-- camps et ferait régresser l'affichage des points d'accord existants au
-- déploiement de cette migration), on reconstitue une valeur une seule fois
-- à partir du SujetAvis courant du réacteur au moment de la migration. Ce
-- backfill est acceptable uniquement parce qu'il n'y a pas d'historique réel
-- à préserver ; à partir de cette migration, `camp` n'est plus jamais
-- recalculé après la création de la réaction (voir argumentService.ts).
UPDATE "argument_reactions" ar
SET "camp" = sa."valeur"::text::"ArgumentReactionCamp"
FROM "arguments" a, "sujet_avis" sa
WHERE a."id" = ar."argumentId"
  AND sa."sujetId" = a."sujetId"
  AND sa."userId" = ar."userId"
  AND sa."valeur" IN ('POUR', 'CONTRE');
