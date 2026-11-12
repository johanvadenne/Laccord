-- Tranche 15 : journal de moderation du groupe quand un administrateur est designe automatiquement apres la suppression d'un compte. Additive.
ALTER TYPE "ModerationJournalType" ADD VALUE IF NOT EXISTS 'ADMINISTRATEUR_DESIGNE_AUTO';
