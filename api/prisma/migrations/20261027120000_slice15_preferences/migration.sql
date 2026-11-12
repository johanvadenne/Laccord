-- Tranche 15 (§5 des parametres, interface-ecran-accueil §9) : preferences d'affichage et etats de decouverte, une ligne par personne.
-- Nouvelle table : aucun verrou sur une table existante. Supprimee a l'anonymisation du compte.
-- Aucun verrou long : la cle etrangere vers "users" prend un verrou bref ; abandon au bout de 5 s plutot que d attendre.
SET LOCAL lock_timeout = '5s';
CREATE TABLE "user_preferences" (
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'AUTO',
    "palette" TEXT NOT NULL DEFAULT 'DEFAUT',
    "bullesNouveautes" BOOLEAN NOT NULL DEFAULT true,
    "bullesActions" BOOLEAN NOT NULL DEFAULT true,
    "decouverteVue" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
