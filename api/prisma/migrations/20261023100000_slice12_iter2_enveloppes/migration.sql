-- Enveloppes chiffrees des sondages anonymes (ENVELOPPE-1) : pendant le sondage, le choix d'une personne n'existe QUE chiffre,
-- dans sa ligne de participation. Aucun bulletin clair avant la cloture. Rejouable (IF NOT EXISTS, CREATE OR REPLACE).
ALTER TABLE "poll_participations" ADD COLUMN IF NOT EXISTS "envelope" TEXT;
ALTER TABLE "external_poll_participations" ADD COLUMN IF NOT EXISTS "envelope" TEXT;

ALTER TABLE "poll_participations" ADD CONSTRAINT "poll_participations_envelope_format" CHECK ("envelope" IS NULL OR "envelope" ~ '^p1\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$');
ALTER TABLE "external_poll_participations" ADD CONSTRAINT "external_poll_participations_envelope_format" CHECK ("envelope" IS NULL OR "envelope" ~ '^p1\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$');

-- ---------------------------------------------------------------------------------------------------------------------------
-- SEC-F : la migration 20261022100000 avait remplace poll_guard_immutable() SANS la garde du seuil anonyme (anonMinRespondents)
-- ajoutee par 20261021120000. Les deux fonctions sont ici redefinies avec TOUTES les gardes (type, anonymat, multiple, seuil,
-- tables des membres ET des personnes exterieures, enveloppes). Toute migration future qui touche ces fonctions doit reprendre
-- cette version complete (un test d'integration verifie chaque garde apres toutes les migrations).
-- ---------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION poll_guard_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_poll_id text;
  v_anonyme boolean;
  v_sealed timestamp;
  v_sealing boolean;
BEGIN
  v_sealing := coalesce(current_setting('laccord.poll_sealing', true), '') = 'on';

  IF TG_TABLE_NAME = 'poll_ballot_lines' THEN
    SELECT "pollId" INTO v_poll_id FROM "poll_ballots" WHERE "id" = NEW."ballotId";
    IF NOT EXISTS (SELECT 1 FROM "poll_options" WHERE "id" = NEW."optionId" AND "pollId" = v_poll_id) THEN
      RAISE EXCEPTION 'POLL_OPTION_MISMATCH : cette reponse n appartient pas au sondage du bulletin' USING ERRCODE = 'P0001';
    END IF;
    IF TG_OP = 'INSERT' AND NOT v_sealing THEN
      RAISE EXCEPTION 'POLL_BALLOT_BEFORE_SEAL : aucun bulletin clair n existe avant la cloture du sondage' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    v_poll_id := NEW."pollId";
  END IF;

  PERFORM poll_assert_open(v_poll_id);

  SELECT "anonyme", "sealedAt" INTO v_anonyme, v_sealed FROM "polls" WHERE "id" = v_poll_id;

  IF TG_TABLE_NAME IN ('poll_answers', 'external_poll_answers') THEN
    IF v_anonyme THEN
      RAISE EXCEPTION 'POLL_NOT_NOMINATIVE : un sondage anonyme n enregistre aucune reponse nominative' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "poll_options" WHERE "id" = NEW."optionId" AND "pollId" = v_poll_id) THEN
      RAISE EXCEPTION 'POLL_OPTION_MISMATCH : cette reponse n appartient pas a ce sondage' USING ERRCODE = 'P0001';
    END IF;
  ELSIF TG_TABLE_NAME = 'poll_ballots' THEN
    IF NOT v_anonyme THEN
      RAISE EXCEPTION 'POLL_NOT_ANONYMOUS : un sondage nominatif n enregistre aucun bulletin anonyme' USING ERRCODE = 'P0001';
    END IF;
    IF TG_OP = 'INSERT' AND NOT v_sealing THEN
      RAISE EXCEPTION 'POLL_BALLOT_BEFORE_SEAL : aucun bulletin clair n existe avant la cloture du sondage' USING ERRCODE = 'P0001';
    END IF;
  ELSIF TG_TABLE_NAME IN ('poll_participations', 'external_poll_participations') THEN
    IF v_anonyme THEN
      -- Une participation anonyme porte une enveloppe tant que le sondage est ouvert. Seul le scellement la vide. (Une ligne
      -- heritee de l'ancienne conception, sans enveloppe, peut etre mise a jour : la conversion lui en donne une.)
      IF NEW."envelope" IS NULL AND NOT v_sealing THEN
        IF TG_OP = 'INSERT' OR OLD."envelope" IS NOT NULL THEN
          RAISE EXCEPTION 'POLL_ENVELOPE_REQUIRED : la participation a un sondage anonyme porte une enveloppe chiffree' USING ERRCODE = 'P0001';
        END IF;
      END IF;
      IF NEW."envelope" IS NOT NULL AND v_sealed IS NOT NULL THEN
        RAISE EXCEPTION 'POLL_SEALED : le sondage est scelle, plus aucune enveloppe' USING ERRCODE = 'P0001';
      END IF;
    ELSIF NEW."envelope" IS NOT NULL THEN
      RAISE EXCEPTION 'POLL_NOT_ANONYMOUS : un sondage nominatif n a pas d enveloppe' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION poll_guard_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Seuil de repondants d'un sondage anonyme : fige a la creation (garde de 20261021120000, perdue par 20261022100000).
  IF NEW."anonMinRespondents" IS DISTINCT FROM OLD."anonMinRespondents" THEN
    RAISE EXCEPTION 'POLL_IMMUTABLE : le seuil de repondants d un sondage est fige a sa creation' USING ERRCODE = 'P0001';
  END IF;
  IF (NEW."anonyme", NEW."format", NEW."multiple") IS DISTINCT FROM (OLD."anonyme", OLD."format", OLD."multiple") THEN
    IF EXISTS (SELECT 1 FROM "poll_participations" WHERE "pollId" = OLD."id")
       OR EXISTS (SELECT 1 FROM "poll_answers" WHERE "pollId" = OLD."id")
       OR EXISTS (SELECT 1 FROM "poll_ballots" WHERE "pollId" = OLD."id")
       OR EXISTS (SELECT 1 FROM "external_poll_participations" WHERE "pollId" = OLD."id")
       OR EXISTS (SELECT 1 FROM "external_poll_answers" WHERE "pollId" = OLD."id") THEN
      RAISE EXCEPTION 'POLL_IMMUTABLE : le type du sondage (anonyme, format, reponses multiples) ne change plus apres la premiere reponse' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
