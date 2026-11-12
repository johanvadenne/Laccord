-- Detachement des reponses nominatives conservees (DB-d) : apres la fin du sondage, l'effacement d'un invite remplace `personRef` de ses
-- reponses par un identifiant aleatoire PAR LIGNE. Cette mise a jour ne change ni l'option ni la valeur : la garde d'ecriture la laisse passer.
-- La fonction est redefinie AVEC TOUTES SES GARDES (voir 20261023100000 : ne jamais en perdre une).

CREATE OR REPLACE FUNCTION poll_guard_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_poll_id text;
  v_anonyme boolean;
  v_sealed timestamp;
  v_sealing boolean;
BEGIN
  v_sealing := coalesce(current_setting('laccord.poll_sealing', true), '') = 'on';

  -- Detachement d'une reponse nominative conservee apres l'effacement d'un invite (R-1136) : seul `personRef` change (identifiant aleatoire),
  -- ni l'option ni la valeur : ce n'est pas une ecriture de reponse, elle reste possible apres la fin du sondage.
  IF TG_TABLE_NAME = 'external_poll_answers' AND TG_OP = 'UPDATE' THEN
    IF NEW."pollId" = OLD."pollId" AND NEW."optionId" = OLD."optionId" AND NEW."value" = OLD."value" THEN
      RETURN NEW;
    END IF;
  END IF;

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

