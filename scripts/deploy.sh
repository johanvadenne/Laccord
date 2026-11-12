#!/usr/bin/env bash
# Déploie la version committée (HEAD) sur le VPS.
#
# Usage : scripts/deploy.sh            (lancé depuis la racine du dépôt)
# Variables : DEPLOY_HOST (défaut debian@179.237.97.240), DEPLOY_KEY (clé privée SSH)
#
# Les images sont construites SUR le serveur, un service à la fois (1 vCPU,
# 2 Go de RAM + swap). Seul ce qui est committé est envoyé : un .env local ou
# des fichiers non suivis ne partent jamais. Le .env du serveur n'est pas touché.
set -euo pipefail

HOST="${DEPLOY_HOST:-debian@179.237.97.240}"
KEY="${DEPLOY_KEY:-$HOME/kDrive/dev/ssh/ardoise/id_rsa}"
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Des modifications non committées existent : seul HEAD est déployé." >&2
fi

# Sauvegarde AVANT toute modification du serveur : si elle échoue, le déploiement
# s'arrête (set -e). Un échec silencieux de cette étape est passé inaperçu du 18 au
# 21 octobre (script devenu non exécutable à chaque déploiement). SKIP_BACKUP=1 ne
# sert que pour le tout premier déploiement, quand la base n'existe pas encore.
if [ "${SKIP_BACKUP:-0}" != "1" ]; then
  echo "==> Sauvegarde de la base avant déploiement"
  "${SSH[@]}" 'test -f ~/laccord/scripts/backup.sh || { echo "backup.sh absent : premier déploiement ? (SKIP_BACKUP=1)" >&2; exit 1; }
    bash ~/laccord/scripts/backup.sh'
fi

echo "==> Envoi des sources (HEAD $(git rev-parse --short HEAD))"
git archive HEAD api web package.json package-lock.json \
  docker-compose.prod.yml Caddyfile .dockerignore scripts/backup.sh \
  | "${SSH[@]}" 'mkdir -p ~/laccord && cd ~/laccord && tar -xf - && chmod 700 scripts/*.sh'

echo "==> Construction des images (séquentielle)"
"${SSH[@]}" 'cd ~/laccord && test -f .env || { echo "~/laccord/.env manquant" >&2; exit 1; }
  docker compose -f docker-compose.prod.yml build api && docker compose -f docker-compose.prod.yml build web'

echo "==> Démarrage"
"${SSH[@]}" 'cd ~/laccord && docker compose -f docker-compose.prod.yml up -d --remove-orphans && docker image prune -f >/dev/null && docker builder prune -f --keep-storage 2GB >/dev/null && docker compose -f docker-compose.prod.yml ps'

# Le Caddyfile est monté en fichier unique : l'extraction (tar) le remplace par un NOUVEAU fichier, mais le conteneur
# continue de voir l'ancien (même chemin, autre inode) et `caddy reload` répond « config is unchanged ». On compare donc le
# fichier vu par le conteneur à celui du serveur, et on recrée Caddy (coupure < 2 s, certificats dans un volume) s'ils diffèrent.
"${SSH[@]}" 'cd ~/laccord && if docker compose -f docker-compose.prod.yml exec -T caddy cat /etc/caddy/Caddyfile | cmp -s - Caddyfile; then echo "Caddyfile à jour dans le conteneur"; else echo "Caddyfile modifié : recréation de Caddy"; docker compose -f docker-compose.prod.yml up -d --force-recreate caddy; fi'

# Dernière sauvegarde : alerte si elle a plus de 26 h (le timer quotidien échoue en silence sinon).
"${SSH[@]}" 'newest=$(ls -t ~/backups/laccord-*.dump.enc 2>/dev/null | head -1)
  if [ -z "$newest" ]; then echo "ALERTE : aucune sauvegarde trouvée" >&2
  elif [ -n "$(find "$newest" -mmin +1560)" ]; then echo "ALERTE : la dernière sauvegarde a plus de 26 h : $newest" >&2
  else echo "Dernière sauvegarde : $newest"; fi'
