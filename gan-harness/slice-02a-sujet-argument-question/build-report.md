# GAN Harness Build Report — Slice 2a (Projet, Sujet, Argument, Question)

**Brief :** Projet, cycle de vie du Sujet jusqu'à "Débat" (proposition → validation → vote d'intérêt → débat), Argument (raison d'être Pour/Contre), Question (sous-débat avec réponses, soutien, clôture).

**Résultat :** PASS
**Itérations du cycle GAN :** 3 (jusqu'au PASS fonctionnel initial) + 1 passe de correction consolidée post-revues + 1 vérification finale de non-régression.

## Score par itération

| Itération | Objet | Score | Verdict |
| --- | --- | --- | --- |
| 1 | Scaffold initial + parcours complet | 94 / 100 | FAIL (balance Pour/Contre asymétrique, marqueur "précisé par" absent) |
| 2 | Correction des 2 bugs | 93 / 100 | FAIL (chaque correctif avait un cas limite cassé : camp vide masquant tout, lien mort) |
| 3 | Correction des 2 cas limites | 100 / 100 | PASS |
| 4 (post-revues) | Correction de 12 constats issus de 5 revues indépendantes | 100 / 100 | PASS confirmé (vérification finale, contournement délibéré de l'UI pour tester les permissions serveur) |

## Revues effectuées avant clôture (Gate 2)

5 revues indépendantes en parallèle : `code-reviewer`, `security-reviewer`, `typescript-reviewer`, `database-reviewer`, `a11y-architect`. 12 constats retenus (plusieurs recoupés indépendamment par 2-3 revues), tous corrigés et re-vérifiés :

1. Garde "membre Actif" manquante sur 4 actions auteur-only (R-01) — trouvé par code-reviewer **et** security-reviewer
2. Horloge non injectée de façon cohérente dans `QuestionService` — trouvé par code-reviewer **et** typescript-reviewer
3. Race TOCTOU dans `withdrawArgument` (perte silencieuse de données)
4. Cast générique `as <code>` désactivant la vérification du contrat OpenAPI
5. **Bloquant a11y** : clôture manuelle d'une question exigeait un UUID jamais affiché
6. Noms d'auteurs toujours "Vous"/"Un autre membre" (contredisait le spec)
7. Auto-soutien/auto-réaction non interdits
8. Liens d'ancre : focus non géré, libellés ambigus hors contexte
9. Clé étrangère manquante sur `linkedFromArgumentId` (source de 2 bugs pendant le cycle)
10. Réponses à un argument jamais affichées dans l'UI
11. Boutons réaction/soutien/intérêt sans `aria-pressed`
12. Nommage `questionResponseSchema2a` fuitant le numéro de tranche dans le contrat public

## Commits (23, sur `master`, après `348ba94`)

Voir `git log --oneline 348ba94..HEAD` pour la liste complète. Points notables :
- `c520354`→`14fe7f9` : scaffold initial (domaine, migration, repositories, routes, pages web)
- `a539673`, `19c83ed`, `4e02f67`, `6800bbf` : corrections du cycle GAN (balance, "précisé par")
- `194bb91`, `18766e1`, `62a556d`, `03484b3`, `841bd23`, `7b14f9d` : corrections post-revues

## Fichiers créés/modifiés (principaux)

- Modèle de données : `Project`, `Sujet`, `SujetAvis`, `VoteInteret`, `Argument`, `ArgumentReaction`, `ArgumentReply`, `Question`, `QuestionInterest`, `QuestionResponse`, `QuestionResponseSupport`, `SujetSuivi`
- `api/src/domain/{projectService,sujetService,sujetLifecycle,argumentService,questionService,questionLifecycle}.ts`
- `api/src/routes/{projects,sujets,arguments,questions}.ts`
- `web/src/routes/groupes/[id]/projets/`, `web/src/routes/projets/[projectId]/`, `web/src/routes/sujets/[sujetId]/`
- 179 tests automatisés (164 tranche 2a initiale + 15 de la passe post-revues)

## Écarts assumés / hors périmètre (explicitement différés, voir gan-harness/spec.md)

Problème à résoudre, Choix à faire, points d'accord, relecture/compte rendu/vote final/réalisation, pièces jointes, anonymat, modération avancée, temps réel (SSE), détection de doublons à la saisie, rappels automatiques, sous-groupes, badge "réponse de la mairie".

## Backlog différé (non bloquant, issu des revues)

- Clés étrangères manquantes sur ~13 colonnes `*UserId` (dette d'intégrité référentielle, pas de suppression de User implémentée donc pas encore observable)
- N+1 de performance (`countSupportByResponse`, `lastActivityAt`, `isLocked`/`withCounts`) — impact jugé faible à l'échelle d'un village
- Validation runtime Zod des réponses API côté web (défense en profondeur, pas un bug)
- Message d'erreur générique trompeur pour un membre suspendu accédant à un sujet (préexistant, pas introduit par cette tranche)

## Comment tester localement

Identique à la tranche 1 : `npm run dev` dans `api/` et `web/` (testé et vérifié à de nombreuses reprises). `docker-compose up` toujours non exécuté en conditions réelles (Docker absent des environnements d'agent) — à vérifier par l'utilisateur avant déploiement, comme noté dans le rapport de la tranche 1.
