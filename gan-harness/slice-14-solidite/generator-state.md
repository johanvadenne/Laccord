# Generator State — Tranche 14 (solidité), itération 2b

Itération 2 : 88/100 (PASS conditionnel, aucun bloquant). L'itération 2b traite les 2 majeurs et les 5 mineurs de `gan-harness/feedback/feedback-002.md` (section « Itération 2b » ci-dessous) ; le reste de ce document décrit l'itération 2.

## Itération 2b — corrigé

| Point | Correction | Preuve |
|---|---|---|
| **Majeur 1** commentaire NUL / substitut isolé | (a) **garde globale** : tout corps JSON (POST/PUT/PATCH) contenant U+0000 ou un substitut isolé, même imbriqué (clés comprises), reçoit une 400 `INVALID_INPUT` typée avant la route ; commentaire et motif du vote final refusent en plus les caractères de contrôle (`hasUnsafeTextChars`) ; (b) **scellement tolérant** : un commentaire déjà stocké est nettoyé (NUL et contrôles retirés, substitut isolé → U+FFFD), journal « N commentaire(s) nettoyé(s) » sans identifiant ; (c) sondages : le scellement ne copie que des identifiants d'options et des valeurs (aucun texte libre), libellés validés à la création : pas de défaut équivalent | `voteCommentSafety.test.ts`, test d'intégration (3 commentaires empoisonnés, scellement correct, jamais 500) |
| **Majeur 2** connexions de la suite | `vitest.config.ts` : `poolOptions.forks.maxForks = 4` (défaut = 16 coeurs) et 4 connexions par client Prisma de test (8 avant) ; mesuré avec `pg_stat_activity` : **pic de 79 → 21 connexions** sur `laccord_test`, suite 2x plus rapide (33 s) ; 3 exécutions consécutives vertes avec **45 connexions déjà tenues** (API de dev utilisée simulée, total ≈ 67 sur 100) ; documenté dans le README | mesures dans le commit |
| Mineur 1 | la ré-émission à partir d'un ancien jeton **déplace** le jeton courant dans un troisième emplacement valable (`olderTokenHash`, migration `20261026120000`) : l'autre onglet n'est pas déconnecté | test deux onglets (Postgres) |
| Mineur 2 | la migration d'empreinte relit la nouvelle empreinte quand une requête simultanée vient de migrer l'ancienne : plus de 401 transitoire | test déterministe de la course perdue + 120 requêtes parallèles |
| Mineur 3 | boutons, liens-boutons et en-têtes ne se coupent plus en milieu de mot (`overflow-wrap: normal; word-break: keep-all`, `nowrap` sur les en-têtes et le bouton « Déconnecter » ; `anywhere` reste pour les textes saisis) ; le texte masqué visuellement du tableau était positionné hors du conteneur défilant et élargissait la page : `position: relative` sur le conteneur | **Chrome headless** (profil temporaire, `Browser.close`) à 375 px, 320 px et 200 % (viewport 320 px à l'échelle 2) : aucun débordement, aucun mot coupé (seul un retour à la ligne au tiret de « reconnectez-vous. »), cibles ≥ 44 px |
| Mineur 4 | choix du vote final : libellé englobant ≥ 44 px (case de 24 px) ; avertissement « moins de 10 membres » : texte à **13,5:1** ; jeton `--color-warning-border` assombri (#8f5409, **5,55:1** sur son fond, 5,75:1 sur le papier, 6,10:1 sur blanc) | mesuré dans Chrome + `contrastTokens.test.ts` (garde statique) |
| Mineur 5 | enveloppes de l'ancien format : documenté (`doc/vote-final-secret.md`) — elles gardent leur longueur distincte jusqu'à modification ou scellement ; aucune en production | doc |

**Vérification finale (2b)** : API 139 fichiers / 1799 tests, **3 exécutions consécutives vertes avec une VRAIE API de dev utilisée active** (copie jetable de laccord_dev + 240 requêtes /accueil parallèles : 28 connexions tenues, pic total 49 sur max_connections=100) ; `scripts/ci.sh` complet vert (exit 0) ; web 311, composants verts (code 0), `svelte-check` 0 erreur, mobile vert + `flutter analyze` propre. laccord_dev n'a pas été modifiée dans cette passe (copies jetables supprimées).

**Non vérifié dans cette passe** : la confirmation clavier de « Mes appareils » (couverte par les tests de composants : lien → confirmation → bouton), la page 503 du vote final dans Chrome (tests de composants seulement), les liens du fil d'Ariane (13 à 39 px de large, hauteur 44 : inchangés). **Aucune nouvelle variable d'environnement.**

---

# Itération 2 (rappel)

Itération 1 : 77/100 (2 bloquants). Cette itération traite les 2 bloquants, les 9 majeurs et les mineurs de `gan-harness/feedback/feedback-001.md` et des trois revues. Un commit atomique par point (`fix(slice14): ...`).

## Corrigé dans cette itération

| Point | Correction | Preuve |
|---|---|---|
| **B1** longueur des enveloppes | clair encodé en **octets UTF-8** et complété à une taille FIXE (vote final 8192 octets, sondages 1024) ; commentaire refusé (400) AVANT chiffrement s'il ne tient pas ; enveloppes de l'ancien format toujours lisibles | `voteSecret.test.ts` (ASCII/accents/emoji/CJK/vide/max/caractères à échapper → même longueur ; « lenleak »), `prismaVoteFinalSecret.integration` (colonne `length(envelope)`/`octet_length`), sondages idem |
| **B2** force brute en parallèle | essai **réservé atomiquement avant comparaison** (verrou consultatif par adresse + `UPDATE ... WHERE attempts < N RETURNING`) ; budget par adresse dans la même transaction | `prismaAuthParallel.integration` : 30 essais parallèles dont le bon code, 1500 essais (50 adresses x 30), budget horaire ; séquentiel inchangé |
| **M1** conversion fail-closed | try/catch par sujet, `sealIfDecided` et `castVote` refusent tant qu'il reste des lignes `votes_finaux` (503 `CONVERSION_PENDING`), `skipDuplicates` (jamais d'écrasement d'un vote récent), modérateur inexistant non copié, orphelins comptés et journalisés, `createMany` par lots, tâche pg-boss de reprise | tests « conversion en échec → aucun sceau à vide, aucun vote perdu, reprise » |
| **M2** SSE | flux rattaché à la session : fermé par logout / logout-all / révocation d'un appareil ; session revérifiée à chaque battement (expiration, révocation hors processus) ; relais web inchangé (se ferme avec l'amont) | `sseSessionClose.test.ts` |
| **M3** anciens cookies | conversion **idempotente par (personne, appareil)** sous verrou, plafond de 10 créations de session/minute, session de conversion de 7 jours non glissante, grâce = 7 jours depuis le **déploiement** (`app_settings`, migration) et au plus le 15/11/2026, plus d'UPDATE `users` à chaque requête, BFF : conversion unique en amont (`hooks.server.ts`) et cookie renouvelé réutilisé (WeakMap par requête) | tests Postgres (8 puis 38 requêtes parallèles = 1 session, autre appareil non évincé), `legacySession.test.ts` |
| **M4** garde-fous | `api/_db.mjs` supprimé ; tests et scripts exigent un hôte local (`--allow-remote` / `LACCORD_TEST_ALLOW_REMOTE=1` explicites) ; `replay-migrations` n'accepte que `laccord_replay_*` ; hôte affiché ; message clair sans `DATABASE_URL` | `scriptGuards.test.ts`, `testDb.test.ts` |
| **M5** réponse de rotation perdue | ancien jeton valable 24 h, ré-émission d'un nouveau jeton après 10 min | `sessions.test.ts`, test Postgres |
| **M6** enveloppe illisible | 503 `SEALING_PENDING` + `Retry-After` (OpenAPI), journal sans identifiant, web : message + « Réessayer » ; **tâche pg-boss toutes les 5 min** : reprise de la conversion puis scellement des votes échus sans consultation | `voteFinalService.test.ts`, `voteFinalRoutes503.test.ts` |
| **M7** R-950 | `ownPositionPercentage` supprimé (contrat, API, web, domaine, tests) ; message honnête à l'écran | voir « Décision produit » |
| **M8** droits et fins de ligne | `100755` sur `ci.sh`, hook et scripts exécutés ; `.gitattributes` LF pour hooks et `.mjs` ; contrôle dans `scripts/ci.sh` | `scriptGuards.test.ts` |
| **M9** VACUUM / EXPLAIN | VACUUM retiré des chemins de requête (vote final ET sondages) ; `doc/explain-requetes.md` régénéré (accueil sur `vote_final_participations`, notifications paginées) ; index `notifications(userId, createdAt DESC, id DESC)` (nouvelle migration) | doc |
| Mineurs | (1) déconnexion web efface le cookie même API injoignable ; (2) un seul `Set-Cookie` de session par réponse (API) et dernier retenu (mobile) ; (3) `sweepEach` sans `undefined`, indentation `eventNotifier` ; (4) « plus anciennes » dérivé de `X-Total-Count`, offset plafonné à 10 000 ; (5) périmètre de « Tout lire » testé (groupe sans adhésion = non lu, documenté) ; (6) purge quotidienne par lots + index `revokedAt` ; (7) `permissions: contents: read` ; (8) docs ; (9) exceptions d'audit par (id, paquet) avec date de revue ; (10) empreinte de session avec préfixe de domaine (anciennes empreintes migrées à l'usage) | tests dédiés |

## Décision produit (écart assumé avec la consigne M7)

`ownPositionPercentage` (R-950, « votre position représente N % ») est supprimé : il suppose de relier une personne à sa valeur après la clôture, ce que le secret interdit. **`ownVote` est CONSERVÉ** : il n'est pas du code mort, c'est le rappel de son propre vote **tant que le vote est ouvert** (pré-sélection des boutons, libellé « Modifier mon vote », mobile compris) ; il est `null` après le scellement. Après la clôture l'écran affiche : « Votre vote est secret : il n'est pas rappelé après la clôture ».

## Plan de migration (ordre du déploiement)

1. `scripts/deploy.sh` sauvegarde la base (déjà automatique) — **vérifier la sauvegarde**.
2. `prisma migrate deploy` applique, dans l'ordre : `20261024100000/100/200` (FK NOT VALID, validation conditionnelle, index), `20261025100000` (vote final secret), `20261025110000` (sessions), `20261026100000` (origine des sessions, `app_settings` — **la période de grâce des anciens cookies démarre ici**, index de purge), `20261026110000` (index de pagination des notifications). Toutes additives, rejouées depuis une base vierge (`prisma migrate diff` vide) et appliquées à `laccord_dev` / à une copie.
3. Au démarrage de l'API : `convertLegacyVotes` (par sujet, en échec isolé), puis tâches pg-boss : dépouillement/conversion toutes les 5 min, purge des sessions chaque jour.
4. Les utilisateurs connectés avec un ancien cookie sont convertis à leur prochaine requête, pendant 7 jours après le déploiement.
5. Plus tard : `DROP TABLE votes_finaux` quand elle est vide partout ; `node scripts/check-orphans.mjs --validate` pour finir la validation des FK laissées NOT VALID.

**Retour arrière** : migrations additives, mais l'ancienne version applicative ne fonctionne plus (table `votes_finaux` gelée, cookies `s1.`) : revenir en arrière = restaurer la sauvegarde d'avant déploiement.

## Irréversible

- Le lien utilisateur → valeur des votes finaux terminés est supprimé (et celui des votes en cours dès leur clôture). Les sauvegardes antérieures (`KEEP_DAYS=7`) contiennent l'ancien lien en clair jusqu'à leur rotation ; un `VACUUM` ne réécrit pas les pages : les anciens tuples subsistent dans les pages, le WAL et les sauvegardes jusqu'à recyclage.
- Les identifiants des commentaires de votes terminés changent.
- Les anciens cookies cessent de fonctionner 7 jours après le déploiement (ou le 15/11/2026), ou après « Déconnecter partout ».
- `ownPositionPercentage` disparaît du contrat (champ supprimé).

## Nouvelles variables d'environnement

**Aucune.** Le vote final réutilise `POLL_BALLOT_KEY` / `POLL_BALLOT_KEY_PREVIOUS` (sous-clé dédiée), les sessions `SESSION_SECRET`. Facultatives, hors production : `LACCORD_TEST_DATABASE_URL`, `LACCORD_TEST_ALLOW_REMOTE=1` (tests sur un Postgres de CI distant). **Conserver `POLL_BALLOT_KEY_PREVIOUS`** tant que des enveloppes écrites avec une ancienne clé existent (sinon 503 `SEALING_PENDING`, sans perte).

## Documenté sans être corrigé

- Les migrations FK/index déjà appliquées s'exécutent en une transaction sans `lock_timeout` : **à déployer en fenêtre calme** (tables modestes). Pour les migrations futures : une table par fichier et `SET LOCAL lock_timeout`, index volumineux en `CONCURRENTLY`.
- Avec **deux** API de dev actives (≈ 28 connexions chacune) sur `max_connections=100`, la suite d'intégration peut échouer (« trop de clients ») : fragilité d'environnement ; une API de dev active passe (vérifié).
- Verrouillage d'une victime : le budget d'échecs par adresse (10/h) peut empêcher une personne légitime de se connecter une heure si quelqu'un fait échouer ses codes (déni de service assumé, préféré à la force brute).
- Pas de détection de rejeu d'un ancien jeton de session après rotation (un jeton volé et rejoué avant la rotation reste valable jusqu'à elle).
- 3 FK restent `NOT VALID` sur `laccord_dev` (5 lignes orphelines de jeux d'essai) ; production non interrogée.
- Actions GitHub référencées par tag majeur (SHA non obtenus sans accès réseau externe) : à épingler avant le premier passage sur GitHub.
- Clôture du vote final : la tâche planifiée la rend indépendante des consultations (≤ 5 min après l'échéance si l'API tourne) ; qui détient la base ET `POLL_BALLOT_KEY` ouvre les enveloppes d'un vote en cours.
- Compteurs par IP en mémoire d'un seul processus ; le mobile ne lit que la première page de notifications (les 100 plus récentes) et n'a pas d'écran de vote final.
- Dépendances : alertes high/critical consignées (vitest/vite/tinypool : outils de test/dev ; zod 3 : corps bornés à 256 Ko), à revoir avant le 2027-01-31 ; montées majeures non faites.
- Accessibilité de l'écran « Mes appareils » : tests de composants seulement (pas de navigateur : 375 px, 200 %, contrastes non mesurés).

## État de vérification

- API : 138 fichiers, 1788 tests ; la suite passe aussi **avec une API de dev active** sur `laccord_dev` (vérifié dans cette itération). Résultat final des 3 exécutions consécutives et de `scripts/ci.sh` : voir le rapport.
- Web : 309 tests ; composants : voir CI ; `svelte-check` 0 erreur ; mobile : `flutter analyze` propre.

## Dev Server
- Aucun serveur laissé actif (API de dev lancée puis arrêtée par PID). Commande : `cd api && PORT=3201 MAIL_DRIVER=console npx tsx src/index.ts`.
