-- Tranche 14 : VOTE FINAL SECRET (participation separee du contenu, enveloppes chiffrees, scellement a la cloture).
-- Conception identique a celle des sondages anonymes (migrations 20261021-20261023). Voir doc/vote-final-secret.md.
--
-- ADDITIVE : cette migration NE SUPPRIME ET NE MODIFIE AUCUNE DONNEE. L'ancienne table `votes_finaux` (userId + valeur dans la
-- meme ligne) est conservee mais GELEE (aucune ecriture), puis videe au demarrage de l'API par la conversion TypeScript :
--   * votes EN COURS  -> enveloppes chiffrees (exige POLL_BALLOT_KEY, absente d'ici) ;
--   * votes TERMINES  -> scelles (bulletins anonymes + agregats, lien utilisateur -> valeur supprime).
-- Une migration ulterieure supprimera `votes_finaux` une fois vide partout.

-- CreateTable
CREATE TABLE "vote_final_participations" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "envelope" TEXT,

    CONSTRAINT "vote_final_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vote_final_ballots" (
    "id" TEXT NOT NULL,
    "sujetId" TEXT NOT NULL,
    "valeur" "VoteFinalValeur" NOT NULL,
    "commentaire" TEXT,
    "commentaireMasqueAt" TIMESTAMP(3),
    "commentaireMasqueMotif" TEXT,
    "commentaireMasqueByUserId" TEXT,

    CONSTRAINT "vote_final_ballots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vote_final_seals" (
    "sujetId" TEXT NOT NULL,
    "sealedAt" TIMESTAMP(3) NOT NULL,
    "participantCount" INTEGER NOT NULL,
    "pour" INTEGER NOT NULL,
    "contre" INTEGER NOT NULL,
    "abstention" INTEGER NOT NULL,
    "qualifiedCount" INTEGER NOT NULL,
    "avantPourCount" INTEGER NOT NULL,
    "apresPourCount" INTEGER NOT NULL,

    CONSTRAINT "vote_final_seals_pkey" PRIMARY KEY ("sujetId")
);

-- CreateIndex
CREATE INDEX "vote_final_participations_userId_idx" ON "vote_final_participations"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "vote_final_participations_sujetId_userId_key" ON "vote_final_participations"("sujetId", "userId");

-- CreateIndex
CREATE INDEX "vote_final_ballots_sujetId_idx" ON "vote_final_ballots"("sujetId");

-- CreateIndex
CREATE INDEX "vote_final_ballots_commentaireMasqueByUserId_idx" ON "vote_final_ballots"("commentaireMasqueByUserId");

-- AddForeignKey
ALTER TABLE "vote_final_participations" ADD CONSTRAINT "vote_final_participations_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vote_final_participations" ADD CONSTRAINT "vote_final_participations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vote_final_ballots" ADD CONSTRAINT "vote_final_ballots_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vote_final_ballots" ADD CONSTRAINT "vote_final_ballots_commentaireMasqueByUserId_fkey" FOREIGN KEY ("commentaireMasqueByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vote_final_seals" ADD CONSTRAINT "vote_final_seals_sujetId_fkey" FOREIGN KEY ("sujetId") REFERENCES "sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------------------------------------
-- Gardes en base (rejouables : CREATE OR REPLACE, DROP TRIGGER IF EXISTS)
-- ---------------------------------------------------------------------------------------------------------------------------
ALTER TABLE "vote_final_participations" ADD CONSTRAINT "vote_final_participations_envelope_format"
  CHECK ("envelope" IS NULL OR "envelope" ~ '^v1\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$');
ALTER TABLE "vote_final_seals" ADD CONSTRAINT "vote_final_seals_counts_check"
  CHECK ("pour" >= 0 AND "contre" >= 0 AND "abstention" >= 0 AND "participantCount" >= 0 AND "qualifiedCount" >= 0
    AND "avantPourCount" <= "qualifiedCount" AND "apresPourCount" <= "qualifiedCount");

CREATE OR REPLACE FUNCTION vote_final_guard_participation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_sealing boolean := coalesce(current_setting('laccord.vote_sealing', true), '') = 'on';
  v_migrating boolean := coalesce(current_setting('laccord.vote_migrating', true), '') = 'on';
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."sujetId" <> OLD."sujetId" OR NEW."userId" <> OLD."userId") THEN
    RAISE EXCEPTION 'VOTE_PARTICIPATION_IMMUTABLE : la participation ne change ni de sujet ni de personne' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."envelope" IS NOT NULL AND EXISTS (SELECT 1 FROM "vote_final_seals" WHERE "sujetId" = NEW."sujetId") THEN
    RAISE EXCEPTION 'VOTE_SEALED : le vote est scelle, plus aucune enveloppe' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."envelope" IS NULL AND NOT v_sealing AND NOT v_migrating THEN
    -- Une participation porte une enveloppe tant que le vote est ouvert. Seuls le scellement et la conversion des anciens votes
    -- terminés (declares par set_config local a leur transaction) peuvent ecrire une participation sans enveloppe.
    IF TG_OP = 'INSERT' OR OLD."envelope" IS NOT NULL THEN
      RAISE EXCEPTION 'VOTE_ENVELOPE_REQUIRED : la participation au vote final porte une enveloppe chiffree' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "vote_final_participations_guard" ON "vote_final_participations";
CREATE TRIGGER "vote_final_participations_guard" BEFORE INSERT OR UPDATE ON "vote_final_participations"
  FOR EACH ROW EXECUTE FUNCTION vote_final_guard_participation();

CREATE OR REPLACE FUNCTION vote_final_guard_ballot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_ok boolean := coalesce(current_setting('laccord.vote_sealing', true), '') = 'on'
               OR coalesce(current_setting('laccord.vote_migrating', true), '') = 'on';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_ok THEN
      RAISE EXCEPTION 'VOTE_BALLOT_BEFORE_SEAL : aucun bulletin clair n existe avant la cloture du vote final' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE : seul le masquage d'un commentaire par un administrateur est possible.
  IF (NEW."id", NEW."sujetId", NEW."valeur", NEW."commentaire") IS DISTINCT FROM (OLD."id", OLD."sujetId", OLD."valeur", OLD."commentaire") THEN
    RAISE EXCEPTION 'VOTE_BALLOT_IMMUTABLE : un bulletin scelle ne change plus (hors masquage du commentaire)' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "vote_final_ballots_guard" ON "vote_final_ballots";
CREATE TRIGGER "vote_final_ballots_guard" BEFORE INSERT OR UPDATE ON "vote_final_ballots"
  FOR EACH ROW EXECUTE FUNCTION vote_final_guard_ballot();

CREATE OR REPLACE FUNCTION vote_final_guard_seal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'VOTE_SEAL_IMMUTABLE : le sceau du vote final ne change jamais' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(current_setting('laccord.vote_sealing', true), '') <> 'on' AND coalesce(current_setting('laccord.vote_migrating', true), '') <> 'on' THEN
    RAISE EXCEPTION 'VOTE_SEAL_FORBIDDEN : seul le scellement pose le sceau' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS "vote_final_seals_guard" ON "vote_final_seals";
CREATE TRIGGER "vote_final_seals_guard" BEFORE INSERT OR UPDATE ON "vote_final_seals"
  FOR EACH ROW EXECUTE FUNCTION vote_final_guard_seal();

-- Ancienne table gelee : plus aucune ecriture (la conversion ne fait que la vider).
CREATE OR REPLACE FUNCTION vote_final_legacy_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'VOTE_LEGACY_FROZEN : la table votes_finaux est gelee, le vote final utilise vote_final_participations' USING ERRCODE = 'P0001';
END
$$;

DROP TRIGGER IF EXISTS "votes_finaux_frozen" ON "votes_finaux";
CREATE TRIGGER "votes_finaux_frozen" BEFORE INSERT OR UPDATE ON "votes_finaux"
  FOR EACH ROW EXECUTE FUNCTION vote_final_legacy_frozen();
