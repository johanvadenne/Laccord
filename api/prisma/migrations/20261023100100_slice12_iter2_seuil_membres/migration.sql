-- Seuil d'anonymat (SEC-A) : seuls les MEMBRES comptent pour atteindre le nombre minimal de repondants. Le nombre de membres ayant
-- repondu est fige AU SCELLEMENT (agregat sans lien avec un bulletin) : il ne baisse pas si un compte est supprime ensuite.
-- NULL : sondage scelle avant cette migration (le seuil reste mesure sur les bulletins, comme avant).
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "sealedMemberCount" INTEGER;
ALTER TABLE "polls" ADD CONSTRAINT "polls_sealed_member_count_ok" CHECK ("sealedMemberCount" IS NULL OR "sealedMemberCount" >= 0);
