-- Tranche 15 (R-1330 a R-1332) : demandes d'export de donnees. Nouvelle table (aucun verrou sur une table existante).
-- `tokenHash` : empreinte HMAC du jeton du lien (jamais le jeton). `payload` : le fichier prepare, efface a l'expiration, a la revocation
-- et a l'anonymisation du compte. Au plus UNE demande active par personne (index unique partiel).
-- Aucun verrou long : la cle etrangere vers "users" prend un verrou bref ; abandon au bout de 5 s plutot que d attendre.
SET LOCAL lock_timeout = '5s';
CREATE TABLE "data_exports" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DEMANDEE',
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3),
    "preparedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "tokenHash" TEXT,
    "payload" TEXT,
    "downloads" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "data_exports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "data_exports_tokenHash_key" ON "data_exports"("tokenHash");
CREATE INDEX "data_exports_userId_requestedAt_idx" ON "data_exports"("userId", "requestedAt");
CREATE INDEX "data_exports_status_expiresAt_idx" ON "data_exports"("status", "expiresAt");
-- Une seule demande active (non terminee) par personne : ecrit a la main, Prisma ne decrit pas les index partiels.
CREATE UNIQUE INDEX "data_exports_one_active_per_user" ON "data_exports"("userId") WHERE "status" IN ('DEMANDEE', 'EN_PREPARATION', 'PRETE');
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
