# Integrité référentielle (tranche 14)

## Inventaire

Avant la tranche 14, 52 colonnes `*UserId` / `userId` (sur 72) n'avaient **aucune clé étrangère** vers `users(id)`. Le contrôle est
reproductible : `node scripts/check-orphans.mjs` (liste chaque colonne, son état FK et le nombre d'orphelins).

Résultat sur la base de développement avant migration : **5 orphelins**, tous issus d'anciens jeux d'essai d'intégration qui
s'exécutaient sur `laccord_dev` (utilisateurs fictifs jamais créés) :

| Colonne | Orphelins |
|---|---|
| `announcements.createdByUserId` (FK déjà posée NOT VALID en tranche 9) | 2 |
| `announcements.retireeParUserId` (idem) | 1 |
| `moderation_journal_entries.authorUserId` | 2 |

Ces lignes **ne sont pas supprimées** : les clés correspondantes restent `NOT VALID` (elles protègent déjà toute nouvelle écriture).
La production (serveur de test) n'a pas pu être interrogée depuis cet environnement : la migration de validation est donc
conçue pour ne valider que ce qui est propre (voir ci-dessous) et `node scripts/check-orphans.mjs --validate` termine le travail
après correction manuelle.

## Migrations (additives, rejouables)

1. `20261024100000_slice14_cles_etrangeres` : 50 clés étrangères `NOT VALID` + les index de tête correspondants.
2. `20261024100100_slice14_cles_etrangeres_validation` : bloc `DO` qui, pour chaque FK vers `users` non validée, **valide si aucun
   orphelin n'existe**, sinon émet un `WARNING` et laisse `NOT VALID`.
3. `20261024100200_slice14_index_cles_etrangeres_restantes` : 5 index sur des FK existantes qui n'en avaient pas
   (`choix_avis_rapide.optionId`, `choix_vote_options.optionId`, `invitations.createdByUserId`, `invitations.groupId`,
   `notifications.announcementId`), en plus de `notifications.sujetId` et `group_notification_preferences.groupId`.

Rejouées depuis une base vierge (`scripts/replay-migrations.mjs`, `prisma migrate diff` vide) et sur une copie de l'état actuel
de `laccord_dev` (`scripts/copy-dev-db.mjs`) : 67 FK validées, 3 laissées `NOT VALID` (les orphelins ci-dessus), aucune ligne
modifiée.

**Retour arrière** : `ALTER TABLE ... DROP CONSTRAINT "<table>_<colonne>_fkey"` et `DROP INDEX` ; aucune donnée n'est touchée.

## Politique `ON DELETE` par colonne

- **CASCADE** (données dérivées d'une personne) : `argument_reactions.userId`, `choix_ai_reactions.userId`, `choix_avis_rapide.userId`,
  `choix_votes.userId`, `probleme_avis.userId`, `question_interests.userId`, `question_response_supports.userId`,
  `responsables.userId`, `solution_supports.userId`, `sujet_avis.userId`, `sujet_pseudonymes.userId`, `sujet_suivis.userId`,
  `tache_aides.userId`, `tache_benevoles_inscriptions.userId`, `tache_responsables.userId`, `votes_interet.userId`
  (et, déjà existantes : adhésions, notifications, préférences, épingles, réponses d'événements, participations de sondage).
- **RESTRICT** (historique, contenus signés, modération) : tous les `authorUserId` (arguments, réponses, choix, avantages, problèmes,
  solutions, questions, notes et signalements de compte rendu, nouvelles de tâche, sujets), `createdByUserId` (projets, tâches),
  `proposedByUserId`, `retireByUserId`, `sanctions.userId` et `sanctions.appliedByUserId`, `signalements.reporterUserId`,
  `moderation_journal_entries.authorUserId`.
- **SET NULL** (actions de modération ou de clôture, colonnes nullables) : `*.masqueByUserId`, `*.closedByUserId`,
  `comptes_rendus.approuveByUserId`, `compte_rendu_signalements.repondByUserId`, `points_accord.validatedByUserId`,
  `sanctions.contestationExamineByUserId`, `signalements.traiteByUserId` et `identiteReveleeByUserId`.

Aucun `CHECK` existant ne dépend d'une de ces colonnes : un `SET NULL` ne peut donc pas être refusé par un autre invariant
(`projects_closed_consistency` porte sur `closedAt`, pas sur `closedByUserId`).

## Suppression de compte (tranche 15) : anonymisation en place

**Mise en œuvre (tranche 15)** : la suppression de compte n'utilise PAS de tombstone ni de `DELETE` sur `users` : la ligne est **anonymisée en place**
(adresse aléatoire non réversible, nom « Ancien membre », `deletedAt`), de sorte que toutes les clés étrangères `RESTRICT` restent valables et
qu'aucune ligne n'est orpheline. Inventaire et tests : `doc/donnees-personnelles.md`.

*Analyse d'origine (tranche 14) — conservée pour mémoire :* sans cela, une suppression serait **refusée par la base** (`RESTRICT`) tant que la personne
est auteur d'un contenu, d'un projet ou d'un élément de modération : c'est voulu (pas de perte silencieuse d'historique). Elle
devra donc d'abord **anonymiser** : réaffecter ces lignes à un utilisateur « compte supprimé » (tombstone), puis supprimer
l'utilisateur ; les données dérivées partent en cascade et les actions de modération nullables passent à `NULL`. Les adhésions,
notifications et épingles partent déjà en cascade. Le test `prismaForeignKeys.integration.test.ts` fixe ce comportement.

## Index et plans

`doc/explain-requetes.md` (généré par `api/tools/explainHotQueries.ts` sur une base jetable de ~25 000 notifications, 3 000
événements, 2 000 annonces, 1 500 sondages) consigne l'`EXPLAIN (ANALYZE, BUFFERS)` des 15 lectures les plus fréquentes :
accueil (14 instructions, constant que l'utilisateur ait 1 ou 20 groupes, voir `homeInvalidation`/tests d'accueil), notifications,
agenda, sondages, annonces, projets, sujets. Toutes les lectures filtrées par personne ou par groupe utilisent un index ; les seuls
`Seq Scan` restants portent sur des tables minuscules (groupes, projets) ou vides dans le jeu d'essai.
