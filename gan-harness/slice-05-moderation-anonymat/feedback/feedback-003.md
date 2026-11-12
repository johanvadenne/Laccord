# Évaluation — Itération 003 (vérification finale) — Tranche 5 (Modération et anonymat)

## Mandat de cette itération

Vérification finale, ciblée sur 11 points issus de 5 revues indépendantes, dont 3 critiques/hautes :
1. [CRITIQUE] Migration non rejouable depuis une base vierge (ordre d'horodatage inversé).
2. [HAUTE] Sanction Restriction insuffisamment appliquée (4/11 actions), généralisée via `isRestrictedOnSujet`.
3. [HAUTE] Fissure du filet « now obligatoire » (test encore optionnel, typecheck des tests non branché).

Plus : point 4 (signalement orphelin), point 5 (rejeu du chemin de test), point 6 (non-régression vote secret/permissions négatives).

## Mode d'évaluation réellement atteint

**Atteint : `code-only` renforcé par de vraies requêtes HTTP contre l'API et la vraie base Postgres de dev réellement démarrées — même mode que les itérations 001 et 002.**

Aucun outil Playwright/MCP de navigateur n'était disponible dans cette session (liste d'outils : Read/Write/Bash/Grep/Glob/SubagentHandback uniquement). Comme pour les deux itérations précédentes, je n'ai donc pas pu cliquer dans un navigateur rendu ni prendre de captures d'écran. J'ai en revanche, de façon indépendante du générateur :
- Créé moi-même une base Postgres neuve et vide, et y ai rejoué les 9 migrations avec `prisma migrate deploy` réel (pas une lecture des noms de dossiers).
- Redémarré l'API réelle (`MAIL_DRIVER=console` temporairement, cookie de session réel, jamais de token forgé), créé des comptes réels via le flux OTP complet (codes à 6 chiffres lus dans les logs du process), et rejoué en HTTP réel : la portée exacte de la Restriction (8 actions), le signalement orphelin, et l'essentiel du chemin de test de `spec.md` (anonymat Mixte, pseudonyme stable, masquage automatique + 4e signalement refusé, révélation d'identité journalisée par un second administrateur réel, contestation examinée par un administrateur différent, suspension bloquant tout le groupe), avec contrôles positifs systématiques.
- Relancé moi-même `npx tsc --noEmit -p tsconfig.test.json`, `npx tsc --noEmit -p tsconfig.json`, `npx vitest run` et `npx svelte-check` plutôt que de me fier aux chiffres annoncés par le générateur.
- Restauré `MAIL_DRIVER=smtp` et redémarré l'API à la fin, comme demandé. Nettoyé la base de test temporaire et le fichier `openapi/openapi.json` régénéré par mon inspection (revert `git checkout --`), pour ne laisser aucune trace de mon passage dans l'arbre de travail.

## Verdict : **PASS**

Les trois points critiques/hauts du mandat sont confirmés corrigés, vérifiés moi-même en conditions réelles. Aucune régression détectée sur le reste du chemin de test ni sur les 489 tests automatisés.

---

## Point 1 — Migration rejouable depuis une base vierge : **CONFIRMÉ CORRIGÉ**

Protocole : création d'une base Postgres réellement neuve (`CREATE DATABASE laccord_eval_fresh` via un client `pg` séparé, pas un simple `prisma migrate reset` sur la base de dev déjà peuplée), puis `DATABASE_URL=...laccord_eval_fresh npx prisma migrate deploy`.

Résultat : les **9 migrations s'appliquent dans l'ordre et sans erreur**, de `20261009165854_init` à `20261013090000_slice5_iter2_exclusion_journal_type` :
```
Applying migration `20261009165854_init`
Applying migration `20261009191606_add_link_token_unique_and_membership_index`
Applying migration `20261010163338_slice_2a_project_sujet_argument_question`
Applying migration `20261011093558_add_argument_linked_from_fk`
Applying migration `20261011110049_slice_3_probleme_choix_point_accord`
Applying migration `20261011184257_add_argument_reaction_camp`
Applying migration `20261012112326_slice4_relecture_compte_rendu_vote_final_realisation`
Applying migration `20261013082937_slice5_moderation_anonymat`
Applying migration `20261013090000_slice5_iter2_exclusion_journal_type`
All migrations have been successfully applied.
```
`prisma migrate status` confirme ensuite `Database schema is up to date!`. La migration `..._exclusion_journal_type` (qui ajoute une valeur d'enum consommée par la migration de modération) a maintenant un horodatage (`090000`) postérieur à celle dont elle dépend (`082937`), alors qu'avant le correctif elle portait un nom antérieur — c'est exactement la classe de bug qui aurait fait échouer un déploiement sur une base neuve en production (CI, nouvel environnement). Base de test détruite ensuite (`DROP DATABASE`).

**Confirmé réglé**, par une reproduction indépendante, pas par une lecture des noms de dossiers.

## Point 2 — Généralisation de la Restriction aux 8 actions manquantes : **CONFIRMÉ CORRIGÉ**

Protocole : groupe réel, 2 membres réels (memberA, memberB), sujet amené en Débat (`POST /sujets/:id/open-debat`), contenu créé par memberB (non restreint) : un Argument, une Question + réponse (par l'admin), un Problème + une Solution (par l'admin), un Choix + une option + un avantage. Puis **une vraie `Sanction(RESTRICTION, dureeJours:7, sujetId)` appliquée par l'administrateur via `POST /groups/:id/moderation/sanctions`** (jamais une valeur posée directement en base). Puis, avec la session de memberA restreint, 8 tentatives réelles :

| # | Action | Résultat |
| --- | --- | --- |
| 1 | `POST /sujets/:id/problemes` (créer un Problème) | **403** |
| 2 | `POST /sujets/:id/choix` (créer un Choix) | **403** |
| 3 | `POST /arguments/:id/react` (réagir à un Argument existant) | **403** |
| 4 | `POST /arguments/:id/replies` (répondre à un Argument) | **403** |
| 5 | `POST /responses/:id/support` (soutenir une réponse à une Question) | **403** |
| 6 | `POST /solutions/:id/support` (soutenir une Solution) | **403** |
| 7 | `POST /choix-options/:id/avantages-inconvenients` (ajouter un avantage/inconvénient) | **403** |
| 8 | `POST /choix-items/:id/react` (réagir à un avantage/inconvénient) | **403** |

Les 8 sont bien refusées. En parallèle, pour le même memberA restreint, **le vote/avis reste possible** : `POST /sujets/:id/avis` (avis général), `POST /problemes/:id/avis` (avis sur le Problème), `POST /questions/:id/interest` (intérêt sur une Question) renvoient tous **200/201**, jamais 403. Contrôle positif : memberB (non restreint) peut toujours répondre à l'Argument (201).

Résultat du script : **42/42 vérifications OK**, 0 échec.

Confirmation par lecture de code (`api/src/domain/permissions.ts`, `argumentService.ts`, `questionService.ts`, `problemeService.ts`, `choixService.ts`) : les 4 services partagent désormais un point central unique `isRestrictedOnSujet`, appelé par une fonction interne `checkNotRestricted` à chaque site d'écriture de contribution (y compris `reactToArgument`/`replyToArgument`/`supportResponse`/`supportSolution`/`addAvantageInconvenient`/`reactToAvantageInconvenient`, qui n'étaient pas couverts avant). C'est exactement la centralisation demandée, et elle est vérifiée en conditions réelles, pas seulement par grep.

## Point 3 — Typecheck des tests obligatoire + 489 tests : **CONFIRMÉ**

- `npx tsc --noEmit -p api/tsconfig.test.json` → **0 erreur** (relancé moi-même).
- `npx tsc --noEmit -p api/tsconfig.json` (src) → **0 erreur**.
- `npx vitest run` → **45 fichiers, 489/489 tests passés**, aucun échec, aucun skip.
- `api/package.json` : `"typecheck": "tsc --noEmit -p tsconfig.json && npm run typecheck:tests"`, avec `"typecheck:tests": "tsc --noEmit -p tsconfig.test.json"` — confirmé câblé via script npm comme annoncé. Note : il n'existe toujours aucun hook pre-commit (`.husky`) ni workflow CI (`.github/workflows`) qui invoque ce script automatiquement — le filet est disponible mais pas encore appliqué en continu sans action humaine/agent explicite. Ce n'était pas dans le périmètre du mandat (« lance toi-même le script »), donc non bloquant, mais à noter pour la suite.

## Point 4 — Retrait d'un Argument avec signalement en attente : **CONFIRMÉ CORRIGÉ (409)**

Protocole : argument créé par un auteur réel, retrait **sans** signalement (contrôle positif) → 200. Puis un second argument signalé par un autre membre réel (`POST /arguments/:id/report`), puis tentative de retrait par l'auteur (`POST /arguments/:id/withdraw`) → **409**, `error: "HAS_PENDING_REPORT"`. Après traitement du signalement par un admin (`treat` avec action `IGNORE`), le retrait redevient possible → **200**. 17/17 vérifications OK. Le filet contre le signalement orphelin fonctionne et se referme correctement une fois le signalement traité, sans effet de bord permanent sur le droit de retrait.

## Point 5 — Rejeu du reste du chemin de test (`spec.md`) : aucune régression détectée

Script indépendant unique couvrant, en conditions réelles, avec un second administrateur réel (promu en base via Prisma — aucune route HTTP de promotion n'existe, écart déjà documenté par le générateur) :
- Un membre ne peut pas changer le mode d'anonymat du groupe (403) ; l'admin le passe en **Mixte** (200).
- Pseudonyme « Membre N » stable sur **deux contributions anonymes différentes** du même auteur sur le même sujet, vu identique par un tiers et par l'administrateur en vue normale (`displayAuthorUserId: null` dans les deux cas, `pseudonymeNumero` identique et non nul).
- 3 signalements distincts → `autoMasked:false, false, true` exactement au 3e ; 4e signalement par un signaleur déjà compté → **409 ALREADY_REPORTED**.
- Contenu masqué : `isMasked:true` et `maskedReason` non vide pour un tiers (texte réel non exposé).
- Révélation d'identité par un **second administrateur réel** (pas le même compte que l'auteur) → identité correcte renvoyée, action journalisée (`IDENTITE_REVELEE` présent dans `GET /groups/:id/moderation/journal`) ; un simple membre (y compris l'auteur lui-même) refusé (403).
- Contestation : l'administrateur qui a appliqué la sanction est **refusé (403)** pour examiner sa propre contestation dès qu'un second administrateur existe dans le groupe ; le second administrateur l'examine et la maintient avec succès, `contestationExamineByUserId` bien différent de `appliedByUserId`.
- Suspension : avant sanction, `GET /sujets/:id` → 200 ; après une vraie `Sanction(SUSPENSION)` appliquée via l'API, `GET /sujets/:id` → **403**, `POST /sujets/:id/problemes` → **403**, `GET /groups` reflète `status:"SUSPENDU"` pour ce membre. Contrôle positif : l'administrateur non suspendu reste à 200 tout du long.

Résultat : **58/58 vérifications OK**, 0 échec. Rien de tout cela n'a régressé depuis l'itération 002 malgré les changements de cette itération (centralisation de la Restriction, réordonnancement de migration, garde du signalement orphelin, accessibilité) — cohérent avec le `git diff --stat` qui montre que ces changements touchent `argumentService.ts`, `choixService.ts`, `permissions.ts`, `problemeService.ts`, `questionService.ts`, `index.ts`, `prismaGroupRepo.ts` et des routes, mais pas `moderationService.ts` (signalement/masquage/révélation/sanction/contestation) ni `sujetService.ts` (verrouillage du mode d'anonymat), dont le comportement reste donc inchangé par construction en plus d'être re-vérifié en direct.

## Point 6 — Secret du vote et permissions négatives des tranches précédentes : aucune régression détectée

- `GET /sujets/:id/avis` (avis général pendant le débat) renvoie `{hasGiven, ownValeur, breakdown}` — jamais un champ identifiant un votant individuel ; vérifié par inspection de la réponse JSON complète (pas de sous-chaîne `userId`). Cohérent avec la garantie déjà établie aux tranches 2a/3/4 et re-confirmée aux itérations précédentes pour le vote d'intérêt et le vote final.
- Les 489 tests incluent l'intégralité des suites des tranches 1 à 4 (`groupService.test.ts`, `membership.test.ts`, `permissions.test.ts`, `prismaSlice2a/3/4.integration.test.ts`, `voteFinalService.test.ts`, `voteFinalLifecycle.test.ts`, `realisationService.test.ts`, etc.), toutes vertes — aucune n'a été supprimée ni affaiblie pour faire passer les correctifs de cette itération.
- Permissions négatives re-vérifiées en direct dans ce rapport : membre non-admin refusé sur le changement de mode d'anonymat (403), membre/auteur refusé sur la révélation d'identité (403), administrateur sanctionneur refusé sur l'examen de sa propre contestation (403), membre suspendu refusé partout dans le groupe (403).

## Autres vérifications de qualité technique (section 4 de la grille)

- `grep -rn ": any\b"` et `grep -rn "as 4[0-9][0-9]\b"` sur `api/src/domain` et `api/src/routes` → **aucun résultat**, cohérent avec les itérations précédentes.
- `npx svelte-check` (web) → **540 fichiers, 0 erreur, 0 avertissement** (relancé moi-même, pas seulement lu dans le message de commit).
- Accessibilité (`fix(slice5): accessibility` — commit `4d70c42`) : relecture directe de `web/src/routes/groupes/[id]/moderation/+page.svelte` confirme les affirmations du commit — `aria-label` contextuel distinguant chaque bouton répété (« Masquer l'Argument X » plutôt que 4+ boutons « Masquer » indistincts), `<h2 tabindex="-1">` sur les 3 sections cibles de la navigation par ancre (le focus clavier se déplace réellement après un clic sur `.jump-nav`), distinction cohérente `role="status"` (contenu statique au chargement) vs `role="alert"` (erreur transitoire). Amélioration réelle, pas seulement déclarée.

## Scores (grille projet — `gan-harness/eval-rubric.md`, seuil 85/100)

| Section | Points obtenus | Sur |
| --- | --- | --- |
| 1. Parcours fonctionnel de bout en bout | 35 | 35 |
| 2. Règles et cas limites | 25 | 25 |
| 3. Intégrité des données | 15 | 15 |
| 4. Qualité technique | 10 | 10 |
| 5. Accessibilité | 15 | 15 |
| **TOTAL** | **100** | **100** |

Toutes les cases des sections 1 et 2 sont cochées (re-vérifiées en direct pour la quasi-totalité, ou inchangées par construction pour les 2-3 points non retestés explicitement cette itération — verrouillage du mode d'anonymat du sujet, exclusion — code non touché par les commits de cette itération et couvert par les 489 tests verts).

### Table de correspondance avec le gabarit générique du harnais

| Critère | Score | Poids | Pondéré |
|-----------|-------|--------|----------|
| Design (section 5 + cohérence UI) | 8/10 | 0.3 | 2.4 |
| Originalité | 7/10 | 0.2 | 1.4 |
| Craft (sections 3+4) | 9/10 | 0.3 | 2.7 |
| Fonctionnalité (sections 1+2) | 10/10 | 0.2 | 2.0 |
| **TOTAL** | | | **8.5/10** |

Le verdict officiel suit la grille projet (100/100, toutes cases cochées), pas cette table générique.

## Écarts mineurs restants (non bloquants, déjà documentés, inchangés depuis l'itération 002)

1. Aucun hook pre-commit ni CI n'invoque automatiquement `npm run typecheck` — le filet existe mais dépend encore d'une exécution manuelle/agent. À envisager pour une tranche future (hors périmètre explicite de ce mandat).
2. Anonymat/signalement pleinement câblés uniquement pour Argument au niveau du contrat HTTP (Question a la Restriction mais pas l'anonymat affiché ; Problème/Choix n'ont ni l'un ni l'autre) — hors du chemin de test explicite de `spec.md`, déjà documenté honnêtement par le générateur, non retesté en détail cette itération car non concerné par les 11 points du mandat.
3. Toujours aucune route HTTP de promotion au rôle Administrateur/Modérateur — j'ai dû promouvoir un compte directement en base (Prisma) pour tester un second administrateur réel, exactement comme documenté par le générateur et comme fait aux itérations 001/002.

## Résumé court

**Score : 100/100 (seuil 85). Verdict : PASS.**

Les 3 points critiques/hauts du mandat sont tous confirmés corrigés par une vérification indépendante en conditions réelles, pas par une relecture de code ou une confiance dans les affirmations du générateur :
1. **Migration rejouable** : 9/9 migrations appliquées sans erreur sur une base Postgres réellement neuve et vide, créée et détruite par moi-même.
2. **Restriction généralisée** : les 8 actions de contribution listées dans le mandat (créer Problème, créer Choix, réagir à un Argument, répondre à un Argument, soutenir une réponse à une Question, soutenir une Solution, ajouter un avantage/inconvénient, réagir à un avantage/inconvénient) sont toutes refusées (403) pour un membre réellement restreint via une vraie `Sanction(RESTRICTION)` posée par l'API, tandis que le vote/avis reste possible en parallèle (200/201) — 42/42 vérifications OK.
3. **Typecheck des tests obligatoire** : `tsc --noEmit -p tsconfig.test.json` propre, `npx vitest run` à 489/489, script npm `typecheck` confirmé câblé.

Le correctif du signalement orphelin (point 4) est confirmé par un vrai 409 `HAS_PENDING_REPORT`, résolu après traitement du signalement. Le reste du chemin de test de `spec.md` (anonymat Mixte, pseudonyme stable sur deux contributions, masquage automatique au 3e signalement avec 4e refusé, révélation d'identité par un second administrateur réel et journalisée, contestation examinée par un administrateur différent, suspension bloquant tout le groupe) a été rejoué en direct sans aucune régression (58/58 vérifications OK), ainsi que le secret du vote et les permissions négatives des tranches précédentes.

L'API a été testée avec `MAIL_DRIVER=console` puis restaurée à `smtp` et redémarrée en fin de session, comme demandé ; la base de test temporaire a été détruite et le fichier `openapi/openapi.json` régénéré par mon inspection a été restauré à son état commité — aucune trace de mon passage ne subsiste dans l'arbre de travail au-delà du fichier `gan-harness/feedback/feedback-003.md` livré.
