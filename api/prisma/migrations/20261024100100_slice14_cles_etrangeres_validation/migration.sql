-- Tranche 14 : VALIDATE CONSTRAINT des clés étrangères posées NOT VALID, quand c'est sûr.
-- Pour chaque clé étrangère vers users(id) non validée : si AUCUNE ligne n'est orpheline, la contrainte est validée
-- (verrou léger SHARE UPDATE EXCLUSIVE, écritures non bloquées). Sinon elle reste NOT VALID (elle protège déjà toute
-- nouvelle ligne), un avertissement est émis, et rien n'est supprimé : voir scripts/check-orphans.mjs pour lister les
-- orphelins et `node scripts/check-orphans.mjs --validate` pour finir la validation après correction.
DO $$
DECLARE
  c RECORD;
  orphans bigint;
BEGIN
  FOR c IN
    SELECT k.conname, r.relname AS tbl, a.attname AS col
    FROM pg_constraint k
    JOIN pg_class r ON r.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = r.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = k.conkey[1]
    WHERE k.contype = 'f' AND NOT k.convalidated AND k.confrelid = 'users'::regclass AND array_length(k.conkey, 1) = 1
  LOOP
    EXECUTE format('SELECT count(*) FROM %I x WHERE x.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = x.%I)', c.tbl, c.col, c.col) INTO orphans;
    IF orphans = 0 THEN
      EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', c.tbl, c.conname);
    ELSE
      RAISE WARNING 'FK % (%.%) laissée NOT VALID : % ligne(s) orpheline(s)', c.conname, c.tbl, c.col, orphans;
    END IF;
  END LOOP;
END $$;
