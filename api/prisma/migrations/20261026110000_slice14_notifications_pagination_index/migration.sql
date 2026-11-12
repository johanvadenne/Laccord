-- Pagination du centre de notifications (tranche 14) : ORDER BY "createdAt" DESC, "id" DESC LIMIT n OFFSET m par personne, sans tri.
-- Additive. (Table de taille modeste ; pour une table volumineuse, creer l'index CONCURRENTLY hors transaction.)
CREATE INDEX "notifications_userId_createdAt_id_idx" ON "notifications"("userId", "createdAt" DESC, "id" DESC);
