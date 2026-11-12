# Laccord — Slice 1 : authentification, groupes, invitations, validation des membres

Application de décision collective pour groupes (village, association). Cette
tranche couvre le parcours : connexion par e-mail (code à 6 chiffres + lien
instantané) → création d'un groupe → invitation → demande d'adhésion →
validation par l'administrateur → écran d'accueil. Voir `gan-harness/spec.md`
pour le détail des règles, et `doc/` pour les spécifications produit
d'origine.

## Structure du monorepo

```
api/        API Hono (TypeScript) + Zod, contrat OpenAPI (@hono/zod-openapi), Prisma + PostgreSQL
web/        Application web SvelteKit (rendu serveur)
openapi/    Contrat OpenAPI généré (openapi.json), pour consultation hors serveur
doc/        Spécifications produit (existant, non modifié)
```

`api/` et `web/` forment un workspace npm : le web importe les schémas Zod et
types du contrat (`@laccord/api/contract`) directement depuis l'API, pour que
les deux côtés valident exactement les mêmes formes de données.

## Démarrage avec Docker Compose (recommandé)

Prérequis : Docker et Docker Compose.

```bash
docker compose up --build
```

- Web : http://localhost:3000
- API : http://localhost:3001 (contrat OpenAPI : http://localhost:3001/openapi.json)
- PostgreSQL : localhost:5432 (utilisateur/mot de passe/base : `laccord` / `laccord` / `laccord`)

Le conteneur `api` applique les migrations Prisma au démarrage
(`prisma migrate deploy`) avant de lancer le serveur. Aucune configuration
manuelle n'est nécessaire : `docker compose up` suffit.

Les e-mails (code de connexion + lien) ne sont pas envoyés réellement en
local : ils sont écrits dans les logs du conteneur `api`
(`docker compose logs -f api`), grâce à `MAIL_DRIVER=console`. Cherchez un
bloc comme :

```
[mail:console] Connexion à Laccord
À : alice@example.org
Lien de connexion instantanée : http://localhost:3000/connexion/confirmer?token=...
Ou saisissez ce code : 482915
```

> **Note sur cet environnement de développement** : ce dépôt a été préparé
> dans un environnement où Docker n'était pas disponible. Le fichier
> `docker-compose.yml` suit la configuration standard (services `postgres`,
> `api`, `web`, migrations automatiques) mais n'a pas pu être exécuté
> lui-même pendant le développement ; le parcours complet a en revanche été
> testé de bout en bout via le mode sans Docker ci-dessous, qui utilise
> exactement le même code applicatif (API et web inchangés).

## Démarrage sans Docker (mode utilisé pour développer et tester cette tranche)

Prérequis : Node.js ≥ 20, et un serveur PostgreSQL accessible en local.

### 1. Base de données

Utilisez un PostgreSQL existant, ou créez-en un dédié au projet pour ne pas
toucher à une instance déjà installée sur la machine. Exemple avec les
outils PostgreSQL déjà présents sur le système (Windows, chemin à adapter) :

```bash
# Initialise un cluster isolé dans .devdata/ (ignoré par git), sur un port dédié
initdb -D .devdata/pgcluster -U laccord --auth=trust -E UTF8
pg_ctl -D .devdata/pgcluster -l .devdata/pg.log -o "-p 5433" start
createdb -h 127.0.0.1 -p 5433 -U laccord laccord_dev
```

Avec un PostgreSQL déjà en service, créez simplement une base
`laccord_dev` et adaptez `DATABASE_URL` dans `api/.env`.

### 2. Variables d'environnement

```bash
cp api/.env.example api/.env
cp web/.env.example web/.env
```

Ajustez `DATABASE_URL` dans `api/.env` si besoin (voir le fichier d'exemple).

### 3. Installation et migrations

```bash
npm install                      # installe api/ et web/ (workspaces npm)
npm run --workspace=api prisma:migrate   # applique le schéma Prisma
```

### 4. Lancer les deux serveurs

Dans deux terminaux :

```bash
npm run dev:api     # API Hono sur http://localhost:3001
npm run dev:web      # Web SvelteKit sur http://localhost:3000
```

Ouvrez **http://localhost:3000/connexion**. Le code et le lien de connexion
apparaissent dans les logs du terminal `dev:api` (voir ci-dessus,
`MAIL_DRIVER=console`).

## Tests automatisés

```bash
npm test                     # tests api + web
npm run test:api             # 54 tests Vitest : hachage, rate limiting,
                              # transitions de statut, unicité (userId, groupId),
                              # permissions (admin uniquement), scénarios d'auth complets
npm run test:web              # tests Vitest côté web (helpers serveur)
```

Vérification des types (**à exécuter avant chaque commit** — `api/tsconfig.json`
n'inclut que `src/`, donc un appel cassé par un changement de signature dans
un fichier de `tests/` ne serait jamais détecté sans cette étape) :

```bash
npm run --workspace=api typecheck      # tsc --noEmit sur src/ PUIS sur src/+tests/
npm run --workspace=web check          # svelte-check
```

`npm run --workspace=api typecheck` enchaîne deux étapes : `tsc --noEmit -p
api/tsconfig.json` (comme `build`, sur `src/` seul) puis `npm run
typecheck:tests --workspace=api` (`tsc --noEmit -p api/tsconfig.test.json`,
`src/` + `tests/`).

### Tests isolés de la base de développement (tranche 14)

Les tests d'intégration de l'API ne tournent **jamais** sur `laccord_dev` : un `globalSetup` Vitest
(`api/tests/globalSetup.ts`) détruit puis recrée la base **`laccord_test`** (même serveur que `DATABASE_URL`,
nom dérivé : `laccord_dev` → `laccord_test`, ou `LACCORD_TEST_DATABASE_URL`) et y applique toutes les migrations
depuis un schéma vierge. pg-boss y vit dans son propre schéma, sans tâche résiduelle. Un **garde-fou** refuse de lancer
(et de supprimer) toute base dont le nom ne se termine pas par `_test`. Les suites passent donc aussi quand une API de
dev tourne sur `laccord_dev`. Le rôle Postgres doit pouvoir créer des bases (`CREATEDB`).

**Connexions** : la concurrence est bornée (`api/vitest.config.ts` : 4 fichiers de test en parallèle, 4 connexions par client Prisma de test). Pic mesuré avec `pg_stat_activity` : ~20 connexions sur `laccord_test` (79 avant), et la suite passe 3 fois de suite avec 45 connexions déjà tenues par une API de dev utilisée (total ~67 sur `max_connections=100`). Limite restante : DEUX API de dev très utilisées en plus de la suite peuvent encore saturer `max_connections` ; arrêter l'une d'elles ou lancer `npx vitest run --poolOptions.forks.maxForks=2`.

### Intégration continue locale (tranche 14)

```bash
scripts/ci.sh            # complet : typecheck, tests API/web/composants, svelte-check, build, openapi, rejeu des migrations,
                         # audit des dépendances, flutter analyze + test (si le SDK est présent) ; s'arrête au premier échec
scripts/ci.sh --fast     # typecheck + tests API + contrat OpenAPI (utilisé par le hook pre-push)
git config core.hooksPath .githooks     # active le hook pre-push versionné (.githooks/pre-push)
```

Fonctionne sous Git Bash (Windows) et Linux, ne lit jamais `api/.env` lui-même. Échec si `openapi/openapi.json` diffère de la
sortie de `npm run openapi:print --workspace=api` (régénérez puis committez). `.github/workflows/ci.yml` fait de même sur GitHub
(Node 22, Postgres 16 en service) le jour où le dépôt y sera. Outils : `scripts/replay-migrations.mjs` (rejeu sur base jetable),
`scripts/check-orphans.mjs` (orphelins avant clé étrangère), `scripts/copy-dev-db.mjs` (copie jetable de l'état de dev),
`scripts/audit-check.mjs` (audit npm avec exceptions consignées dans `scripts/audit-exceptions.json`).

## Parcours fonctionnel couvert

1. `/connexion` → saisie e-mail → `/connexion/code` (code à 6 chiffres) ou
   `/connexion/confirmer` (lien instantané, confirmation explicite requise —
   R-114) → première connexion → `/bienvenue` (nom obligatoire — R-120).
2. `/groupes/nouveau` → création d'un groupe « Village » → créateur
   administrateur actif (R-251).
3. `/groupes/[id]/inviter` → génération d'un lien d'invitation (admin),
   désactivable (R-03).
4. Un second utilisateur suit le lien `/rejoindre/[token]` → contexte du
   groupe affiché → connexion par e-mail (invitation conservée côté serveur,
   R-102/R-115) → demande d'adhésion explicite → statut *En attente*.
5. `/groupes/[id]/membres` (admin) → validation → statut *Actif*.
6. `/groupes` → liste des groupes de l'utilisateur connecté.

## Sécurité de l'authentification

- Code (6 chiffres) et jeton de lien **hachés** (HMAC-SHA256 avec une clé
  serveur) en base — jamais stockés en clair (R-113).
- Message identique après saisie de l'e-mail, que le compte existe ou non
  (R-110) : l'étape `request-code` ne touche jamais la table `User`.
- Un code et un lien d'une même demande partagent la même ligne
  `AuthRequest` : consommer l'un invalide l'autre (R-111).
- Le lien ne se consomme jamais par une simple requête `GET` automatique
  (anti-virus de messagerie) : `GET /auth/verify-link` ne fait que consulter
  l'état, et `/connexion/confirmer` exige un clic explicite avant d'appeler
  `POST /auth/consume-link` (R-114).
- Limites : 5 tentatives de code, 60 s avant un nouvel envoi, 5 e-mails par
  adresse et par heure, validité de 15 minutes, usage unique. **Force brute (tranche 14)** : budget de 10 échecs par adresse et par
  heure (redemander un code ne remet pas les essais à zéro), 10 demandes de code par IP et par heure, 30 vérifications par IP et par
  15 minutes (`POST /auth/*`, 429 + `Retry-After`), comparaison factice quand aucune demande n'existe.
- **Sessions révocables (tranche 14)** : le cookie porte un jeton de session (haché en base), `POST /auth/logout` le révoque,
  `POST /auth/logout-all` révoque tous les appareils, `GET /auth/me`, « Mes appareils connectés » (`/parametres/appareils`).
  Voir `doc/sessions.md`.
- **Vote final secret (tranche 14)** : enveloppes chiffrées pendant le vote, scellement à la clôture. Voir `doc/vote-final-secret.md`.
- Intégrité référentielle, index et plans : `doc/integrite-referentielle.md`, `doc/explain-requetes.md`.

## Contrat API

Le contrat OpenAPI est généré depuis les schémas Zod (source de vérité) :

```bash
npm run --workspace=api openapi:print   # écrit openapi/openapi.json
```

Avec l'API démarrée, il est aussi consultable sur
`http://localhost:3001/openapi.json`.

## Profil, paramètres, mes données, fiche d'un membre (tranche 15)

Écrans web : `/parametres` (profil, nom par groupe), `/parametres/connexion`, `/parametres/notifications`, `/parametres/affichage` (thème clair/sombre/automatique,
palettes, bulles), `/parametres/appareils`, `/parametres/donnees` (copie de ses données, suppression du compte), `/parametres/aide`, `/groupes/:id/membres/:userId` (fiche).
Fonctionnement, limites et sauvegardes : [doc/donnees-personnelles.md](doc/donnees-personnelles.md) et [doc/parametres-utilisateur.md](doc/parametres-utilisateur.md) §12.
**Aucune nouvelle variable d'environnement** (les codes et empreintes utilisent `AUTH_SECRET` et `SESSION_SECRET`). Une tâche pg-boss `sweep-account` (toutes les
5 minutes) prépare les exports, expire les liens, exécute les suppressions arrivées à échéance (30 jours) et purge les codes de changement d'adresse expirés.

Vérifier l'anonymisation : `cd api && npx vitest run tests/prismaSlice15Deletion.integration.test.ts` parcourt toutes les colonnes textuelles des schémas `public` et `pgboss`
à la recherche de l'adresse et du nom d'un compte supprimé.

## Rôles et administration d'un groupe (tranche 17)

API : `PATCH /groups/:groupId/members/:userId/role` (administrateur actif), `POST /groups/:groupId/transfer-administration`. Écrans web : section « Rôle dans le groupe » de la fiche (`/groupes/:id/membres/:userId`), confirmation `/groupes/:id/membres/:userId/role?role=…`, zone sensible des paramètres puis `/groupes/:id/parametres/transfert` et `/transfert/confirmer`.
Règles : [doc/gestion-des-groupes.md](doc/gestion-des-groupes.md) (note de tranche 17). **Aucune nouvelle variable d'environnement** ; une migration additive (`ROLE_MODIFIE` dans le journal de modération).

## Refonte UX, socle web : accueil « À faire » (tranche 18)

API : `GET /accueil/a-faire` (lecture, additive, sans migration). Web : page `/a-faire` (point d'entrée après connexion ; `/groupes` est conservée), jetons de design, composants de base, barre haute à menus `<details>`, colonne des groupes (1024 px et plus). **Aucune nouvelle variable d'environnement.**
Outils de mesure (hors `ci.sh`) : `scripts/ux-seed.mjs` crée le jeu « Amis de Montclair » par l'API d'une instance lancée sur une base jetable (`laccord_copy_*` ou `laccord_ux_*`, refuse le reste) ; `scripts/ux-mesure.mjs` mesure mots, actions, hauteurs, cibles et h1 dans Chrome sans interface (profil temporaire). Convention : le contenu des membres est marqué `data-ugc`.

## Refonte UX : groupe à onglets, boîte « Ajouter », invitation (tranche 19)

API : `GET /groups/:groupId/invitations` (lecture, additive, administrateur actif seulement : liens d'invitation actifs, sans migration). Web : nouvelle page `/ajouter` (repli sans JavaScript de la boîte « Que voulez-vous ajouter ? », contexte `?groupe=` ou `?projet=` validé côté serveur), page du groupe à quatre onglets (`?onglet=projets|annonces|agenda|membres` ; les anciens `?onglet=clos` et `?onglet=participants` fonctionnent toujours), page du projet allégée, composant `Dialog` réutilisable. Les formulaires de groupe, de projet, de sujet et d'invitation servent à la fois la page et la boîte. **Aucune nouvelle variable d'environnement, aucune migration.**

Tranche 20 (web seulement, aucune route d'API) : page du sujet à onglets (`?onglet=`), nouvelles pages `/sujets/[id]/ajouter` (repli de la boîte « Que voulez-vous ajouter ? », `?onglet=` et `?type=` en liste blanche), `/sujets/[id]/raisons/[argumentId]` (actions par raison) et `/sujets/[id]/cloturer-debat` (confirmation) ; vote final allégé, secret, servi en `Cache-Control: private, no-store`. **Aucune nouvelle variable d'environnement, aucune migration.**
Jeu de mesure : `scripts/ux-seed.mjs` crée aussi 2 demandes d'adhésion en attente, un projet clos, un groupe sans projet et un groupe « Équipe test » (modérateur, membre, membre suspendu) ; `scripts/ux-mesure.mjs` sait ouvrir une boîte (`--click`, `--scope`), contrôler le piège de focus (`--trap`) et le retour du focus (`--esc`).

## Hors périmètre de cette tranche

OAuth (Google/Apple/Microsoft/Infomaniak), scan de QR code, verrouillage
biométrique, tri avancé/épinglage/SSE temps réel sur l'accueil, UI de
modération détaillée, application mobile Flutter, certification de groupe,
envoi SMTP réel (le driver existe mais n'est pas requis en local).

## Écarts connus / limites de cette itération

- `docker-compose.yml` n'a pas pu être exécuté dans l'environnement de
  développement (Docker absent) ; il suit la configuration standard mais
  n'a été vérifié que syntaxiquement, pas à l'exécution.
- Pas de suite de tests end-to-end navigateur (Playwright) côté générateur ;
  le parcours a été vérifié via des requêtes HTTP directes reproduisant
  exactement les soumissions de formulaire d'un navigateur (en-têtes
  `Accept`/cookies identiques).
- Les rôles Modérateur et les statuts Invité/Suspendu/Parti sont modélisés
  en base et dans les permissions, mais aucun écran ne les manipule encore
  (hors périmètre explicite de cette tranche).
