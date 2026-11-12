-- Tranche 15 (§7.3) : notification des organisateurs quand une responsabilite de tache est retiree (compte supprime). Additive.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'RESPONSABILITE_LIBEREE';
