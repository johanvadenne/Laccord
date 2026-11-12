-- Seuil minimal de repondants pour publier des resultats anonymes (SECRET-3) : 5 par defaut, reglable par groupe (minimum 3),
-- FIGE dans le sondage a sa creation (un administrateur ne peut pas l'abaisser apres coup pour devoiler un petit sondage).
ALTER TABLE "groups" ADD COLUMN IF NOT EXISTS "sondageSeuilAnonyme" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "anonMinRespondents" INTEGER NOT NULL DEFAULT 5;

ALTER TABLE "groups" ADD CONSTRAINT "groups_sondage_seuil_anonyme_check" CHECK ("sondageSeuilAnonyme" BETWEEN 3 AND 50);
ALTER TABLE "polls" ADD CONSTRAINT "polls_anon_min_respondents_check" CHECK ("anonMinRespondents" BETWEEN 3 AND 50);

CREATE OR REPLACE FUNCTION poll_guard_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."anonMinRespondents" IS DISTINCT FROM OLD."anonMinRespondents" THEN
    RAISE EXCEPTION 'POLL_IMMUTABLE : le seuil de repondants d un sondage est fige a sa creation' USING ERRCODE = 'P0001';
  END IF;
  IF (NEW."anonyme", NEW."format", NEW."multiple") IS DISTINCT FROM (OLD."anonyme", OLD."format", OLD."multiple") THEN
    IF EXISTS (SELECT 1 FROM "poll_participations" WHERE "pollId" = OLD."id")
       OR EXISTS (SELECT 1 FROM "poll_answers" WHERE "pollId" = OLD."id")
       OR EXISTS (SELECT 1 FROM "poll_ballots" WHERE "pollId" = OLD."id") THEN
      RAISE EXCEPTION 'POLL_IMMUTABLE : le type du sondage (anonyme, format, reponses multiples) ne change plus apres la premiere reponse' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
