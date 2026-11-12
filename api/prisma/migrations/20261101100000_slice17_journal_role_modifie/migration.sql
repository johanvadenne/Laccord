-- Tranche 17 : journal de moderation quand un administrateur change le role d'un membre ou transfere l'administration. Additive, rejouable.
ALTER TYPE "ModerationJournalType" ADD VALUE IF NOT EXISTS 'ROLE_MODIFIE';
