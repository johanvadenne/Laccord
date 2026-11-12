-- CreateEnum
CREATE TYPE "PublicLinkTarget" AS ENUM ('ANNONCE', 'EVENEMENT');

-- CreateEnum
CREATE TYPE "ExternalInvitationTarget" AS ENUM ('EVENEMENT', 'SONDAGE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ModerationJournalType" ADD VALUE 'LIEN_PUBLIC_CREE';
ALTER TYPE "ModerationJournalType" ADD VALUE 'LIEN_PUBLIC_DESACTIVE';
ALTER TYPE "ModerationJournalType" ADD VALUE 'LIEN_PUBLIC_EXPIRE';
ALTER TYPE "ModerationJournalType" ADD VALUE 'INVITATION_EXTERIEURE_ENVOYEE';
ALTER TYPE "ModerationJournalType" ADD VALUE 'INVITATION_EXTERIEURE_REVOQUEE';

-- CreateTable
CREATE TABLE "public_links" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "targetType" "PublicLinkTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "disabledAt" TIMESTAMP(3),
    "disabledByUserId" TEXT,
    "expiryLoggedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "public_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_invitations" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "targetType" "ExternalInvitationTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "personRef" TEXT,
    "emailHash" TEXT,
    "emailEnc" TEXT,
    "displayName" TEXT,
    "tokenHash" TEXT NOT NULL,
    "invitedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "supersededAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "lastRespondedAt" TIMESTAMP(3),
    "mailClaimedAt" TIMESTAMP(3),
    "mailSentAt" TIMESTAMP(3),
    "mailAttempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "external_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_opt_outs" (
    "emailHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_opt_outs_pkey" PRIMARY KEY ("emailHash")
);

-- CreateTable
CREATE TABLE "external_event_responses" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "personRef" TEXT NOT NULL,
    "reponse" "EventResponseKind" NOT NULL,
    "personnes" INTEGER NOT NULL DEFAULT 1,
    "respondedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "external_event_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_poll_participations" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "personRef" TEXT NOT NULL,

    CONSTRAINT "external_poll_participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_poll_answers" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "personRef" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "value" "PollAnswerValue" NOT NULL DEFAULT 'OUI',

    CONSTRAINT "external_poll_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "public_links_tokenHash_key" ON "public_links"("tokenHash");

-- CreateIndex
CREATE INDEX "public_links_targetType_targetId_idx" ON "public_links"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "public_links_groupId_idx" ON "public_links"("groupId");

-- CreateIndex
CREATE INDEX "public_links_createdByUserId_idx" ON "public_links"("createdByUserId");

-- CreateIndex
CREATE INDEX "public_links_disabledByUserId_idx" ON "public_links"("disabledByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "external_invitations_tokenHash_key" ON "external_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "external_invitations_groupId_createdAt_idx" ON "external_invitations"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "external_invitations_invitedByUserId_createdAt_idx" ON "external_invitations"("invitedByUserId", "createdAt");

-- CreateIndex
CREATE INDEX "external_invitations_targetType_targetId_idx" ON "external_invitations"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "external_invitations_emailHash_idx" ON "external_invitations"("emailHash");

-- CreateIndex
CREATE INDEX "external_invitations_personRef_idx" ON "external_invitations"("personRef");

-- CreateIndex
CREATE UNIQUE INDEX "external_event_responses_eventId_personRef_key" ON "external_event_responses"("eventId", "personRef");

-- CreateIndex
CREATE UNIQUE INDEX "external_poll_participations_pollId_personRef_key" ON "external_poll_participations"("pollId", "personRef");

-- CreateIndex
CREATE INDEX "external_poll_answers_optionId_idx" ON "external_poll_answers"("optionId");

-- CreateIndex
CREATE UNIQUE INDEX "external_poll_answers_pollId_personRef_optionId_key" ON "external_poll_answers"("pollId", "personRef", "optionId");

-- AddForeignKey
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_disabledByUserId_fkey" FOREIGN KEY ("disabledByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_event_responses" ADD CONSTRAINT "external_event_responses_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_poll_participations" ADD CONSTRAINT "external_poll_participations_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_poll_answers" ADD CONSTRAINT "external_poll_answers_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_poll_answers" ADD CONSTRAINT "external_poll_answers_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "poll_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- A la main (Prisma ne sait pas decrire ces objets). Rejouable.
-- ---------------------------------------------------------------------------

-- Un jeton ne peut JAMAIS etre stocke en clair : la colonne n'accepte que la forme « identifiant de cle . empreinte HMAC-SHA256 »
-- (un jeton brut fait 43 caracteres base64url et ne contient pas de point : il est refuse par la base elle-meme).
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_token_hash_format" CHECK ("tokenHash" ~ '^[0-9a-f]{8}\.[0-9a-f]{64}$');
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_token_hash_format" CHECK ("tokenHash" ~ '^[0-9a-f]{8}\.[0-9a-f]{64}$');
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_email_hash_format" CHECK ("emailHash" IS NULL OR "emailHash" ~ '^[0-9a-f]{8}\.[0-9a-f]{64}$');
ALTER TABLE "email_opt_outs" ADD CONSTRAINT "email_opt_outs_hash_format" CHECK ("emailHash" ~ '^[0-9a-f]{8}\.[0-9a-f]{64}$');

-- Une invitation effacee ne garde AUCUNE donnee personnelle (adresse, empreinte, nom, reference de la personne).
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_erased_clean" CHECK (
  "deletedAt" IS NULL OR ("emailEnc" IS NULL AND "emailHash" IS NULL AND "displayName" IS NULL AND "personRef" IS NULL)
);
-- Une invitation vivante a toujours son empreinte et sa reference de personne.
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_live_complete" CHECK (
  "deletedAt" IS NOT NULL OR ("emailHash" IS NOT NULL AND "personRef" IS NOT NULL)
);
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_name_len" CHECK ("displayName" IS NULL OR char_length("displayName") BETWEEN 1 AND 80);
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_attempts_ok" CHECK ("mailAttempts" >= 0);
ALTER TABLE "external_event_responses" ADD CONSTRAINT "external_event_responses_personnes_ok" CHECK ("personnes" BETWEEN 1 AND 100);
ALTER TABLE "external_event_responses" ADD CONSTRAINT "external_event_responses_kind_ok" CHECK ("reponse" IN ('VIENT', 'PEUT_ETRE', 'NE_VIENT_PAS'));

-- Au plus UNE invitation active par (element, adresse) : une nouvelle invitation remplace l'ancienne dans la meme transaction.
CREATE UNIQUE INDEX "external_invitations_active_person_key" ON "external_invitations"("targetType", "targetId", "emailHash")
  WHERE "supersededAt" IS NULL AND "revokedAt" IS NULL AND "deletedAt" IS NULL AND "emailHash" IS NOT NULL;
-- Envois d'e-mail en attente (balayage) et effacements a echeance.
CREATE INDEX "external_invitations_mail_pending_idx" ON "external_invitations"("createdAt")
  WHERE "mailSentAt" IS NULL AND "supersededAt" IS NULL AND "revokedAt" IS NULL AND "deletedAt" IS NULL AND "mailAttempts" < 8;
CREATE INDEX "external_invitations_erase_idx" ON "external_invitations"("expiresAt") WHERE "deletedAt" IS NULL;
-- Expirations de lien a inscrire au journal.
CREATE INDEX "public_links_expiry_idx" ON "public_links"("expiresAt")
  WHERE "expiresAt" IS NOT NULL AND "expiryLoggedAt" IS NULL AND "disabledAt" IS NULL;

-- Les ecritures de reponses des personnes exterieures suivent les memes garde-fous que celles des membres : aucune ecriture apres la
-- fin du sondage (horloge de la BASE), reponse nominative interdite sur un sondage anonyme, option du bon sondage.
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

  IF TG_TABLE_NAME IN ('poll_answers', 'external_poll_answers') THEN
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

DROP TRIGGER IF EXISTS "external_poll_participations_guard" ON "external_poll_participations";
CREATE TRIGGER "external_poll_participations_guard" BEFORE INSERT OR UPDATE ON "external_poll_participations" FOR EACH ROW EXECUTE FUNCTION poll_guard_write();
DROP TRIGGER IF EXISTS "external_poll_answers_guard" ON "external_poll_answers";
CREATE TRIGGER "external_poll_answers_guard" BEFORE INSERT OR UPDATE ON "external_poll_answers" FOR EACH ROW EXECUTE FUNCTION poll_guard_write();

-- Le type d'un sondage ne change plus des qu'une personne (membre OU exterieure) a repondu.
CREATE OR REPLACE FUNCTION poll_guard_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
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
