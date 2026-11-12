-- Tranche 15 : changement d'adresse e-mail (code hache envoye a la NOUVELLE adresse) et appareils connus (alerte R-1325).
-- Nouvelles tables : aucun verrou sur une table existante. Les deux sont videes a l'anonymisation du compte (et ON DELETE CASCADE).
-- Aucun verrou long : la cle etrangere vers "users" prend un verrou bref ; abandon au bout de 5 s plutot que d attendre.
SET LOCAL lock_timeout = '5s';
CREATE TABLE "email_change_requests" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "newEmail" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_change_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "email_change_requests_userId_createdAt_idx" ON "email_change_requests"("userId", "createdAt");
CREATE INDEX "email_change_requests_newEmail_createdAt_idx" ON "email_change_requests"("newEmail", "createdAt");
CREATE INDEX "email_change_requests_expiresAt_idx" ON "email_change_requests"("expiresAt");
ALTER TABLE "email_change_requests" ADD CONSTRAINT "email_change_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "known_devices" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fingerprintHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "alertSentAt" TIMESTAMP(3),

    CONSTRAINT "known_devices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "known_devices_userId_fingerprintHash_key" ON "known_devices"("userId", "fingerprintHash");
ALTER TABLE "known_devices" ADD CONSTRAINT "known_devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
