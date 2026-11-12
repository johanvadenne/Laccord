-- Invariant de clôture : un projet est CLOS si et seulement si closedAt est renseigné.
-- (Prisma ne modélise pas les contraintes CHECK : elle est invisible pour `migrate diff`, donc sans dérive signalée.)
ALTER TABLE "projects"
  ADD CONSTRAINT "projects_closed_consistency"
  CHECK (("status" = 'CLOS') = ("closedAt" IS NOT NULL));
