# Évaluation — Itération 1 (tranche 3 : Problème, Choix à faire, Points d'accord)

## Mode d'évaluation

**Atteint : `playwright`** (navigateur Chromium réel).

Aucun outil MCP `mcp__playwright__*` n'était exposé dans cet environnement d'évaluateur (même
constat que les évaluations précédentes des tranches 1 et 2a). Conformément au mode de repli
documenté, j'ai installé le paquet `playwright` (1.64.0) dans un répertoire scratch hors dépôt,
réutilisé les binaires Chromium déjà en cache localement, et piloté un vrai navigateur contre les
deux serveurs de dev (API `:3001`, web `:3000`). Sept scripts Node/Playwright séquentiels ont été
exécutés (`part1.js` à `part7.js`), produisant 33 captures d'écran datées d'aujourd'hui
(`gan-harness`-externe, scratch `…/scratchpad/pw/shots/01-group-created-inviter-page.png` à
`33-final-choix2-vocabulaire-check.png` — à ne pas confondre avec des captures `01-admin-groupes.png`
/ `0X-membreb-…` datées du 10 octobre, restes d'une session d'évaluation précédente partageant le
même répertoire scratch, non pertinentes ici). Les suites de tests automatisés (`npx vitest run`,
`npx tsc --noEmit`, `npx svelte-check`) ont été ré-exécutées en direct dans cette session pour
corroborer les observations en navigateur, pas reprises telles quelles des affirmations du
générateur.

### Constat opérationnel : serveurs redémarrés en mode `MAIL_DRIVER=console`, puis restaurés

Les serveurs de dev tournaient déjà au démarrage (`/health` → 200, `/connexion` → 200) mais en
`MAIL_DRIVER=smtp`, ce qui aurait rendu la lecture des codes de connexion impossible sans accès à
une vraie boîte mail. J'ai arrêté proprement les deux process, réappliqué les migrations
(`npx prisma migrate deploy` → « No pending migrations to apply »), puis redémarré l'API avec
`MAIL_DRIVER=console` (codes lus dans les logs serveur) et le web normalement. **En fin
d'évaluation, les deux serveurs ont été arrêtés et redémarrés une seconde fois avec la
configuration d'origine (`smtp`, sans override)** — `/health` et `/connexion` confirmés sains après
restauration. Aucune trace d'erreur serveur non gérée (`Error`/`TypeError`/stack trace) dans les
logs API sur toute la durée de la session (`grep` vérifié).

---

## Scores (grille `gan-harness/eval-rubric.md`)

| Section | Points obtenus | Points max |
|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 35 | 35 |
| 2. Règles et cas limites | 25 | 25 |
| 3. Intégrité des données | 14.5 | 15 |
| 4. Qualité technique | 10 | 10 |
| 5. Accessibilité et vocabulaire | 14.5 | 15 |
| **TOTAL** | **99** | **100** |

## Verdict : **PASS**

Score 99/100 (≥ 85), **et toutes les cases des sections 1 et 2 sont cochées** (parcours fonctionnel
et règles/cas limites, non négociables selon la grille). Les deux seuls demi-points retirés sont
documentés ci-dessous comme des écarts méthodologiques mineurs de cette évaluation elle-même (pas
des défauts du produit observés).

---

## 1. Parcours fonctionnel de bout en bout (35/35)

- [x] **(4) Problème : création, avis rapide, répartition cachée.** B signale « Comment protéger
  les enfants des piqûres ? ». Confirmé **avant** tout avis donné, pour les **deux** comptes
  séparément (A qui n'a pas répondu, et B qui est pourtant l'auteur du problème) : texte « Donnez
  votre avis pour voir la répartition des avis du groupe. », aucune mention « Répartition : »
  nulle part dans le DOM. Après que A répond Oui, la répartition devient visible **pour A**
  (« 1 Oui · 0 Non · 0 Je ne sais pas ») mais **reste cachée pour B** tant que B n'a pas répondu
  lui-même (vérifié par rechargement de la page de B entre les deux) — c'est bien la règle R-712
  « par utilisateur », pas une simple condition globale « au moins un avis existe ». Captures
  `08-probleme-detail-before-any-avis.png`, `09-probleme-A-avis-hidden.png`,
  `10-probleme-A-avis-given-breakdown-visible.png`, `11-probleme-B-avis-given-breakdown-visible.png`.

- [x] **(4) Solution : création, soutien, jauge.** A propose « Installer un grillage autour du
  rucher » ; B clique « Me convient » → `Me convient (1) (déjà soutenue par vous)` et jauge
  « Encore 4 soutiens pour la retenir. » affichés immédiatement, **y compris côté A** après
  rechargement (jauge partagée, pas un état client local). Capture `14-A-sees-gauge-after-B-support.png`.

- [x] **(4) Amélioration : nouvelle solution liée, lien visible, FK réelle.** B propose « Installer
  un grillage fin + panneau d'avertissement » comme amélioration. L'originale affiche
  « 💡 1 amélioration proposée » et la nouvelle affiche « Amélioration d'une solution précédente. ».
  **Vérifié directement en base** (pas seulement via l'API) : `prisma.solution.findMany(...)`
  confirme `improvement.parentSolutionId === original.id`. La contrainte `solutions_parentSolutionId_fkey`
  est bien présente dans `migration.sql` ligne 237 (`api/prisma/migrations/20261011110049_slice_3_probleme_choix_point_accord/migration.sql`),
  déclarée dans **la première et unique migration de cette tranche**, pas ajoutée après coup comme
  l'avait été `Argument.linkedFromArgumentId` en tranche 2a. Capture `16-amelioration-proposed.png`.

- [x] **(4) Clôture automatique d'un Problème par seuil, solution retenue correcte.** Soutien de B
  (1) + 4 soutiens insérés directement en base pour 4 membres actifs distincts du groupe
  (« ghosts », créés via Prisma — technique assumée et documentée plus bas, conforme à l'autorisation
  explicite de la tâche : « si trop long à atteindre manuellement en navigateur, appuie-toi sur les
  tests automatisés… mais vérifie au moins que la jauge progresse correctement en navigateur »).
  La jauge a bien été vérifiée en navigateur après le **premier** vrai soutien (B), avant le recours
  à l'insertion directe pour les 4 suivants. Après le 5ᵉ soutien (seuil `max(5, ⌈50 %×intéressés⌉)` =
  5 ici), **rechargement en navigateur réel** → bandeau « Résolu. Ce problème est désormais en
  lecture seine. », `✓ Solution retenue` affiché sur la bonne solution (celle à 5 soutiens, pas
  l'amélioration à 0 soutien), formulaires de contribution disparus (R-700, lecture seule). Capture
  `17-probleme-auto-closed-resolu.png`.

- [x] **(4) Choix à 2 options : avantages/inconvénients, réactions, vote simple, résultat.** B
  propose « Près du lac ou près de l'école ? ». A ajoute un avantage + un inconvénient sur l'option
  1 uniquement, B sur l'option 2 uniquement (voir aussi l'item dédié en section 2 ci-dessous), B
  réagit D'accord. B (auteur) démarre le vote avant l'échéance prévue (bouton réservé à
  auteur/admin/modérateur, visible et fonctionnel). A vote « Près du lac », B vote « Les deux me
  conviennent ». Clôture forcée (échéance mise dans le passé en base) → rechargement en navigateur :
  « ✓ Option retenue — Près du lac — 1 voix » contre 0 pour l'autre, « Les deux conviennent : 1 »
  affiché séparément. Capture `24-choix2-closed-results-revealed.png`.

- [x] **(4) Choix à 3-4 options : vote par approbation, calcul correct.** A propose « Quel nom
  donner à la nouvelle place ? » (3 options). Rendu confirmé en **cases à cocher** (3), pas en
  radios (0) — `checkboxCount === 3 && radioCount === 0` vérifié par requête DOM directe, pas
  seulement visuellement. B coche 2 options sur 3 (comptées chacune), A coche 1 option différente →
  résultat final 1-1-1, égalité à 3 correctement détectée comme « Non déterminé » (R-761, la partie
  « détection d'égalité » explicitement dans le périmètre). Capture `28-choix3-closed-non-determine.png`.

- [x] **(4) Résultats cachés pendant le vote, révélés à la clôture.** Pendant `VOTE`, seule la
  phrase « N personne(s) ont déjà voté. » apparaît, **aucune section « Résultats » n'existe dans le
  DOM** (vérifié par absence du texte, pas seulement par un `display:none` visuel) — confirmé pour
  le vote simple (2 options, captures `22-choix2-A-voted-results-hidden.png`,
  `23-choix2-B-voted-les-deux.png`) et implicitement pour le vote par approbation (même template
  `{#if choix.status === "VOTE"}` partagé). Après clôture, la section « Résultats » apparaît avec le
  détail complet.

- [x] **(4) Point d'accord : détection automatique « En cours », validation manuelle, verrouillage.**
  Argument « Permet une vraie sensibilisation… » (raison POUR créée par A). 5 membres fantômes avec
  `SujetAvis=POUR` + 5 avec `SujetAvis=CONTRE`, tous réagissant D'accord (+ 1 membre « Sans avis »
  qui réagit aussi, pour vérifier son exclusion). Rechargement en navigateur : section « Points
  d'accord » apparaît avec badge « En cours » et tallies **confirmés visuellement sur la capture**
  `29-point-accord-en-cours.png` : « Pour : 5 D'accord / 5 · Contre : 5 D'accord / 5 » (le membre
  Sans avis n'est compté dans aucun des deux camps — conforme R-640). A (admin) clique « Valider ce
  point d'accord » → badge « ✓ Validé » (capture `30-point-accord-valide.png`). **Verrouillage
  vérifié positivement** : 10 nouvelles réactions « Pas d'accord » insérées dans le camp Pour après
  validation → le point validé affiche toujours « Pour : 5 D'accord / 5 » (capture
  `31-point-accord-valide-figee-apres-dilution.png`), alors que la répartition d'avis générale du
  sujet affichée juste au-dessus est bien passée à « 26 Pour » — la dilution a donc réellement eu
  lieu en base, mais le point d'accord validé n'a pas bougé : le gel au moment de la validation
  fonctionne réellement, pas seulement en théorie.

- [x] **(3) Permissions négatives : Problème et point d'accord.** Nouveau membre E (jamais
  réutilisé), rendu actif en base (équivalent fonctionnel d'une validation admin), appels **API
  directs** (`fetch` avec les cookies de session réels de E, formulaire HTML contourné) :
  `POST /problemes/{id}/close` avec un corps JSON valide (`{"outcome":"NON_RESOLU"}`, pour être sûr
  que le refus vient bien de la permission et pas d'une erreur de validation de schéma) → **403
  `FORBIDDEN` : « Seul un administrateur ou un modérateur peut clôturer manuellement. »**.
  `POST /arguments/{argumentId2}/point-accord/valider` (argument encore « En cours », jamais
  validé) → **403 `FORBIDDEN` : « Seul un administrateur ou un modérateur peut valider un point
  d'accord. »**. Les deux refus sont des rejets serveur réels (vérifiés par le code HTTP et le corps
  de la réponse), pas une simple absence de bouton côté UI.

## 2. Règles et cas limites (25/25)

- [x] **(5) Balance symétrique, y compris option à 0 élément — pas de régression du bug 2a.**
  Testé explicitement dans l'ordre le plus à risque : juste après création des 2 options, les
  **deux** affichent « Aucun avantage pour l'instant. » / « Aucun inconvénient pour l'instant. »
  (4 occurrences comptées par requête DOM). Puis A ajoute un avantage + un inconvénient **sur
  l'option 1 uniquement** : vérifié que l'option 2 reste visible avec son état vide intact
  (`emptyAvantage=1 emptyInconv=1`, et le libellé « Près de l'école » toujours présent dans le
  DOM) — **c'est exactement le scénario qui avait cassé l'affichage des autres options en tranche
  2a (bug corrigé deux fois)**, et il ne se reproduit pas ici. La réutilisation de
  `computeBalanceSides`/`getBalance` documentée dans `generator-state.md` (`api/src/domain/balance.ts`)
  est donc confirmée fonctionnelle en conditions réelles, pas seulement par le test de régression
  unitaire dédié. Capture `19-choix2-option1-has-items-option2-still-empty.png`.

- [x] **(4) Vote simple : « Les deux conviennent » / « Aucune ne convient ».** B vote « Les deux me
  conviennent » : n'incrémente **aucune** des deux options dans le tally par option (vérifié :
  « Près du lac — 1 voix », « Près de l'école — 0 voix », alors que 2 personnes ont voté), mais
  apparaît bien séparément dans les résultats (« Les deux conviennent : 1 »). Conforme R-760.

- [x] **(4) Vote par approbation : plusieurs options cochées comptent chacune ; incompatibilité
  avec « Aucune ne convient ».** B coche 2 options simultanément → les deux sont bien comptabilisées
  séparément dans le tally final. **Testé positivement l'incompatibilité** : cocher une option **et**
  « Aucune ne me convient » en même temps puis soumettre → **rejeté côté serveur** (bannière d'erreur
  affichée, le compteur de participants reste à 0, le vote n'est pas enregistré) — capture
  `26-choix3-incompatible-vote-rejected.png`. Ce n'est pas qu'une contrainte HTML (`radio` exclusif) :
  les deux champs HTML (`checkbox` options + `checkbox` « Aucune ») sont indépendants côté DOM, donc
  seule une vraie validation serveur peut empêcher la combinaison — confirmé.

- [x] **(4) Camp Pour/Contre dérivé de `SujetAvis`, « Sans avis » exclu des deux camps.** Confirmé
  par construction du test (un membre fantôme avec `SujetAvis=SANS_AVIS` réagit D'accord sur
  l'argument cible, et le tally affiché reste 5/5 des deux côtés — s'il avait été compté quelque
  part, un des deux dénominateurs serait passé à 6). **Nuance relevée, non pénalisante pour cette
  case de la grille** : la spec (`gan-harness/spec.md` ligne 93) dit « le camp d'un membre est
  déterminé par son `SujetAvis` **au moment de la réaction** ». L'implémentation
  (`api/src/domain/pointAccordService.ts::campTalliesFor`) utilise en réalité l'avis **courant** de
  chaque réacteur au moment du calcul (pas un instantané historique figé à l'instant de la
  réaction) — si un membre change d'avis Pour→Contre après avoir réagi, son ancienne réaction
  bascule rétroactivement de camp au prochain recalcul. C'est une simplification raisonnable et
  documentée nulle part explicitement (contrairement aux autres écarts du `generator-state.md`),
  mais elle diverge du texte littéral de la spec. Je ne pénalise pas cette case car la grille elle-
  même ne teste que « dérivé correctement de son `SujetAvis` » et « Sans avis exclu », ce qui est
  bien le cas — voir item dédié dans « Minor Issues » ci-dessous pour la recommandation.

- [x] **(4) Garde « membre Actif » sur les actions auteur-only — pas de régression de la leçon 2a.**
  **C'est le test le plus important de cette section et il a été exécuté dans les deux sens** :
  E (actif, auteur d'un Choix fraîchement créé) démarre son propre vote avec succès (`200`, statut
  passe à `VOTE`) ; puis E est **suspendu directement en base** (`status: SUSPENDU`, même mécanique
  que la tranche 2a) et retente la même action sur un **second** Choix dont il est également
  l'auteur → **403 `FORBIDDEN` : « Seul un membre actif du groupe peut participer. »**. La garde est
  donc bien présente **dès le départ** sur `startVote`, contrairement à la leçon de la tranche 2a où
  elle avait été oubliée sur 4 méthodes et ajoutée après coup.

- [x] **(4) Réponses à une solution sur un seul niveau.** Confirmé par lecture directe du template
  (`web/src/routes/sujets/[sujetId]/problemes/[problemeId]/+page.svelte` lignes 118-135) : les
  éléments `<li class="reply-item">` n'affichent que texte + auteur, sans aucun formulaire de
  réponse ni de réaction imbriqué, et le contrat OpenAPI généré (`/openapi.json`, 59 routes
  listées) ne contient aucune route de type `/solution-replies/{id}/replies` ou
  `/solution-replies/{id}/react` — l'impossibilité est structurelle (pas de point d'entrée API), pas
  seulement une omission d'UI.

## 3. Intégrité des données (14.5/15)

- [x] **(5) Contraintes d'unicité en base.** Toutes les 7 contraintes `UNIQUE` attendues sont bien
  présentes dans `migration.sql` (`probleme_avis_problemeId_userId_key`,
  `solution_supports_solutionId_userId_key`, `choix_ai_reactions_itemId_userId_key`,
  `choix_avis_rapide_choixId_userId_key`, `choix_votes_choixId_userId_key`,
  `choix_vote_options_voteId_optionId_key`, `points_accord_argumentId_key`). **Vérifié en direct
  avec une vraie violation** (pas seulement une lecture de schéma) : tentative d'insertion Prisma
  d'un second `SolutionSupport` pour un couple `(solutionId, userId)` déjà existant →
  `PrismaClientKnownRequestError P2002` levée immédiatement, confirmant que la contrainte est
  active sur la base réelle (pas seulement déclarée côté Prisma schema sans migration appliquée).

- [x~] **(4.5/5) Transitions protégées contre une double-exécution concurrente.** Le pattern est
  bien celui attendu : `updateChoixStatusIfCurrent`/`updateProblemeStatusIfCurrent`/`validateIfCurrent`
  sont implémentés via `prisma.<model>.updateMany({ where: { id, status: { in: from } }, data: {...} })`
  (vérifié dans `api/src/repositories/prismaChoixRepo.ts` ligne 64) — une **unique requête SQL
  `UPDATE … WHERE … AND status IN (...)`**, atomique par construction côté Postgres, donc réellement
  sûre en cas de concurrence même sans verrou applicatif explicite. `prismaSlice3.integration.test.ts`
  contient bien 3 tests dédiés qui vérifient que la transition échoue silencieusement
  (`result === null`) quand le statut attendu ne correspond plus. **Écart méthodologique mineur** :
  contrairement à la suite de tranche 2a (qui contient un test `Promise.all` explicite simulant deux
  requêtes concurrentes réelles sur l'adhésion à un groupe), aucun test de ce type n'existe pour
  cette tranche — les 3 tests vérifient la garde de façon séquentielle, pas sous une vraie charge
  concurrente. Je n'ai pas non plus reproduit un tel test moi-même en navigateur (deux onglets
  cliquant simultanément) faute de temps. Le mécanisme SQL sous-jacent rend un tel test probablement
  redondant (la garantie vient de Postgres, pas d'un verrou applicatif fragile), d'où le retrait
  minime (0.5 pt) plutôt qu'une pénalité lourde.

- [x] **(5) Migrations rejouables depuis une base vierge, FK `parentSolutionId` dès le début.**
  **Rejeu réel effectué** (pas une simple lecture) : `DATABASE_URL=…?schema=gan_eval_fresh npx prisma
  migrate deploy` sur un schéma Postgres neuf et vide → les 5 migrations s'appliquent proprement
  dans l'ordre, `« All migrations have been successfully applied. »`, schéma nettoyé après coup
  (`DROP SCHEMA … CASCADE`) pour ne pas polluer la base de dev partagée. La contrainte
  `solutions_parentSolutionId_fkey` est bien présente dans **la toute première** (et unique)
  migration de cette tranche (`20261011110049_slice_3_probleme_choix_point_accord/migration.sql`
  ligne 237), confirmant l'engagement explicite de `generator-state.md` de ne pas répéter l'oubli
  corrigé après coup en tranche 2a pour `Argument.linkedFromArgumentId`.

## 4. Qualité technique (10/10)

- [x] **(4) Tests unitaires sur la logique de seuil/transition, horloge/compteurs injectés.**
  `problemeLifecycle.test.ts` (8 tests, fonctions pures `computeProblemeClosureThreshold`/
  `decideAutoRetainedSolution` avec compteurs injectés), `choixLifecycle.test.ts` (14 tests,
  `isVoteStartDue`/`isVoteDeadlinePassed`/`tallySimpleVotes`/`tallyApprobationVotes` avec horloges
  injectées), `pointAccordLifecycle.test.ts` (7 tests, `isPointAccordEligible` avec tallies
  injectés), `balance.test.ts` (4 tests, dont le test de régression dédié au bug « option vide »).
  Tous passants, lus directement (pas seulement comptés).

- [x] **(3) Aucune régression sur les 179 tests existants.** `npx vitest run` ré-exécuté deux fois
  dans cette session (avant et après le parcours navigateur complet) : **26 fichiers, 270 tests,
  tous verts** les deux fois — 179 (baseline tranches 1/2a, tous les fichiers historiques présents :
  `authService`, `groupService`, `projectService`, `sujetService`, `argumentService`,
  `questionService`, `membership`, `permissions`, `rateLimit`, `crypto`, `env`, `session`,
  `app.cors`, `prismaGroupRepo`, `prismaAuthRepo`, `prismaSlice2a.integration`, `sujetLifecycle`,
  `questionLifecycle`) + 91 nouveaux. Durée ~1.3 s, aucun flake observé.

- [x] **(3) Pas de `any`, codes HTTP typés.** `grep -rn ": any\|<any>\|as any" api/src web/src` →
  **zéro résultat**. Pattern `statusForError` typé (`function statusForError(error: ProblemeError):
  400 | 403 | 404 | 409`) confirmé dans `routes/problemes.ts` et `routes/choix.ts`, utilisé
  systématiquement (13 occurrences dans `routes/problemes.ts` seul) — aucun cast générique `as
  <code>` contournant la vérification de type OpenAPI, exactement le pattern corrigé en tranche 2a
  et explicitement reconduit ici dès le départ. `npx tsc --noEmit` (api) et `npx svelte-check
  --fail-on-warnings` (web, 485 fichiers) : 0 erreur, 0 avertissement.

## 5. Accessibilité et vocabulaire (14.5/15)

- [x] **(4) Vocabulaire non technique, jamais « Dilemme ».** `grep -rni dilemme web/src api/src` →
  une seule occurrence, dans un **commentaire de code** (`web/src/lib/sujetLabels.ts` ligne 35,
  qui documente précisément R-670), jamais dans une chaîne affichée à l'utilisateur. **Vérifié
  aussi en direct** : un nouveau membre a parcouru la page sujet, une page Problème et une page
  Choix du vrai parcours (texte complet du `<body>` inspecté par regex insensible à la casse) →
  aucune occurrence. « Choix à faire » utilisé de façon cohérente partout, y compris dans les
  libellés de statut (`CHOIX_STATUS_LABELS`).

- [x] **(4) Formulaires avec étiquettes visibles, champs obligatoires signalés par du texte.**
  Observé sur toutes les pages visitées (plus d'une douzaine de formulaires au total) : chaque
  champ a un `<label for="...">` associé, avec `(obligatoire)`/`(facultatif)` en texte visible, pas
  seulement un attribut HTML `required` muet — confirmé visuellement sur chaque capture d'écran.

- [x] **(4) Boutons à état avec `aria-pressed` + texte, pas seulement la couleur.** **Vérifié au
  niveau du DOM, pas seulement du texte visible** : avant tout avis, les 3 boutons OUI/NON/JE_NE_SAIS_PAS
  portent `aria-pressed="false"` ; après clic sur OUI, requête DOM directe confirme
  `aria-pressed="true"` **exactement** sur le bouton OUI et `"false"` sur les deux autres. Le CSS
  `button[aria-pressed="true"] { outline: 2px solid … }` ajoute un indice visuel non uniquement
  coloré (cohérent avec le patron déjà validé en tranche 2a, repris ici « dès cette tranche » comme
  annoncé dans `spec.md`).

- [x~] **(2.5/3) Navigation clavier complète sur les nouvelles pages.** Un test de fumée au clavier
  (40 appuis `Tab` consécutifs sur la page sujet) atteint bien des éléments interactifs natifs
  (`<button>`/`<a>`/`<input>`/`<textarea>`) — confirmé par lecture de `document.activeElement`.
  Structurellement, tous les contrôles à état des nouvelles pages (Problème, Choix) sont des
  `<button type="submit">`/`<input type="radio">`/`<input type="checkbox">` natifs dans de vrais
  `<fieldset>`/`<legend>` pour les groupes de vote (vérifié dans le code source
  `sujets/[sujetId]/choix/[choixId]/+page.svelte` lignes 179-221), donc focalisables/activables au
  clavier par construction, sans widget ARIA réinventé. **Écart assumé** : je n'ai pas fait un test
  exhaustif page par page (ordre de tabulation complet, `Enter`/`Espace` sur chaque type de contrôle,
  comportement `Escape` sur les `<details>`) faute de temps dans cette première passe — retrait
  minime (0.5 pt) plutôt qu'une pénalité lourde, étant donné la nature native (donc intrinsèquement
  accessible) de tous les contrôles observés.

---

## Bugs reproductibles

**Aucun bug produit reproductible trouvé.** Les 4 échecs initiaux enregistrés dans mon propre
journal de test (`results.jsonl`) étaient tous des défauts de mon harnais Playwright, pas du
produit, corrigés en cours de route et re-confirmés :

1. Une course de hydratation SvelteKit (un `fill()` juste après une navigation côté client pouvait
   être écrasé par l'hydratation avant d'être soumis) — corrigée en ajoutant une vérification +
   nouvelle tentative de `fill` jusqu'à stabilisation (`fillStable` dans `helpers.js`). Ce n'est pas
   un défaut de l'application (un utilisateur humain, plus lent qu'un script, ne rencontre jamais
   cette fenêtre de course de quelques centaines de millisecondes).
2. Le cooldown légitime de 60 s entre deux demandes de code pour le même e-mail (`RESEND_DELAY_MS`,
   comportement **correct** et volontaire du produit) a fait échouer une tentative de connexion
   répétée trop rapidement dans mes scripts — corrigé en détectant le message « Trop de… » et en
   patientant réellement avant de réessayer.
3. Une erreur de regex dans mon propre script de vérification des tallies Pour/Contre (espaces
   insécables/retours à la ligne du template Svelte non gérés par mon motif) a fait échouer une
   assertion alors que **la valeur affichée était correcte** — confirmé a posteriori par lecture
   visuelle directe de la capture d'écran `29-point-accord-en-cours.png` (« Pour : 5 D'accord / 5 ·
   Contre : 5 D'accord / 5 »).
4. Deux appels API directs vers `POST /sujets/{id}/choix` ont échoué dans mon script parce que
   j'envoyais `option1`/`option2` alors que le contrat attend `options: string[]` — corrigé, et les
   deux tests de permission qui en dépendaient sont repassés au vert.

Aucun de ces quatre points ne concerne le code livré par le générateur.

## Minor Issues (hors score, transparence)

1. **Divergence mineure avec le texte littéral de la spec sur le calcul du camp Pour/Contre** —
   `gan-harness/spec.md` dit « au moment de la réaction », mais
   `api/src/domain/pointAccordService.ts::campTalliesFor` utilise l'avis **courant** du réacteur à
   chaque recalcul, pas un instantané figé à l'instant de la réaction. Concrètement : un membre qui
   réagit D'accord en étant « Pour », puis change son avis général pour « Contre », verra sa
   réaction basculer rétroactivement dans le camp Contre au prochain calcul, jusqu'à validation.
   Non testé par le `generator-state.md` ni documenté comme écart assumé (contrairement aux 4 autres
   écarts honnêtes qui y sont listés). Suggestion : soit documenter explicitement cette
   simplification dans `pointAccordService.ts` (comme c'est déjà fait pour le « un-flagging »), soit
   envisager un instantané du camp au moment de la réaction si une tranche future en a besoin.
2. **Pas de test de concurrence réelle (`Promise.all`) dédié à la tranche 3**, contrairement à la
   tranche 2a qui en avait un pour l'adhésion à un groupe — voir section 3 ci-dessus. Le mécanisme
   SQL (`updateMany` avec clause `WHERE status IN (...)`) rend la protection réelle malgré tout.
3. **Durée de vote par défaut (7 jours) et date de début par défaut (+7 jours) non spécifiées
   ailleurs que dans le code** — écart déjà honnêtement assumé et documenté par le générateur
   (`CHOIX_VOTE_DEFAULT_DURATION_MS` dans `choixLifecycle.ts`), confirmé cohérent en navigateur
   (« Le vote doit démarrer le 18 octobre » affiché 7 jours après la création, le 11 octobre).
4. **Navigation clavier non exhaustivement testée page par page** — voir section 5.

## Ce qui a été fait correctement (points forts de cette passe)

- **Aucun bug produit trouvé sur un parcours de bout en bout complet et réaliste**, y compris sur
  les deux points les plus à risque explicitement signalés par la tâche : la régression potentielle
  du bug « balance à 0 élément » (tranche 2a, corrigé deux fois) et la garde « membre actif »
  manquante sur les actions auteur-only (tranche 2a, leçon explicite) — **les deux sont correctement
  implémentés dès ce premier passage**, sans qu'il faille de seconde itération corrective.
- **La clé étrangère `parentSolutionId` est bien déclarée dans la première migration**, contrairement
  à l'équivalent `Argument.linkedFromArgumentId` de la tranche 2a qui avait dû être corrigé après
  coup — l'engagement du `generator-state.md` est vérifié, pas seulement affirmé.
- **Le verrouillage d'un point d'accord validé fonctionne réellement sous dilution réelle des
  données** (pas seulement en théorie) : 10 nouvelles réactions défavorables insérées après
  validation n'ont strictement aucun effet sur l'affichage du point validé.
- **Les permissions négatives les plus critiques de cette tranche sont toutes vérifiées côté
  serveur** (pas seulement par absence de bouton UI), avec des appels API directs contournant le
  formulaire HTML, exactement la méthode demandée par la tâche.
- **270/270 tests, 0 `any`, 0 erreur `tsc`/`svelte-check`, migrations rejouables depuis une base
  vierge** — tout confirmé par ré-exécution directe dans cette session, pas repris des affirmations
  du `generator-state.md`.

## Suggestions concrètes pour une prochaine itération (si applicable)

1. Documenter explicitement dans `pointAccordService.ts` le choix « avis courant plutôt
   qu'instantané au moment de la réaction » (voir Minor Issue 1), pour que ce ne soit pas découvert
   accidentellement par un futur lecteur comparant au texte de la spec.
2. Si une tranche future ajoute des actions de clôture à plus fort enjeu, envisager un test de
   concurrence `Promise.all` dédié pour `updateChoixStatusIfCurrent`/`updateProblemeStatusIfCurrent`,
   sur le modèle de celui déjà existant pour l'adhésion à un groupe en tranche 2a — pas bloquant ici
   vu la garantie SQL sous-jacente, mais cohérent avec le reste de la base de tests.
3. Un bypass dev-only pour `RESEND_DELAY_MS`/`MAX_EMAILS_PER_HOUR` faciliterait les futures
   évaluations E2E qui réutilisent les deux mêmes comptes sur plusieurs scripts rapprochés (déjà
   suggéré lors de l'évaluation de la tranche 1).

## Screenshots (répertoire scratch de cette session)

33 captures prises aujourd'hui dans `…/scratchpad/pw/shots/`, numérotées `01` à `33` avec des noms
explicites. Points clés : `09`/`10`/`11` (répartition d'avis Problème cachée puis révélée par
utilisateur), `14` (jauge de soutien partagée), `17` (clôture automatique Résolu),
`19` (régression balance 0-élément non reproduite), `22`/`23` (résultats de vote cachés pendant le
vote), `24` (résultats révélés, vote simple), `26` (rejet serveur du vote approbation incompatible),
`28` (égalité → Non déterminé), `29`/`30`/`31`/`32` (cycle complet du point d'accord : En cours →
Validé → figé sous dilution → second point jamais « un-flagged »).

---

## Résumé

**Score : 99/100 — Verdict : PASS** (seuil 85, sections 1 et 2 intégralement cochées).

Les trois points les plus importants de cette évaluation :

1. **Aucun bug produit trouvé.** Un parcours de bout en bout complet (Problème → Solution →
   amélioration → clôture automatique ; Choix 2 options → vote simple ; Choix 3 options → vote par
   approbation ; Point d'accord → détection → validation → verrouillage ; permissions négatives,
   y compris membre suspendu) a été rejoué en navigateur réel avec deux comptes jamais réutilisés,
   sans qu'un seul défaut du code livré n'apparaisse.
2. **Les deux régressions les plus redoutées étaient absentes dès ce premier passage** : le bug de
   balance à 0 élément (corrigé deux fois en tranche 2a) ne s'est pas reproduit, et la garde
   « membre actif » sur `startVote` était bien présente dès le départ (contrairement à l'oubli sur
   4 méthodes en tranche 2a) — testée explicitement avec un membre suspendu tentant de démarrer le
   vote de son propre Choix.
3. **Les deux seuls demi-points retirés sont des limites méthodologiques de cette évaluation**
   (pas de test de concurrence `Promise.all` dédié rejoué, navigation clavier non exhaustivement
   parcourue page par page), pas des défauts observés du produit.
