# Évaluation — Itération 001 — Tranche 5 (Modération et anonymat)

## Mode d'évaluation réellement atteint

**Atteint : `code-only` renforcé par des tests HTTP réels contre le serveur et la base en marche (pas de capture d'écran, pas de navigateur réel rendu).**

Le mode demandé était « navigateur réel » (Playwright). Aucun outil Playwright/MCP de navigateur n'était disponible dans cette session (la liste d'outils fournie ne contenait que Read/Write/Bash/Grep/Glob/SubagentHandback — aucun outil `playwright`/`screenshot`). Je n'ai donc **pas pu cliquer littéralement dans un navigateur rendu** ni prendre de captures d'écran.

Pour rester aussi proche que possible d'un test « application en marche » plutôt que d'une simple relecture de code, j'ai :
- Démarré/relancé l'API (`:3001`) et le web (`:3000`) réels, basculé `MAIL_DRIVER=console`, puis restauré `smtp` et relancé l'API à la fin (comme demandé).
- Écrit et exécuté des scripts Node (`fetch`) qui rejouent **exactement** le parcours de la section « Chemin de test pour l'évaluateur » de `spec.md`, avec de vrais comptes (code à 6 chiffres lu dans les logs), de vraies sessions (cookies), contre l'API réelle et la vraie base Postgres de dev — création de groupe, invitations, validation d'adhésion, mode Mixte, Argument anonyme, 3+1 signalements, révélation d'identité, Restriction, contestation, Suspension, vérifications de permissions négatives, et un test de concurrence réelle (`Promise.all` de deux requêtes HTTP) sur le masquage automatique.
- Relu le code source Svelte des pages `moderation` et `parametres` pour l'audit d'accessibilité (clavier, labels, `aria-pressed`, texte vs icône), faute de pouvoir tabuler réellement dans un navigateur.

Cela constitue une évaluation **plus rigoureuse qu'une relecture de code pure** (j'ai trouvé un bug de sécurité réel que la seule lecture du code n'aurait pas forcément mis en évidence avec la même certitude), mais reste **en deçà** d'un vrai test Playwright pour tout ce qui concerne le rendu visuel, les interactions clavier réelles, et le CSS responsive. Je le signale clairement plutôt que de prétendre à une couverture que je n'ai pas eue.

## Scores (grille projet — `gan-harness/eval-rubric.md`, seuil 85/100)

| Section | Points obtenus | Sur |
| --- | --- | --- |
| 1. Parcours fonctionnel de bout en bout | 30 | 35 |
| 2. Règles et cas limites | 18 | 25 |
| 3. Intégrité des données | 15 | 15 |
| 4. Qualité technique | 6 | 10 |
| 5. Accessibilité | 15 | 15 |
| **TOTAL** | **84** | **100** |

**Score < 85 ET au moins une case non cochée dans les sections 1 et 2 (items 1.8 et 2.4) → échec sur les deux critères d'arrêt de la boucle.**

### Table de correspondance avec le gabarit générique du harnais (pour cohérence de format)

| Critère | Score | Poids | Pondéré |
|-----------|-------|--------|----------|
| Design (section 5 + cohérence UI) | 7/10 | 0.3 | 2.1 |
| Originalité | 6/10 | 0.2 | 1.2 |
| Craft (sections 3+4) | 7/10 | 0.3 | 2.1 |
| Fonctionnalité (sections 1+2) | 6/10 | 0.2 | 1.2 |
| **TOTAL** | | | **6.6/10** |

Le verdict officiel suit la grille projet (84/100, cases non cochées), pas cette table générique.

## Verdict : **FAIL**

## Détail case par case (sections 1 et 2, qui doivent être intégralement cochées pour passer)

### Section 1 — Parcours fonctionnel (30/35)

- [x] (4) Mode d'anonymat du groupe modifiable par l'admin, Mixte sélectionné — **vérifié en direct** : `POST /groups/{id}/anonymat-mode {mode: MIXTE}` → `anonymatMode: "MIXTE"` confirmé par relecture.
- [~] (3/4) Pseudonyme « Membre N » stable, cohérent pour tiers et admin — **vérifié pour Argument** : même `pseudonymeNumero` vu par un tiers et par l'administrateur, `authorUserId`/`displayAuthorUserId` tous deux `null` pour les non-auteurs. **Mais** : la cohérence « plusieurs contributions du même auteur » n'est vérifiable que sur Argument, car **Question n'expose aucun champ d'anonymat du tout** (`createQuestionBodySchema` n'a pas de `estAnonyme`, `questionDtoSchema` n'a ni `pseudonymeNumero` ni `displayAuthorUserId` ni `isMasked`). Une 2e contribution anonyme du même auteur sur le même sujet, mais via Question, ne peut pas être vérifiée comme partageant le même pseudonyme car le pseudonyme n'est jamais retourné pour ce type.
- [x] (4) 3 signalements distincts → masquage automatique, 4e refusé — **vérifié en direct**, y compris avec un vrai test de concurrence (voir section 3).
- [x] (4) Centre de modération : traitement + révélation d'identité journalisée — **vérifié en direct**, y compris que la révélation est **réservée à un administrateur** (403 pour le modérateur et pour un membre).
- [x] (4) Restriction 7 jours par un modérateur — **vérifié en direct**.
- [x] (4) Membre restreint : 403 sur Argument/Question, vote/avis toujours à 200/409 (jamais 403) — **vérifié en direct**.
- [x] (4) Contestation par le sanctionné, examinée par un **autre** administrateur, journalisée — **vérifié en direct** : double contestation refusée (409), examen par le même modérateur refusé (403, réservé admin), examen par un second admin accepté et différent de l'auteur de la sanction.
- [ ] (0/4) **Suspension → membre bloqué sur tout le groupe — ÉCHEC CONFIRMÉ.** Voir détail Bug Critique #1 ci-dessous. Un membre suspendu peut toujours lire `GET /sujets/{id}` (200 au lieu de 403) et créer un Problème (`POST /sujets/{id}/problemes` → 201 au lieu de 403). `GET /groups` affiche même `status: "ACTIF"` pour ce membre suspendu.
- [x] (3) Permissions négatives (membre sans accès au centre de modération ; modérateur sans Suspension/Exclusion) — **vérifié en direct**, les deux sens.

### Section 2 — Règles et cas limites (18/25)

- [~] (3/5) Nominatif/Anonyme forcent `estAnonyme`, seul Mixte respecte le choix — logique pure testée unitairement (25 tests `moderationLifecycle.test.ts`, non ré-exécutée ligne à ligne par moi mais passés au run complet de la suite). **Mais** cette logique n'est câblée et visible qu'au niveau d'Argument ; pour Question/Problème/Choix, le contrat HTTP n'expose même pas `estAnonyme` à la création ni à l'affichage — impossible de vérifier que « Nominatif force » ou « Anonyme force » un quelconque comportement pour ces 3 types puisqu'aucun comportement d'anonymat n'existe pour eux au-delà de la colonne en base.
- [x] (4) Mode d'anonymat d'un sujet verrouillé dès l'ouverture du débat — **vérifié en direct** (409 sur tentative de changement après `open-debat`).
- [x] (4) Secret du vote non affecté par le mode d'anonymat — **vérifié en direct** : résultat du vote d'intérêt vu par l'admin = `{participantCount, ownVote, breakdown}` agrégé, aucune trace de l'e-mail/identité du votant.
- [ ] (0/4) **Garde « membre Actif/suspendu » appliquée dès le départ sur toutes les actions — ÉCHEC CONFIRMÉ, régression large.** Voir Bug Critique #1. La garde fonctionne correctement **dans le code de modération lui-même** (`moderationService.ts` passe systématiquement `now`), mais échoue sur la quasi-totalité du reste de l'application (sujetService, problemeService, choixService, compteRenduService, pointAccordService, projectService, realisationService, voteFinalService, groupService).
- [x] (4) Administrateur différent requis pour examiner une contestation — **vérifié en direct**.
- [~] (3/4) Exclusion : ne peut rejoindre par QR/lien — **fonctionnellement bloqué** par relecture de code (`joinViaInvitation` ne remet jamais un membership `PARTI`/`exclu` à `EN_ATTENTE`, donc l'accès reste refusé), mais **la réponse de l'API ne distingue pas explicitement** un membre exclu d'un membre simplement parti volontairement (`existing.exclu` n'est jamais consulté dans `groupService.ts` — voir grep ci-dessous). Le résultat net est correct (pas d'accès), mais ce n'est pas un refus explicite et journalisé comme le reste de la tranche — voir Bug Majeur #2. Contributions passées visibles sous le nom réel : conforme à la simplification explicitement autorisée par `spec.md` (« simplifie à toujours garder le nom affiché »).

## Bugs reproductibles, classés par sévérité

### CRITIQUE #1 — La Suspension ne bloque presque rien en dehors du module de modération lui-même

**Reproduction exacte (testée en direct contre l'API réelle + vraie base) :**
1. Un administrateur applique `POST /groups/{groupId}/moderation/sanctions {niveau: "SUSPENSION", dureeJours: 7}` sur un membre.
2. `GET /sujets/{sujetId}` avec la session de ce membre → **200** (attendu : 403).
3. `POST /sujets/{sujetId}/problemes` avec sa session → **201**, Problème créé avec succès (attendu : 403).
4. `GET /groups` avec sa session → le groupe apparaît avec `"status":"ACTIF"` (attendu : `"SUSPENDU"` ou équivalent).
5. Seule la création d'Argument (`POST /sujets/{id}/arguments`) est effectivement bloquée (403) — car c'est le seul chemin d'écriture explicitement câblé.

**Cause racine identifiée par lecture du code :**
`api/src/domain/repositories.ts` définit `findMembership(userId, groupId, now?)` avec `now` **optionnel**, et seul le passage de `now` active la vérification de suspension (dans `GroupRepository.findMembership`, confirmé par le test d'intégration `prismaSlice5.integration.test.ts`). Or un grep complet de l'usage de `findMembership(` dans `api/src/domain/*.ts` montre que **seuls 8 appels sur ~48** passent effectivement `now` :
```
src/domain/argumentService.ts:141  findMembership(requestingUserId, sujet.groupId, now)
src/domain/argumentService.ts:157  findMembership(requestingUserId, groupId, now)
src/domain/moderationService.ts:125/133/141/325  findMembership(..., now)
src/domain/questionService.ts:103/154  findMembership(..., now)
```
Tous les autres appels — dans `sujetService.ts` (y compris `canSeeSujet`/`loadVisibleSujet`, qui alimente `GET /sujets/{id}`), `choixService.ts`, `compteRenduService.ts`, `pointAccordService.ts`, `problemeService.ts`, `projectService.ts`, `realisationService.ts`, `voteFinalService.ts`, `groupService.ts` (y compris `listGroupsForUser`, source de l'affichage `status` dans `GET /groups`) — **n'ont jamais reçu `now`**, malgré le fait que `now` est souvent déjà disponible dans le contexte appelant (ex. `loadVisibleSujet(sujetId, requestingUserId, now)` reçoit `now` en paramètre mais ne le transmet pas à `canSeeSujet`, ligne 175 de `sujetService.ts`).

**Pourquoi c'est grave** : ceci contredit directement
- `spec.md` §Modération graduée : « Pendant la suspension, le membre ne peut plus accéder au contenu du groupe... un membre avec une Sanction(SUSPENSION...) active sur ce groupe est traité comme non-actif **pour toute lecture/écriture scoping ce groupe** ».
- Le chemin de test explicite de l'évaluateur (étape 7) : « vérifier que ce membre ne peut plus accéder au groupe (**toute route scoping ce groupe renvoie 403**) ».
- La grille (items 1.8 et 2.4, 8 points au total).
- **L'affirmation du générateur dans `generator-state.md` (écart #3)** : « Toutes les routes HTTP passent systématiquement `now: new Date()` (donc le comportement en production est correct de bout en bout) ». **Cette affirmation est fausse** — je l'ai vérifiée moi-même en direct plutôt que de la prendre pour argent comptant, comme demandé, et elle ne tient pas : le problème n'est pas au niveau des routes HTTP (qui passent bien `now` aux services), mais au niveau des **services de domaine qui ne retransmettent pas ce `now` à `findMembership`**.

**Comment corriger** : rendre `now: Date` **obligatoire** (pas optionnel) dans la signature de `GroupRepository.findMembership`, ce qui forcera le compilateur TypeScript à casser à la compilation chaque appelant qui ne le passe pas déjà — exactement le genre de garde que `Contraintes générales` de la spec demande (« horloge injectée partout dès le premier passage »). Ensuite corriger chaque site d'appel listé ci-dessus pour transmettre le `now` déjà disponible dans son contexte (il est presque toujours déjà un paramètre de la fonction appelante). Ajouter un test de régression explicite type « un membre suspendu reçoit 403 sur GET /sujets/:id, POST /sujets/:id/problemes, POST /choix, GET /groups (status reflète SUSPENDU) » — pas seulement sur Argument/Question comme c'est le cas aujourd'hui.

### MAJEUR #2 — Exclusion : la réponse de ré-adhésion ne distingue pas un membre exclu

`groupService.ts` ne référence **jamais** `exclu` (confirmé par grep, 0 résultat). Dans `joinViaInvitation`, le seul statut explicitement bloqué est `"SUSPENDU"` ; un membership `PARTI`/`exclu:true` tombe dans la branche générique `return ok(existing)` qui renvoie silencieusement le membership existant (statut `PARTI`) sans jamais le faire réellement progresser vers `ACTIF` — donc l'accès reste refusé **dans les faits**, mais :
- L'API ne communique jamais explicitement « vous avez été exclu de ce groupe », contrairement à l'esprit de R-1257 et à la gestion déjà soignée des autres cas (SUSPENDU a son propre message dédié).
- Rien n'est journalisé pour cette tentative de ré-adhésion.

**Comment corriger** : ajouter une branche explicite `if (existing.exclu) return fail("EXCLUDED", "...")` avant le retour générique, avec un message dédié, cohérent avec le traitement déjà fait pour `SUSPENDU`.

### MINEUR #3 — Question (et par construction Problème/Choix) n'expose aucun mécanisme d'anonymat au niveau du contrat HTTP

Contrairement à ce que suggère la lecture rapide de l'écart #1 de `generator-state.md` (qui ne mentionne explicitement que « signalement » comme non supporté pour Question), **l'anonymat lui-même n'est pas câblé pour Question** : `createQuestionBodySchema` n'a pas de champ `estAnonyme`, et `questionDtoSchema` n'a ni `displayAuthorUserId`, ni `pseudonymeNumero`, ni `isMasked`. Seule la vérification de Restriction (blocage d'écriture) est câblée pour Question, comme documenté. Ce n'est pas forcément un défaut par rapport au chemin de test explicite de la spec (qui ne demande l'anonymat qu'au niveau d'Argument), mais c'est plus large que ce que la formulation de l'écart #1 du générateur laisse entendre — à clarifier dans `generator-state.md`.

## Ma décision sur le point Problème/Choix (signalement/anonymat totalement absents pour ces 2 types)

**Décision : simplification acceptable, pas une case bloquante — mais seulement parce que le chemin de test explicite de `spec.md` ne les exerce jamais.**

Raisonnement :
1. `eval-rubric.md` est le document qui gouverne formellement le seuil de passage et les critères d'arrêt de la boucle. Il ne cite jamais nommément Problème/Choix dans ses items de notation — il parle toujours génériquement de « un contenu », « une contribution », « 3 signalements distincts ». Aucun item de la grille devient automatiquement « non coché » du simple fait que Problème/Choix ne sont pas couverts.
2. La section « Chemin de test pour l'évaluateur » de `spec.md` — celle que ma mission me demandait explicitement de rejouer — ne mentionne **que** Argument pour la création anonyme et le signalement (étapes 2 et 3). Elle ne demande jamais de créer un Problème ou un Choix anonyme, ni de les signaler.
3. `spec.md` liste certes les 4 types dans son **modèle de données** (§Modèle de données à ajouter) et dans son **objectif narratif** (§Objectif : un chemin de bout en bout, qui ne cite d'ailleurs lui aussi qu'Argument à l'étape 2 et 3), mais un modèle de données qui anticipe une extension future (colonnes en base dès cette tranche, câblage applicatif différé) est une pratique d'ingénierie défendable et explicitement documentée comme un écart assumé dans `generator-state.md` (écart #1), pas une tentative de dissimulation.
4. Si la grille avait voulu rendre ceci bloquant, elle aurait listé les 4 types nommément dans au moins un item des sections 1 ou 2 (comme elle le fait très précisément pour d'autres points, ex. l'énumération claire des niveaux de sanction).

**Donc : je ne compte PAS ce point comme une case non cochée des sections 1/2, et il n'entre pas dans le calcul du score de la grille ci-dessus.** Il est seulement noté comme Bug Mineur #3 pour la transparence et la prochaine itération, et pour corriger la formulation de l'écart #1 dans `generator-state.md` qui sous-estime l'ampleur réelle du manque pour Question (pas seulement le signalement, aussi l'anonymat lui-même).

Cette décision ne change rien au verdict FAIL global, qui repose entièrement sur le Bug Critique #1 (Suspension) — bien plus grave et bien plus clairement dans le périmètre testé par la grille et par la spec.

## Points techniques vérifiés spécifiquement (comme demandé)

- **Pas de cast générique sur les codes d'erreur HTTP** : confirmé par lecture de `statusForError`/`to403or404`/`to403or404or409` dans `api/src/routes/moderation.ts` et `sujets.ts` — fonctions exhaustives, aucun `as 403`/`as <code>` trouvé.
- **Pas de binding radio/checkbox à sens unique** : confirmé par lecture de `web/src/routes/sujets/[sujetId]/+page.svelte` — la case « Publier anonymement » est un `<input type="checkbox" name="estAnonyme">` simple dans un `<form method="post">` classique (pas de `checked={...}` Svelte sans `bind:group`), lu côté serveur via `FormData` à la soumission. Pas de bug de ce type trouvé.
- **Horloge cohérente** : **non vérifiée positivement** — c'est précisément la cause racine du Bug Critique #1. L'horloge est bien injectée *dans les routes HTTP* et *dans le module de modération*, mais pas retransmise de façon cohérente dans la majorité des autres services de domaine.
- **Concurrence du masquage automatique : vérifiée moi-même en direct**, pas seulement en lisant le test déjà écrit par le générateur. J'ai construit un scénario indépendant (`scratch_race.cjs`, supprimé après usage) : 2 signalements séquentiels (compteur à 2), puis **2 signalements vraiment concurrents** via `Promise.all` de deux vraies requêtes HTTP contre le serveur réel et la vraie base Postgres (pas un mock, pas le test déjà écrit par le générateur). Résultat : les deux signalements sont acceptés (201/201), mais **exactement une seule** entrée de journal `SIGNALEMENT_TRAITE` automatique est créée, et l'argument est masqué une seule fois de façon cohérente. La protection par `updateMany` conditionnel (`WHERE masqueAt IS NULL`) tient bien la charge — ce point spécifique du générateur est confirmé exact, contrairement à l'affirmation sur l'horloge de suspension.

## Ce qui fonctionne bien (pour calibrer, pas pour adoucir le verdict)

- Le cœur du parcours de signalement/masquage/révélation/sanction/contestation (hors Suspension) est **solide et correctement testé en conditions réelles** : permissions croisées (admin/modérateur/membre) toutes correctes dans les deux sens, y compris les cas négatifs les plus subtils (modérateur ne peut pas examiner une contestation, double contestation refusée, 4e signalement refusé par contrainte d'unicité réelle en base).
- L'anonymisation d'Argument est bien faite : jamais d'exposition de l'identité réelle à un tiers ou à un admin en vue normale, pseudonyme cohérent, révélation strictement scopée à la session de traitement d'un signalement et journalisée.
- L'accessibilité du centre de modération et des paramètres (relecture de code) est propre : labels explicites, mentions obligatoire/facultatif, `role="alert"`/`role="status"`, texte complet pour le contenu masqué (jamais une icône seule), `aria-pressed` cohérent avec le reste de l'application sur les boutons à état.
- 463/463 tests passent, `tsc --noEmit` et `svelte-check` (540 fichiers) sans erreur, migrations Prisma cohérentes (`migrate status` propre).

## Suggestions concrètes pour la prochaine itération

1. **Priorité absolue** : rendre `now: Date` obligatoire (non optionnel) dans `GroupRepository.findMembership`, laisser le compilateur TypeScript casser sur chaque appelant manquant, puis corriger chaque site dans `sujetService.ts`, `choixService.ts`, `compteRenduService.ts`, `pointAccordService.ts`, `problemeService.ts`, `projectService.ts`, `realisationService.ts`, `voteFinalService.ts`, `groupService.ts` pour transmettre le `now` déjà disponible dans leur propre contexte d'appel.
2. Ajouter des tests de régression explicites couvrant la Suspension sur **au moins un chemin de lecture et un chemin d'écriture par domaine** (pas seulement Argument/Question) — sinon ce type de régression repassera inaperçu à la prochaine itération.
3. Ajouter une branche explicite pour `existing.exclu` dans `groupService.joinViaInvitation`, avec un message dédié et une entrée de journal, symétrique au traitement déjà fait pour `SUSPENDU`.
4. Clarifier l'écart #1 de `generator-state.md` : préciser que pour Question, ce n'est pas seulement le signalement qui est absent, mais l'anonymat lui-même (aucun champ `estAnonyme`/`pseudonymeNumero` exposé au contrat).
5. Documenter dans `generator-state.md` qu'il n'existe aucune route de promotion d'un membre au rôle Modérateur/Administrateur (déjà noté comme écart #4, confirmé bloquant pour tester les permissions de modérateur sans un accès direct à la base — j'ai dû promouvoir directement via Prisma pour pouvoir tester).

## Résumé court

**Score : 84/100 (seuil 85). Verdict : FAIL** (score insuffisant ET cases non cochées en sections 1 et 2).

**Les 3 problèmes les plus importants :**
1. **Suspension quasi inopérante hors du module de modération** : un membre suspendu peut toujours lire un sujet, créer un Problème, et apparaît comme « ACTIF » dans sa liste de groupes — alors que la spec et le chemin de test exigent un blocage total. Cause : `now` n'est transmis à la garde de suspension que dans 3 services sur ~11, contredisant l'affirmation du générateur selon laquelle « le comportement en production est correct de bout en bout ».
2. Exclusion fonctionnellement bloquante mais sans message explicite ni journalisation lors d'une tentative de ré-adhésion par un membre exclu (`existing.exclu` jamais consulté).
3. Anonymat non exposé du tout au niveau du contrat HTTP pour Question (pas seulement le signalement, comme le laisse entendre `generator-state.md`) — accepté comme non bloquant car hors du chemin de test explicite de la spec, mais à clarifier.

**Décision sur Problème/Choix** : l'absence totale de signalement/anonymat pour ces deux types est une **simplification acceptable** pour cette itération — ni `eval-rubric.md` ni la section « Chemin de test pour l'évaluateur » de `spec.md` ne les exercent nommément, et l'écart est honnêtement documenté par le générateur. Elle n'est donc pas comptée dans le score ni dans le verdict, qui reposent entièrement sur le bug de Suspension, bien plus grave et explicitement dans le périmètre testé.
