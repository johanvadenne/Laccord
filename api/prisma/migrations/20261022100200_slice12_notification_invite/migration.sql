-- Tranche 12 : notification aux organisateurs quand une personne invitee exterieure repond (regroupee, sans adresse).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'REPONSE_INVITE_EXTERIEUR';
