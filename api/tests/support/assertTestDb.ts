import { assertTestDatabase } from "./testDb";

// Execute dans chaque worker avant les fichiers de test : jamais de test contre une base non `_test`.
if (process.env.DATABASE_URL) assertTestDatabase(process.env.DATABASE_URL);
