# Grille d'évaluation — Tranche 14 (Solidité : secret du vote final, sessions, intégrité, CI, tests isolés)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Aucun serveur de dev n'est supposé lancé : démarrer les tiens (API 3201, web 3200) avec `MAIL_DRIVER=console`, une base de test dédiée ou `laccord_dev` selon le besoin (`postgresql://laccord@127.0.0.1:5433/…`, Postgres de dev déjà démarré, **ne jamais réinitialiser `laccord_dev`**), secrets de dev bidons >= 32 caractères et DIFFÉRENTS entre eux (voir `api/src/env.ts`). Utilisateurs `@example.test`. **Interdictions : jamais `taskkill` ni arrêt de processus qui ne sont pas les tiens (par PID) ; jamais lire/copier/afficher `api/.env` ; aucune requête vers la production ; aucun envoi réel d'e-mail.** Si une limite d'API ou une erreur réseau interrompt l'évaluation, écrire d'abord les résultats partiels dans `gan-harness/feedback/feedback-001.md`.

## 1. Parcours et comportements (35 pts)
- [ ] (8) **Vote final secret** : sur Postgres réel, avant clôture ET après scellement, AUCUNE jointure (xmin, xmin±1, ctid, ordre physique, timestamps, FK, séquences, contenu des enveloppes, pg_stat) ne relie un votant à sa valeur ; enveloppes chiffrées sans identifiant lisible, copie d'enveloppe entre votants refusée ; scellement idempotent, ordre aléatoire, crash simulé en plein scellement → rien d'écrit puis reprise ; résultats publiés seulement après scellement
- [ ] (5) **Règles du vote final inchangées** : modification jusqu'à la clôture, commentaire facultatif (nominatif/anonyme selon le mode du sujet), masquage de commentaire, quorum, majorité, résultats, notifications, action attendue sur l'accueil, projet clos, permissions négatives
- [ ] (5) **Migration des votes existants** : votes en cours convertis en enveloppes (modification et scellement ensuite OK), votes terminés scellés (agrégats conservés, lien supprimé) — tester sur une copie de l'état actuel de la base de dev ; sauvegarde préalable documentée
- [ ] (6) **Sessions** : déconnexion qui révoque réellement (le cookie volé est refusé immédiatement), `logout-all`, `GET /auth/me`, liste des appareils + déconnexion d'un appareil depuis le web, expiration glissante, aucune session en clair en base/logs/réponses, période de grâce ou refus clair des anciens cookies, **le mobile (`mobile/`) fonctionne avec le nouveau cookie** (tests + connexion/déconnexion réelles)
- [ ] (4) **Force brute** : 1000 essais de code à 6 chiffres ne trouvent pas le code (limites par adresse et par IP, invalidation après N échecs), `request-code` limité par IP, messages identiques compte existant/inexistant, pas d'énumération
- [ ] (4) **Moteur de livraison unique** : annonces, événements, sondages, accès extérieurs migrés vers le module commun avec les MÊMES comportements (idempotence, reprise après crash, compteurs par étape) ; code dupliqué supprimé
- [ ] (3) Pagination bornée de la liste des notifications, `markAllRead` en une requête, validation du payload SSE web, contrat OpenAPI corrigé (nullabilité, limites réelles)

## 2. Règles et cas limites (25 pts)
- [ ] (6) **Clés étrangères** : inventaire complet des colonnes `*UserId` consigné, script de contrôle d'orphelins, FK ajoutées avec politique `ON DELETE` documentée par colonne, migrations rejouables depuis base vierge ET sur copie des données actuelles, `NOT VALID` puis `VALIDATE` quand sûr, index sur chaque FK
- [ ] (5) **Index et plans** : `EXPLAIN` des requêtes les plus fréquentes (accueil, listes, agenda, notifications) consignés, index manquants ajoutés (`Notification.sujetId`, `GroupNotificationPreference.groupId`…), nombre de requêtes de l'accueil toujours constant (mesurer 1 vs 20 groupes)
- [ ] (6) **Tests isolés** : base `laccord_test` créée/migrée par `globalSetup`, refus de lancer les tests d'intégration sur une base non `_test`, les suites passent **plusieurs fois de suite ET avec une API de dev active sur `laccord_dev`** (le vérifier réellement 3 fois) ; plus d'échec intermittent
- [ ] (4) **Dépendances** : `npm audit --audit-level=high` propre (api, web) ou exceptions consignées et justifiées, `flutter pub outdated` consigné, aucune montée majeure risquée, tests verts avant/après
- [ ] (4) Secrets : toute nouvelle variable d'environnement obligatoire en production avec contrôle de longueur, présente dans `docker-compose.prod.yml` (`${VAR:?}`) et `.env.prod.example`, listée dans le rapport ; aucun secret commité (`git grep`), `api/.env` non lu

## 3. Intégrité des données (15 pts)
- [ ] (5) Migrations (toutes) rejouables depuis base vierge (rejeu réel, base jetable supprimée ensuite), `prisma migrate diff` vide, aucune perte de données sur la copie de l'état actuel
- [ ] (5) Sessions et votes : unicité et concurrence réelles (50 votes simultanés, modifications concurrentes, révocation pendant une requête), pas d'orphelin, triggers/CHECK adaptés
- [ ] (5) Reprise après crash des envois (moteur commun) et du scellement du vote final ; tâches idempotentes

## 4. Qualité technique et CI (10 pts)
- [ ] (4) `scripts/ci.sh` (ou `npm run ci`) exécuté de bout en bout et vert sous Windows (Git Bash) ; s'arrête au premier échec avec un message clair ; échec si `openapi.json` diffère ; hook `pre-push` versionné et documenté ; `.github/workflows/ci.yml` valide
- [ ] (3) Suites API/web/composants/mobile entièrement vertes (au moins 1639 + 291 + 259 + 854 existants plus les nouveaux), typecheck/svelte-check/flutter analyze propres
- [ ] (3) README/documentation à jour (tests isolés, CI, sessions, vote final), `openapi.json` régénéré et cohérent

## 5. Accessibilité (15 pts)
- [ ] (5) Écran web « Mes appareils connectés » : tableau accessible (en-têtes), bouton « Déconnecter » étiqueté avec confirmation, état annoncé `role="status"`, focus conservé, erreurs `role="alert"`
- [ ] (5) Vote final : aucune régression d'accessibilité (clavier, annonces, résultats en texte) après la refonte ; messages d'état du scellement (en attente) lisibles
- [ ] (5) Cibles ≥ 44 px, contrastes ≥ 4,5:1 calculés sur les nouveaux éléments, aucun débordement à 375 px, lisible à 200 %, mobile à 200 %

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2 (toute corrélation votant↔valeur, session révocable contournée ou perte de données lors d'une migration est BLOQUANTE).
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
