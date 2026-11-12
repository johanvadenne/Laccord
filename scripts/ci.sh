#!/usr/bin/env bash
# Integration continue locale (Git Bash sous Windows, Linux). S'arrete au premier echec.
#
#   scripts/ci.sh          complet
#   scripts/ci.sh --fast   rapide (typecheck, tests API, openapi) : utilise par le hook pre-push
#
# Ne lit jamais api/.env lui-meme (seul dotenv, dans les outils, le charge). DATABASE_URL peut venir de l'environnement.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
FAST=0
[ "${1:-}" = "--fast" ] && FAST=1

if [ -d "$ROOT/.devdata/flutter/bin" ]; then export PATH="$ROOT/.devdata/flutter/bin:$PATH"; fi

STEP=""
trap 'rc=$?; if [ $rc -ne 0 ]; then echo; echo "CI ECHEC a l etape : ${STEP}" >&2; fi' EXIT

step() { STEP="$1"; echo; echo "==> $1"; }

step "Scripts : droits d'execution versionnes (git ls-files -s)"
EXPECTED_EXEC="scripts/ci.sh scripts/backup.sh scripts/deploy.sh scripts/audit-check.mjs scripts/check-orphans.mjs scripts/copy-dev-db.mjs scripts/replay-migrations.mjs .githooks/pre-push"
for f in $EXPECTED_EXEC; do
  mode="$(git ls-files -s -- "$f" | cut -d' ' -f1)"
  if [ "$mode" != "100755" ]; then
    echo "$f doit etre versionne executable (mode 100755, actuel : ${mode:-absent}) : git update-index --chmod=+x $f" >&2
    exit 1
  fi
done

step "API : typecheck (sources + tests)"
(cd api && npm run typecheck)

step "API : tests (base dediee laccord_test)"
(cd api && npx vitest run)

step "Contrat OpenAPI : regeneration, doit etre identique au fichier committe"
BEFORE="$(mktemp)"
git show HEAD:openapi/openapi.json > "$BEFORE"
(cd api && npm run openapi:print >/dev/null)
if ! cmp -s "$BEFORE" openapi/openapi.json; then
  echo "openapi/openapi.json differe de la sortie de openapi:print : committez le fichier regenere." >&2
  exit 1
fi

if [ "$FAST" = "1" ]; then
  STEP=""; echo; echo "CI rapide OK"; exit 0
fi

step "Web : tests unitaires"
(cd web && npx vitest run)

step "Web : tests de composants"
(cd web && npx vitest run --config vitest.component.config.ts)

step "Web : tests d'intégration (en série)"
(cd web && npx vitest run --config vitest.integration.config.ts)

step "Web : svelte-check"
npm run check --workspace=web

step "Web : vite build"
(cd web && npx vite build >/dev/null)

step "Migrations : rejeu sur base jetable + migrate diff vide"
node scripts/replay-migrations.mjs

step "Audit des dependances (high et plus) : api"
node scripts/audit-check.mjs api
step "Audit des dependances (high et plus) : web"
node scripts/audit-check.mjs web

if command -v flutter >/dev/null 2>&1; then
  step "Mobile : flutter analyze"
  (cd mobile && flutter analyze)
  step "Mobile : flutter test"
  (cd mobile && flutter test)
else
  echo; echo "(flutter absent : etapes mobile ignorees)"
fi

STEP=""
echo; echo "CI complete OK"
