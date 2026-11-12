#!/usr/bin/env bash
# Sauvegarde chiffrée quotidienne de la base PostgreSQL (à lancer SUR le VPS).
#
#   ~/laccord/scripts/backup.sh           crée ~/backups/laccord-AAAAMMJJ-HHMM.dump.enc
#   ~/laccord/scripts/backup.sh restore-test <fichier.dump.enc>
#                                          restaure dans une base jetable et compte les tables
#
# Chiffrement : AES-256 (openssl, PBKDF2), clé dans ~/laccord/backup.key (600,
# générée au premier lancement). CETTE CLÉ DOIT ÊTRE COPIÉE HORS DU VPS : sans
# elle, les sauvegardes sont illisibles.
# Une copie hors du VPS reste à mettre en place (décision T-02) : ce script ne
# protège que d'une erreur de manipulation, pas de la perte du serveur.
set -euo pipefail

BASE="$HOME/laccord"
DEST="$HOME/backups"
KEY="$BASE/backup.key"
KEEP_DAYS="${KEEP_DAYS:-7}"
COMPOSE=(docker compose -f "$BASE/docker-compose.prod.yml" --project-directory "$BASE")

umask 077
mkdir -p "$DEST"
[ -f "$KEY" ] || { openssl rand -hex 32 > "$KEY"; chmod 600 "$KEY"; echo "Clé de sauvegarde créée : $KEY (à copier hors du VPS)" >&2; }

if [ "${1:-}" = "restore-test" ]; then
  FILE="${2:?fichier .dump.enc requis}"
  DB="restore_test_$$"
  "${COMPOSE[@]}" exec -T postgres createdb -U laccord "$DB"
  trap '"${COMPOSE[@]}" exec -T postgres dropdb -U laccord --if-exists "$DB" >/dev/null' EXIT
  openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$KEY" -in "$FILE" \
    | "${COMPOSE[@]}" exec -T postgres pg_restore -U laccord -d "$DB" --no-owner
  "${COMPOSE[@]}" exec -T postgres psql -U laccord -d "$DB" -tAc \
    "select count(*) || ' tables, ' || (select count(*) from users) || ' utilisateurs' from information_schema.tables where table_schema='public'"
  exit 0
fi

OUT="$DEST/laccord-$(date +%Y%m%d-%H%M).dump.enc"
"${COMPOSE[@]}" exec -T postgres pg_dump -U laccord -d laccord -Fc \
  | openssl enc -aes-256-cbc -pbkdf2 -pass "file:$KEY" -out "$OUT"
[ -s "$OUT" ] || { echo "Sauvegarde vide : $OUT" >&2; rm -f "$OUT"; exit 1; }
find "$DEST" -name 'laccord-*.dump.enc' -mtime +"$KEEP_DAYS" -delete
echo "OK $OUT ($(du -h "$OUT" | cut -f1))"
