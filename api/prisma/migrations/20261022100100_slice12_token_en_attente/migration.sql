-- Le jeton d'une invitation doit figurer dans l'e-mail, mais n'est jamais stocke en clair : il est conserve CHIFFRE (cle
-- PUBLIC_TOKEN_KEY) le temps de l'envoi, puis efface avec la pose de `mailSentAt`. Invariant garanti par la base : plus de jeton
-- chiffre des que l'e-mail est parti, que l'invitation est remplacee, revoquee ou effacee.
ALTER TABLE "external_invitations" ADD COLUMN IF NOT EXISTS "tokenEnc" TEXT;
ALTER TABLE "external_invitations" DROP CONSTRAINT IF EXISTS "external_invitations_token_pending_only";
ALTER TABLE "external_invitations" ADD CONSTRAINT "external_invitations_token_pending_only" CHECK (
  "tokenEnc" IS NULL OR ("mailSentAt" IS NULL AND "supersededAt" IS NULL AND "revokedAt" IS NULL AND "deletedAt" IS NULL)
);
