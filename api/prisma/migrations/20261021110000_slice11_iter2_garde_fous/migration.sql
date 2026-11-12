-- Garde-fous en base des sondages (iteration 2) : aucune ecriture de reponse apres la fin (horloge de la BASE, pas celle de
-- l'application), type de sondage immuable apres la premiere reponse, separation nominatif / anonyme, coherence option / sondage.
-- Rejouable (CREATE OR REPLACE, DROP TRIGGER IF EXISTS).

CREATE OR REPLACE FUNCTION poll_assert_open(p_poll_id text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  r record;
BEGIN
  -- Le scellement des bulletins (reecriture a la cloture) se declare lui-meme : set_config(..., true) local a sa transaction.
  IF current_setting('laccord.poll_sealing', true) = 'on' THEN
    RETURN;
  END IF;
  SELECT "closedAt", "endsAt" INTO r FROM "polls" WHERE "id" = p_poll_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF r."closedAt" IS NOT NULL OR r."endsAt" <= (clock_timestamp() AT TIME ZONE 'UTC') THEN
    RAISE EXCEPTION 'POLL_CLOSED : le sondage est termine, aucune reponse ne peut etre ecrite' USING ERRCODE = 'P0001';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION poll_guard_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_poll_id text;
  v_anonyme boolean;
BEGIN
  IF TG_TABLE_NAME = 'poll_ballot_lines' THEN
    SELECT "pollId" INTO v_poll_id FROM "poll_ballots" WHERE "id" = NEW."ballotId";
    IF NOT EXISTS (SELECT 1 FROM "poll_options" WHERE "id" = NEW."optionId" AND "pollId" = v_poll_id) THEN
      RAISE EXCEPTION 'POLL_OPTION_MISMATCH : cette reponse n appartient pas au sondage du bulletin' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    v_poll_id := NEW."pollId";
  END IF;

  PERFORM poll_assert_open(v_poll_id);

  IF TG_TABLE_NAME = 'poll_answers' THEN
    SELECT "anonyme" INTO v_anonyme FROM "polls" WHERE "id" = v_poll_id;
    IF v_anonyme THEN
      RAISE EXCEPTION 'POLL_NOT_NOMINATIVE : un sondage anonyme n enregistre aucune reponse nominative' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "poll_options" WHERE "id" = NEW."optionId" AND "pollId" = v_poll_id) THEN
      RAISE EXCEPTION 'POLL_OPTION_MISMATCH : cette reponse n appartient pas a ce sondage' USING ERRCODE = 'P0001';
    END IF;
  ELSIF TG_TABLE_NAME = 'poll_ballots' THEN
    SELECT "anonyme" INTO v_anonyme FROM "polls" WHERE "id" = v_poll_id;
    IF NOT v_anonyme THEN
      RAISE EXCEPTION 'POLL_NOT_ANONYMOUS : un sondage nominatif n enregistre aucun bulletin anonyme' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "poll_participations_guard" ON "poll_participations";
CREATE TRIGGER "poll_participations_guard" BEFORE INSERT OR UPDATE ON "poll_participations" FOR EACH ROW EXECUTE FUNCTION poll_guard_write();
DROP TRIGGER IF EXISTS "poll_answers_guard" ON "poll_answers";
CREATE TRIGGER "poll_answers_guard" BEFORE INSERT OR UPDATE ON "poll_answers" FOR EACH ROW EXECUTE FUNCTION poll_guard_write();
DROP TRIGGER IF EXISTS "poll_ballots_guard" ON "poll_ballots";
CREATE TRIGGER "poll_ballots_guard" BEFORE INSERT OR UPDATE ON "poll_ballots" FOR EACH ROW EXECUTE FUNCTION poll_guard_write();
DROP TRIGGER IF EXISTS "poll_ballot_lines_guard" ON "poll_ballot_lines";
CREATE TRIGGER "poll_ballot_lines_guard" BEFORE INSERT OR UPDATE ON "poll_ballot_lines" FOR EACH ROW EXECUTE FUNCTION poll_guard_write();

-- Le type d'un sondage ne change plus des qu'une personne a repondu (sinon : bascule anonyme / nominatif sur des reponses existantes).
CREATE OR REPLACE FUNCTION poll_guard_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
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

DROP TRIGGER IF EXISTS "polls_immutable_guard" ON "polls";
CREATE TRIGGER "polls_immutable_guard" BEFORE UPDATE ON "polls" FOR EACH ROW EXECUTE FUNCTION poll_guard_immutable();
