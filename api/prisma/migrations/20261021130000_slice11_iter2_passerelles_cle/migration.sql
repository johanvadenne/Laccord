-- Passerelles des sondages (PASSERELLES-1) : cle d'idempotence cote sujet et cote evenement. Un sujet / un evenement cree depuis
-- un sondage porte l'identifiant du sondage ; deux creations (appels paralleles, rejeu apres un echec du rattachement) ne
-- peuvent jamais produire deux objets. NULL pour tout le reste (plusieurs NULL autorises par l'index unique).
ALTER TABLE "sujets" ADD COLUMN IF NOT EXISTS "sourcePollId" TEXT;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "sourcePollId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "sujets_sourcePollId_key" ON "sujets"("sourcePollId");
CREATE UNIQUE INDEX IF NOT EXISTS "events_sourcePollId_key" ON "events"("sourcePollId");
