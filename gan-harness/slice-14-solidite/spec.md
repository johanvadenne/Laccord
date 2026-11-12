# Tranche 14 — Solidité : secret du vote final, sessions révocables, intégrité, CI et isolation des tests

Cette tranche n'ajoute aucune fonction visible : elle **rembourse la dette technique** accumulée depuis la tranche 1 et corrige des faiblesses de sécurité connues. Les tranches 1 à 13 sont en production (serveur de test, VPS 1 vCPU / 2 Go) avec des données (de test) ; **toute migration doit être additive ou réversible, rejouable depuis une base vierge, et sans perte de données**. Aucune régression : tests API (1639 + nouveaux), web (291), composants (259), mobile (854) tous verts ; `npm run typecheck`, `svelte-check`, `flutter analyze` propres.

Sources : `gan-harness/slice-*/generator-state.md` et `feedback/*.md` (sections « non traité » / « dette »), doc/choix-techniques.md (§4 authentification, §12 sécurité, §13 sauvegardes), doc/specification-fonctionnelle-v1.md (R-80, vote secret).

## Objectifs (par priorité)

### 1. Vote final réellement secret (dette de la tranche 4)
Aujourd'hui `votes_finaux` stocke `userId` ET la valeur du vote dans la même ligne : le secret du vote n'est tenu qu'au niveau de l'API, pas dans la base (cf. R-80). Appliquer la **même conception que les sondages anonymes** (tranches 11-12) : participation séparée du contenu, **enveloppes chiffrées** pendant le vote (AES-256-GCM, sous-clé de `POLL_BALLOT_KEY` avec identifiant de clé, AAD = vote + identifiant de la participation), **scellement** idempotent à la clôture (bulletins insérés d'un coup dans un ordre aléatoire, identifiants aléatoires, un seul xmin, enveloppes vidées), résultats publiés seulement après scellement, aucun horodatage corrélable. Conserver toutes les règles actuelles (modification du vote jusqu'à la clôture, commentaire facultatif, masquage de commentaire par modération, quorum, majorité, résultats, notifications, accueil « vote final non voté = action attendue »). **Migration des données existantes** : les votes finaux **en cours** sont convertis en enveloppes au démarrage (comme pour les sondages) ; les votes **terminés** sont scellés (agrégats conservés, lien utilisateur→valeur supprimé) ; documenter ce qui est irréversible et sauvegarder avant. Preuve par test d'intégration Postgres réel : avant clôture aucune jointure (xmin, ctid, ordre, timestamps, FK) ne relie un votant à sa valeur ; après scellement non plus ; le commentaire (nominatif ou anonyme selon le mode du sujet) suit la même règle que l'existant.

### 2. Sessions révocables (déconnexion réelle)
Aujourd'hui le cookie `laccord_session` est un identifiant d'utilisateur signé valable 30 jours : **la déconnexion ne le révoque pas** (un cookie volé reste valable) et il n'existe pas de `GET /auth/me`. Introduire des **sessions côté serveur** : table `sessions` (id aléatoire 256 bits stocké haché, userId, createdAt, lastSeenAt avec mise à jour bornée, expiresAt, revokedAt, appareil/agent tronqué sans PII), cookie = identifiant de session signé ; `POST /auth/logout` révoque la session ; `POST /auth/logout-all` révoque toutes les sessions de l'utilisateur ; `GET /auth/me` ; liste « mes appareils connectés » (API + écran web simple dans les paramètres : appareil, dernière activité, bouton « Déconnecter » avec confirmation) ; expiration glissante raisonnable (30 jours, renouvelée si utilisée) ; migration : les anciens cookies signés (userId seul) **sont acceptés une dernière fois puis convertis en session** pendant une période de grâce courte (ou refusés avec un message clair — choisir et documenter), le mobile (`mobile/`) doit continuer à fonctionner et gérer un cookie rotatif. Aucune fuite : jamais d'identifiant de session en clair dans la base (haché), les logs ou les réponses.

### 3. Intégrité référentielle (~31 colonnes `*UserId` sans clé étrangère)
Inventorier toutes les colonnes `*UserId` (et `*ByUserId`) sans FK dans `schema.prisma`, vérifier l'absence d'orphelins en base de dev/prod (script de contrôle, résultats consignés), puis ajouter les clés étrangères avec une politique `ON DELETE` choisie et documentée par colonne (RESTRICT pour l'historique, SET NULL pour les actions de modération, CASCADE pour les données dérivées), **posées `NOT VALID` puis `VALIDATE CONSTRAINT`** quand c'est sûr, en plusieurs migrations rejouables ; index sur chaque FK. Ajouter les index manquants connus (`Notification.sujetId`, `GroupNotificationPreference.groupId`, …) à partir de l'analyse des requêtes lentes (`EXPLAIN` sur les 10 requêtes les plus fréquentes : accueil, listes, agenda, notifications). Ne pas ajouter de suppression de compte (hors périmètre) mais vérifier qu'une future suppression ne serait pas bloquée sans le savoir (documenter).

### 4. Tests isolés de la base de développement
Les suites d'intégration partagent `laccord_dev` avec les serveurs de dev et les évaluateurs (tâches pg-boss résiduelles, plafonds par domaine, `max_connections`) : des échecs intermittents ont été observés. Créer une **base de test dédiée** (`laccord_test`, créée et migrée automatiquement par un `globalSetup` de vitest depuis un schéma vierge, détruite/recréée proprement), schéma pg-boss de test isolé, plafonds et horloge indépendants des données de dev ; refuser de lancer les tests d'intégration contre une base dont le nom ne se termine pas par `_test` (garde-fou) ; les suites doivent passer **même quand une API de dev tourne** sur `laccord_dev`. Documenter dans `README.md`.

### 5. Intégration continue locale et prête pour GitHub
Aucun dépôt distant n'existe : fournir (a) `scripts/ci.sh` (ou `npm run ci`) qui exécute en séquence : typecheck + typecheck:tests API, tests API, tests web, tests composants, `svelte-check`, `vite build`, régénération d'`openapi.json` et **échec s'il diffère du fichier committé**, `flutter analyze` + `flutter test` (si le SDK est présent), contrôle de rejeu des migrations sur base jetable, `npm audit --audit-level=high` (api, web) ; (b) un **hook git `pre-push`** versionné (`.githooks/`, activé par `git config core.hooksPath .githooks` documenté) qui lance une version rapide ; (c) `.github/workflows/ci.yml` prêt à l'emploi pour le jour où le dépôt sera sur GitHub (Node 22, Postgres 16 en service, cache npm, Flutter). Le script doit fonctionner sous Windows (Git Bash) et Linux, s'arrêter au premier échec avec un message clair, et ne jamais lire `api/.env`.

### 6. Dépendances et vulnérabilités
`npm audit` (api, web) et `flutter pub outdated` : corriger les vulnérabilités **high/critical** exploitables ; consigner les autres ; ne pas faire de montée de version majeure risquée (Prisma 6, Svelte 6, etc.) sans justification ; tests verts avant/après.

### 7. Fiabilité des envois différés : un seul moteur
La mécanique « revendiquer → envoyer → terminer → relâcher → balayer » (reprise après crash, compteurs d'échec par étape, destinataires bornés) est copiée pour les annonces, événements, sondages et accès extérieurs : extraire un module générique (`claimAndDeliver` ou équivalent) **sans changer les comportements** (tous les tests existants restent verts), puis y migrer les quatre usages ; supprimer le code dupliqué.

### 8. Contrat OpenAPI et petits défauts connus
Corriger les incohérences de nullabilité du contrat relevées par le mobile (`monChoix` non nul sur le GET mais nullable sur la réponse du PUT, `maReponse` des événements sans `nullable`, etc.), ordre stable de `monChoix`, pagination bornée de la liste des notifications (curseur ou limit/offset avec total), `markAllRead` en une requête, validation du payload SSE côté web (`notificationsStream.ts`), `limit` documenté = limite réelle. Ajouter un test qui compare les réponses réelles des routes principales au schéma OpenAPI (au moins accueil, annonces, événements, sondages, notifications).

### 9. Authentification : force brute
Vérifier et corriger si besoin : tentative de **code à 6 chiffres** (limite d'essais par adresse et par IP, invalidation du code après N échecs, délais), `POST /auth/request-code` limité par IP (pas seulement par adresse), messages identiques que le compte existe ou non (R-110), comparaison à temps constant, aucune énumération de comptes. Tests de force brute (par exemple 1000 essais ne doivent pas permettre de trouver un code).

## Hors périmètre (ne pas faire)

Nouvelles fonctions utilisateur ; suppression/export de compte ; OAuth ; stockage de fichiers ; paiement ; app mobile (sauf adaptation au nouveau cookie de session, avec ses tests) ; refonte Prisma 6 ; sauvegarde hors VPS (décision du propriétaire en attente).

## Règles

- Horloge injectée, erreurs typées sans cast, JSON mal formé → 400, secrets obligatoires en production avec contrôle de longueur (toute NOUVELLE variable d'environnement est ajoutée à `api/src/env.ts`, `docker-compose.prod.yml` avec `${VAR:?...}`, `.env.prod.example`, et signalée dans le rapport final pour que le chef de projet l'ajoute au serveur avant déploiement).
- Migrations additives, rejouables, testées depuis base vierge ET depuis une copie de l'état actuel de la base de développement.
- Aucune lecture de `api/.env`, aucune réinitialisation de la base de dev, pas de `taskkill`, pas de requête vers la production.

## Tests exigés

- Intégration Postgres réelle : preuve du secret du vote final (tous les canaux) avant et après scellement, migration des votes en cours et terminés, concurrence (50 votes, modifications), crash en plein scellement, sessions (révocation immédiate, logout-all, expiration, rotation, période de grâce, 401 tardif), FK (orphelins refusés, migration sur données existantes), force brute du code, isolation (suite passe avec une API de dev active), moteur de livraison (mêmes comportements qu'avant pour les quatre usages).
- Mobile : tests du nouveau cookie de session et de la déconnexion.
- `scripts/ci.sh` exécuté et vert de bout en bout ; `ci.yml` valide (lint YAML).
