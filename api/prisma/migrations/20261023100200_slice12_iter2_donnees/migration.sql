-- Tranche 12, iteration 2 : empreintes canoniques des adresses (SEC-B), totaux anonymes conserves apres l'effacement (DATA-C),
-- formats chiffres (DB-c), index des envois aligne sur MAIL_MAX_ATTEMPTS (DB-a), inviteur effacable (DB-b).

-- --- SEC-B : empreinte CANONIQUE de l'adresse (alias +, points gmail, domaine unifie) et empreinte du DOMAINE ---------------------
-- Cle DEDIEE EMAIL_OPTOUT_KEY, jamais tournee : plafond par destinataire et par domaine, liste d'opposition. Effacees avec l'invitation.
ALTER TABLE "external_invitations" ADD COLUMN IF NOT EXISTS "emailCanonHash" TEXT;
ALTER TABLE "external_invitations" ADD COLUMN IF NOT EXISTS "emailDomainHash" TEXT;
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_canon_hash_format" CHECK ("emailCanonHash" IS NULL OR "emailCanonHash" ~ '^[0-9a-f]{8}\.[0-9a-f]{64}$');
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_domain_hash_format" CHECK ("emailDomainHash" IS NULL OR "emailDomainHash" ~ '^[0-9a-f]{8}\.[0-9a-f]{64}$');
CREATE INDEX "external_invitations_canon_created_idx" ON "external_invitations"("emailCanonHash", "createdAt") WHERE "emailCanonHash" IS NOT NULL;
CREATE INDEX "external_invitations_domain_created_idx" ON "external_invitations"("emailDomainHash", "createdAt") WHERE "emailDomainHash" IS NOT NULL;

-- Une invitation effacee ne garde AUCUNE donnee personnelle (les nouvelles empreintes comprises).
ALTER TABLE "external_invitations" DROP CONSTRAINT "external_invitations_erased_clean";
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_erased_clean" CHECK (
  "deletedAt" IS NULL OR ("emailEnc" IS NULL AND "emailHash" IS NULL AND "emailCanonHash" IS NULL AND "emailDomainHash" IS NULL AND "displayName" IS NULL AND "personRef" IS NULL AND "tokenEnc" IS NULL)
);

-- --- DB-c : format des valeurs chiffrees (une adresse ou un jeton en clair est refuse par la base elle-meme) -----------------------
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_email_enc_format" CHECK ("emailEnc" IS NULL OR "emailEnc" ~ '^e1\.[0-9a-f]{8}\.');
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_token_enc_format" CHECK ("tokenEnc" IS NULL OR "tokenEnc" ~ '^e1\.[0-9a-f]{8}\.');

-- --- DB-a : l'index partiel des envois suit la constante MAIL_MAX_ATTEMPTS (5) --------------------------------------------------
DROP INDEX IF EXISTS "external_invitations_mail_pending_idx";
CREATE INDEX "external_invitations_mail_pending_idx" ON "external_invitations"("createdAt")
  WHERE "mailSentAt" IS NULL AND "supersededAt" IS NULL AND "revokedAt" IS NULL AND "deletedAt" IS NULL AND "mailAttempts" < 5;

-- --- DB-b : supprimer un compte ne doit pas etre bloque par ses invitations (l'inviteur devient inconnu : l'invitation est revoquee) --
ALTER TABLE "external_invitations" ALTER COLUMN "invitedByUserId" DROP NOT NULL;
ALTER TABLE "external_invitations" DROP CONSTRAINT "external_invitations_invitedByUserId_fkey";
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- --- DATA-C : TOTAUX ANONYMES par element, conserves quand les donnees d'une personne sont effacees apres la fin ------------------
-- evenement : une ligne par reponse (VIENT / PEUT_ETRE / NE_VIENT_PAS) ; sondage : kind = 'PARTICIPANT'. Agreges, sans lien avec une personne.
CREATE TABLE "external_erased_totals" (
    "targetType" "ExternalInvitationTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "responders" INTEGER NOT NULL DEFAULT 0,
    "persons" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "external_erased_totals_pkey" PRIMARY KEY ("targetType", "targetId", "kind")
);
ALTER TABLE "external_erased_totals" ADD CONSTRAINT "external_erased_totals_nonneg" CHECK ("responders" >= 0 AND "persons" >= 0);
ALTER TABLE "external_erased_totals" ADD CONSTRAINT "external_erased_totals_kind_ok" CHECK ("kind" IN ('VIENT', 'PEUT_ETRE', 'NE_VIENT_PAS', 'PARTICIPANT'));
