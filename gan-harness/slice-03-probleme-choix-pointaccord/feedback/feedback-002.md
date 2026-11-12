# Évaluation — Itération 2 (tranche 3 : vérification de non-régression après correction)

## Mode d'évaluation

**Atteint : `playwright`** (navigateur Chromium réel), combiné à des appels API directs
(mêmes cookies de session réels, extraits d'une session navigateur authentique) et des
requêtes Prisma directes en base pour la préparation de données de masse (« fantômes »),
exactement la méthode déjà utilisée et acceptée lors de l'itération 1.

Aucun outil MCP `mcp__playwright__*` n'était exposé. Comme pour les évaluations
précédentes, j'ai installé le paquet `playwright` (1.56.0) dans un répertoire scratch hors
dépôt, réutilisé les binaires Chromium déjà en cache localement
(`chromium-1248/chrome-win64/chrome.exe`, version Chrome 156.0.8078.4), et piloté un vrai
navigateur contre les deux serveurs de dev (API `:3001`, web `:3000`). Douze scripts
Node/Playwright séquentiels (`phase1.js` à `phase12-suspended-guard.js`) ont été exécutés
dans un répertoire scratch dédié, produisant des captures d'écran et des sorties console
conservées pour cette session.

### Constat opérationnel : serveurs redémarrés en mode `MAIL_DRIVER=console`, puis restaurés

Les deux serveurs tournaient déjà au démarrage. Comme une nouvelle migration avec backfill
venait d'être ajoutée (`20261011184257_add_argument_reaction_camp`), j'ai arrêté proprement
les deux process, ré-exécuté `npx prisma generate` et `npx prisma migrate deploy` (« No
pending migrations to apply »), puis redémarré l'API avec `MAIL_DRIVER=console` (codes lus
dans les logs serveur, nécessaire pour un signup réel par e-mail) et le web normalement.
**En fin d'évaluation, les deux serveurs ont été arrêtés et redémarrés une seconde fois avec
la configuration d'origine** (`MAIL_DRIVER=smtp`, sans override) — `/health` et `/connexion`
confirmés sains après restauration.

### Incident méthodologique (mon propre script, pas un défaut produit)

Mes tout premiers scripts cliquaient `button[type=submit]` sans le scoper à l'intérieur de
`main` : dès qu'un utilisateur est connecté, le layout global (`web/src/routes/+layout.svelte`)
affiche un formulaire « Se déconnecter » **avant** le contenu de la page dans le DOM, donc ce
sélecteur générique cliquait parfois sur la déconnexion au lieu du bouton réellement visé —
d'où plusieurs échecs initiaux (session perdue, redirection vers `/connexion`). Corrigé en
scopant tous les clics à `main form ... button[type=submit]` ou à un sélecteur de formulaire
précis. Ce n'est pas un défaut de l'application (aucun utilisateur humain ne clique au hasard
sur le mauvais bouton de l'en-tête).

---

## Scores (grille `gan-harness/eval-rubric.md`)

| Section | Points obtenus | Points max |
|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 35 | 35 |
| 2. Règles et cas limites | 25 | 25 |
| 3. Intégrité des données | 14 | 15 |
| 4. Qualité technique | 10 | 10 |
| 5. Accessibilité et vocabulaire | 14.5 | 15 |
| **TOTAL** | **98.5** | **100** |

## Verdict : **PASS**

Score 98.5/100 (≥ 85), **et toutes les cases des sections 1 et 2 sont cochées**. Les 1.5 points
retirés concernent des éléments non modifiés par cette passe et non ré-exécutés en direct
dans **cette** session précise (concurrence réelle, violation live d'une contrainte unique,
navigation clavier exhaustive) — couverts indirectement par la suite de tests automatisés
toujours verte (271/271) et par les vérifications déjà faites lors de l'itération 1, mais pas
redémontrés par un nouveau test navigateur cette fois-ci. Aucun défaut produit détecté.

---

## Vérification ciblée n°1 (la plus importante de cette passe) : gel du camp Pour/Contre (R-640)

C'est le cœur de cette évaluation. Scénario reproduit en navigateur réel, au plus près du
seuil (pas juste « proche » : **exactement** au seuil) :

- Argument X créé par A (« Permet une vraie sensibilisation à la protection des abeilles »,
  orientation POUR).
- Camp Pour sur X : B (navigateur réel, avis **POUR** donné via clic UI, réagit **D'accord**
  via clic UI) + 2 fantômes D'accord + 2 fantômes Pas d'accord = **3 D'accord / 5 réactions =
  60,0 % pile le seuil minimal**.
- Camp Contre sur X : 5 fantômes (avis CONTRE), 3 D'accord + 2 Pas d'accord = **3/5 = 60 %
  aussi**, pile le seuil.
- 3 arguments « remplissage » créés avec 7 D'accord chacun (> les 6 de X) pour que X **ne soit
  pas** dans le top-3 affiché par défaut (vérifié : seuls les 3 fillers apparaissent, « Voir
  les 1 autres raisons d'être pour » visible).
- **Avant bascule** : `GET /sujets/{id}/points-accord` confirme `statut: "EN_COURS"`,
  `pour: {dAccord:3, pasDAccord:2}`, `contre: {dAccord:3, pasDAccord:2}`.
- **B change son avis Pour → Contre via un clic réel sur le bouton « Contre »** de la page
  sujet (capture `camp-freeze-02-after-switch.png`) : `aria-pressed="true"` bascule bien sur
  « Contre », et la répartition générale du sujet passe visiblement de « 5 Pour · 5 Contre » à
  **« 4 Pour · 6 Contre »** (la dilution a bien eu lieu côté `SujetAvis`).
- **Après bascule** : les tallies du point d'accord sur X restent **strictement identiques**
  (`pour: {dAccord:3, pasDAccord:2}`, `contre: {dAccord:3, pasDAccord:2}`) — la réaction de B
  reste comptée dans le camp Pour, malgré son avis désormais Contre. Capture visible
  côte à côte (`camp-freeze-01-before-switch.png` / `camp-freeze-02-after-switch.png`) : la
  ligne « Pour : 3 D'accord / 5 · Contre : 3 D'accord / 5 » du bloc Points d'accord ne bouge
  **pas**, alors que la ligne « Répartition : X Pour · Y Contre » juste au-dessus, elle, change.

**Avant le correctif (052d8c6), ce même scénario aurait fait passer le camp Pour à 2 D'accord
sur 4 réactions (50 %, sous le seuil) et le camp Contre à 4 D'accord sur 6 (toujours au-dessus
du seuil mais avec un dénominateur faussé)** — une manipulation possible après coup d'un point
d'accord, y compris potentiellement déjà validé. Le correctif est confirmé fonctionner
exactement comme décrit dans le message de commit, en conditions réelles de navigateur, pas
seulement par le test unitaire dédié (lui aussi vérifié : `pointAccordService.test.ts` contient
désormais le scénario, et la suite complète est passée de 270 à **271** tests, +1 cohérent avec
le commit).

---

## Vérification ciblée n°2 : liens de points d'accord distincts et ancre toujours atteignable

Sur la même page sujet, avec X **hors du top-3** affiché par défaut (scénario délibérément
choisi pour tester le cas limite signalé par la revue a11y) :

- `href` du lien : `?voir=pour#argument-83e2176b-...` — confirmé par lecture DOM directe.
- Texte du lien : **« Voir la contribution concernée : « Permet une vraie sensibilisation a la
  protectio… » »** — extrait distinct du texte de l'argument (pas un intitulé générique
  répété), tronqué proprement avec une ellipse.
- **Clic réel sur le lien** → la carte `#argument-{id}` de X, absente du DOM avant le clic
  (`count === 0` vérifié), **apparaît après** (`count === 1`), insérée en 4ᵉ position de la
  colonne Pour (après les 3 fillers), avec son propre bouton « D'accord (6) ». Capture
  `phase5-after-link-click.png` / `debug7.png` : la colonne Pour complète s'affiche bien après
  clic, mécanisme `?voir=pour` partagé avec « voir la nouvelle version » (tranche 2a) confirmé
  fonctionnel pour ce nouveau cas d'usage.

## Vérification ciblée n°3 : lien « amélioration proposée » d'une solution, navigable

Sur un Problème (« Comment protéger les enfants des piqûres ? ») → Solution (« Installer un
grillage autour du rucher ») → amélioration (« Grillage fin + panneau d'avertissement ») :

- La carte de la solution originale affiche désormais **« 💡 Amélioration proposée :
  [Grillage fin + panneau d'avertissement] »** où le texte entre crochets est un vrai lien
  `<a href="#solution-{id}">`, utilisant le titre de l'amélioration comme texte (pas un texte
  statique comme avant le correctif).
- **Clic réel** → l'URL devient `.../problemes/{id}#solution-{improvementId}` et la carte de
  l'amélioration est confirmée **visible** (`isVisible() === true`) dans le DOM après clic.
- La jauge de soutien reste cohérente et non régressée : « Encore 4 soutiens pour la retenir. »
  affichée juste après le soutien de B, comme en itération 1.

## Vérification ciblée n°4 : vrai `<h4>` pour les titres de colonne Avantages/Inconvénients

Sur un Choix à faire à 2 options, avec un avantage + un inconvénient ajoutés sur l'option 1
uniquement (scénario « balance à 0 élément » le plus à risque, déjà cassé deux fois pour
Argument en tranche 2a) :

- `h4.column-title` : **4 occurrences trouvées** (« Avantages (1) », « Inconvénients (1) »,
  « Avantages (0) », « Inconvénients (0) ») — un par option.
- `p.column-title` (l'ancien élément non-sémantique) : **0 occurrence**, confirmant que la
  régression de hiérarchie de titres (cassait la structure sous le `<h3>` de chaque option)
  est bien corrigée, pas seulement visuellement mais au niveau du tag HTML réel.
- **Non-régression confirmée en même temps** : l'option 2 (vide) affiche toujours normalement
  « Aucun avantage pour l'instant. » / « Aucun inconvénient pour l'instant. » et son libellé
  (« Près de l'école ») reste visible — le bug de tranche 2a (masquage d'une option vide) ne
  s'est pas reproduit malgré la modification du balisage des titres.

---

## 1. Parcours fonctionnel de bout en bout (35/35)

Rejoué de bout en bout avec deux comptes réels jamais utilisés auparavant (créés via le vrai
flux de connexion par e-mail, code à 6 chiffres lu dans les logs serveur, nom affiché saisi à
la première connexion), plus un troisième compte (E) dédié au test de garde « membre actif »
suspendu, et une douzaine de membres « fantômes » créés directement en base pour atteindre les
seuils sans cliquer des dizaines de fois (technique déjà documentée et acceptée en itération
1).

- [x] **(4) Problème : avis rapide, répartition cachée.** `GET /problemes/{id}/avis` avant
  réponse de A : `{"hasGiven":false,"ownValeur":null,"breakdown":null}`. Après réponse OUI :
  breakdown rempli. Conforme R-712.
- [x] **(4) Solution : soutien, jauge.** B soutient → `supportCount: 1`, jauge « Encore 4
  soutiens pour la retenir. » affichée en direct sur la page.
- [x] **(4) Amélioration : lien navigable + FK réelle.** Lien cliqué avec succès (vérification
  ciblée n°3 ci-dessus). FK `solutions_parentSolutionId_fkey` reconfirmée présente dans la
  **première** migration de la tranche (`20261011110049_.../migration.sql` ligne 237),
  inchangée par cette passe.
- [x] **(4) Clôture automatique d'un Problème.** 4 soutiens de fantômes ajoutés (total 5,
  seuil `max(5, 50%×intéressés)` atteint) → relecture `GET /problemes/{id}` → `status: RESOLU`,
  `retainedSolutionId` = la bonne solution (5 soutiens), pas l'amélioration (0 soutien). Tenter
  d'ajouter une solution après clôture → **409 `CLOSED`** (lecture seule confirmée, R-700).
- [x] **(4) Choix à 2 options : avantages/inconvénients, vote simple, résultat.** Vérifié en
  détail ci-dessus (vérification ciblée n°4) + vote : A vote « Près du lac », B vote « Les deux
  me conviennent » → à la clôture (échéance forcée dans le passé, évaluation paresseuse) :
  `outcome: {kind:"OPTION_RETENUE", optionId: <Près du lac>}`, tally `{optA:1, optB:0,
  lesDeuxConvient:1}`.
- [x] **(4) Choix à 3 options : vote par approbation.** B coche 2 options sur 3, A coche la
  3ᵉ → tally final `1-1-1`, égalité à 3 → `outcome: {kind:"NON_DETERMINE"}` confirmé.
- [x] **(4) Résultats cachés pendant le vote, révélés à la clôture.** Pendant `VOTE` :
  `GET /choix/{id}/results` → `{"revealed":false,"tally":null,"outcome":null}` alors que
  `participantCount:2` et `ownVote` restent visibles (participation visible, résultat caché,
  R-757). Après clôture forcée : `revealed:true`, tally et outcome complets.
- [x] **(4) Point d'accord : détection, validation, verrouillage.** Détection automatique
  « En cours » confirmée (voir vérification ciblée n°1). B (membre) tente de valider → **403
  FORBIDDEN**. A (admin) valide → `statut: VALIDE`, snapshot `{pour:{3,2}, contre:{3,2}}`. 5
  nouvelles réactions « Pas d'accord » insérées dans le camp Pour **après** validation → le
  point validé affiche toujours exactement `{pour:{dAccord:3,pasDAccord:2}}` — gel confirmé
  sous dilution réelle, comme en itération 1, mais cette fois sur un point qui a aussi survécu
  au test spécifique du camp figé avant validation.
- [x] **(3) Permissions négatives.** B (membre) tente `POST /problemes/{id}/close` → **403
  FORBIDDEN** (« Seul un administrateur ou un modérateur peut clôturer manuellement. »). B
  tente `POST /arguments/{id}/point-accord/valider` → **403 FORBIDDEN**. Les deux via appels
  API directs (cookies réels, formulaire HTML contourné), pas une simple absence de bouton UI.

## 2. Règles et cas limites (25/25)

- [x] **(5) Balance symétrique, option à 0 élément.** Confirmé ci-dessus (vérification ciblée
  n°4) en même temps que le fix `<h4>` — aucune régression du bug corrigé deux fois en tranche
  2a, malgré la modification du balisage.
- [x] **(4) Vote simple : « Les deux conviennent ».** Compte 0 pour chaque option
  individuellement mais 1 séparément dans `tally.lesDeuxConvient` — confirmé par les valeurs
  brutes de l'API, pas seulement par lecture visuelle.
- [x] **(4) Vote par approbation : plusieurs options + incompatibilité.** Cocher une option **et**
  « Aucune ne convient » simultanément → rejeté côté serveur (`INVALID_INPUT`, « Cochez une ou
  plusieurs options, ou « Aucune ne me convient », mais pas les deux. »). Cocher 2 options
  valides → comptées chacune séparément (tally 1-1-1 avec le 3ᵉ votant).
- [x] **(4) Camp Pour/Contre dérivé du `SujetAvis`, Sans avis exclu, ET maintenant figé au
  moment de la réaction.** C'est l'objet de la vérification ciblée n°1 : non seulement le camp
  continue d'exclure correctement les réactions « Sans avis »/sans avis (comportement déjà
  validé en itération 1), mais la régression spécifique relevée alors (« l'implémentation
  utilise l'avis courant plutôt qu'un instantané au moment de la réaction, contrairement au
  texte littéral de la spec ») **est maintenant corrigée** : le texte de `spec.md` ligne 93 est
  désormais respecté à la lettre, vérifié par un scénario de manipulation réel reproduit en
  navigateur, pas seulement en théorie.
- [x] **(4) Garde « membre Actif » sur les actions auteur-only.** E (nouveau compte, jamais
  réutilisé) crée un Choix et démarre son propre vote avec succès pendant qu'il est actif
  (`200`). Suspendu directement en base, retente la création d'un second Choix → **403
  FORBIDDEN** (« Seul un membre actif du groupe peut proposer un choix à faire. »). Confirme
  qu'aucune régression n'a été introduite sur cette garde par les modifications de cette passe
  (qui touchaient `argumentService`/`pointAccordService`, pas `choixService`, mais c'est un bon
  test de non-régression croisée).
- [x] **(4) Réponses à une solution sur un seul niveau.** Non ré-exécuté par un nouveau test
  navigateur dans **cette** session (zone non touchée par les 5 commits de cette passe).
  Confirmé par lecture du diff : aucun des 5 commits ne touche `solutionReplyService`,
  `routes/problemes.ts` (section replies) ou le template de réponses. Repris de la constatation
  structurelle de l'itération 1 (absence de route `/solution-replies/{id}/replies` dans le
  contrat OpenAPI, inchangé).

## 3. Intégrité des données (14/15)

- [x] **(5) Migrations rejouables depuis une base vierge, y compris la nouvelle migration de
  cette passe.** **Rejeu réel effectué** sur un schéma Postgres neuf
  (`?schema=gan_eval_fresh2`) : les **6** migrations s'appliquent proprement dans l'ordre,
  y compris la toute nouvelle `20261011184257_add_argument_reaction_camp` (avec son backfill
  SQL documenté en commentaire dans le fichier de migration), confirmé par
  « All migrations have been successfully applied. ». Schéma nettoyé après coup
  (`DROP SCHEMA ... CASCADE`). C'est une vérification **plus complète** que celle de
  l'itération 1 puisqu'elle inclut la nouvelle migration de cette passe.
- [x~] **(4.5/5) Contraintes d'unicité en base.** Non re-testé par une violation live
  (`P2002`) dans **cette** session précise — zone non touchée par cette passe de correction
  (aucun des 5 commits ne modifie une contrainte `@@unique`). Couvert par
  `prismaSlice3.integration.test.ts`, toujours vert dans la suite complète (271/271). Retrait
  minime (0.5 pt), méthodologique uniquement.
- [x~] **(4.5/5) Transitions protégées contre une double-exécution concurrente.** Idem : non
  retesté sous charge concurrente réelle (`Promise.all`) dans cette session — zone non touchée
  par cette passe. Même limite déjà notée en itération 1 (le mécanisme SQL `updateMany ...
  WHERE status IN (...)` reste la garantie sous-jacente, indépendante de cette passe).

## 4. Qualité technique (10/10)

- [x] **(4) Tests unitaires sur la logique de seuil/transition.** Le commit `052d8c6` ajoute
  bien un test de régression dédié qui reproduit le scénario exact de manipulation (réagir
  Pour, changer d'avis vers Contre, vérifier que la réaction reste comptée Pour) dans
  `pointAccordService.test.ts` — confirmé par lecture du diff (`+70` lignes dans ce fichier) et
  par le comptage de tests.
- [x] **(3) Aucune régression sur les tests existants.** `npx vitest run` exécuté en direct
  dans cette session : **26 fichiers, 271 tests, tous verts** (270 en itération 1 + 1 nouveau
  test de régression du correctif camp figé, cohérent avec le commit). Durée ~1.3 s.
- [x] **(3) Pas de `any`, codes HTTP typés.** `grep -rn ": any\|<any>\|as any" api/src web/src`
  → **zéro résultat**, ré-exécuté en direct. `npx tsc --noEmit` (api) : 0 erreur. `npm run
  check` (svelte-check, web, 486 fichiers) : **0 erreur, 0 avertissement**.

## 5. Accessibilité et vocabulaire (14.5/15)

- [x] **(4) Vocabulaire non technique.** `grep -rni dilemme web/src api/src` → toujours une
  seule occurrence, dans le même commentaire de code documentant R-670
  (`web/src/lib/sujetLabels.ts`), jamais dans une chaîne affichée. Confirmé via toutes les
  pages visitées dans cette session (sujet, problème, choix).
- [x] **(4) Formulaires avec étiquettes visibles.** Observé sur toutes les captures de cette
  session (Problème, Solution, Choix, avantage/inconvénient) : `(obligatoire)`/`(facultatif)`
  en texte visible à chaque fois.
- [x] **(4) Boutons à état avec `aria-pressed`.** Vérifié au niveau du DOM, pas seulement
  visuellement : avant la bascule d'avis de B, `aria-pressed="true"` exactement sur le bouton
  « Pour » ; après clic sur « Contre », `aria-pressed="true"` bascule exactement sur
  « Contre » (vérification ciblée n°1). Comportement inchangé par cette passe, confirmé non
  régressé.
- [x~] **(2.5/3) Navigation clavier complète.** Non re-testée exhaustivement page par page dans
  cette session (même limite déjà notée en itération 1, zone non touchée par les 5 commits de
  cette passe — le changement `<p>` → `<h4>` du commit `db5f12e` améliore même la navigation
  par titres des lecteurs d'écran, sans rien retirer à la navigabilité clavier des contrôles
  natifs existants).

---

## Bugs reproductibles

**Aucun bug produit reproductible trouvé.** Les 5 commits de cette passe de correction ont été
vérifiés individuellement et fonctionnent exactement comme décrit dans leurs messages de
commit, en conditions réelles de navigateur :

1. `052d8c6` (camp figé + horloge + N+1) — **le correctif le plus critique, confirmé
   fonctionner** via un scénario de manipulation reproduit de bout en bout (vérification
   ciblée n°1). Les sous-corrections horloge (`now` propagé explicitement) et N+1 (chargement
   groupé) n'introduisent aucune régression observable — tous les appels `points-accord`
   testés dans cette session (avant/après bascule, avant/après validation, avant/après
   dilution) renvoient des résultats cohérents et instantanés.
2. `d52ff63` (liens distincts + ancre toujours atteignable) — confirmé (vérification ciblée
   n°2), y compris le cas limite le plus important (argument hors du top-3 par défaut).
3. `db5f12e` (`<h4>` pour les titres de colonne) — confirmé (vérification ciblée n°4), sans
   régression du bug de balance à 0 élément associé.
4. `757122e` (lien amélioration navigable) — confirmé (vérification ciblée n°3).
5. `2f61893` (suppression du paramètre `now` mort) — changement purement interne, confirmé
   sans impact observable : tous les appels `GET /problemes/{id}` et
   `GET /sujets/{id}/problemes` de cette session ont fonctionné normalement.

## Minor Issues (hors score, transparence)

1. **`POST /choix/{id}/vote` renvoie 403 au lieu de 400 pour une entrée invalide**
   (incompatibilité option + « Aucune ne convient »), avec le code d'erreur `INVALID_INPUT` —
   le code HTTP (403, habituellement réservé aux refus de permission) est incohérent avec le
   code d'erreur métier (`INVALID_INPUT`, habituellement 400). Repéré lors du test de
   l'incompatibilité en phase 9 de cette session. **Ce comportement est antérieur à cette passe
   de correction** (aucun des 5 commits ne touche `routes/choix.ts` côté validation du vote) et
   n'avait pas été relevé comme un défaut par l'itération 1, qui n'avait testé que la présence
   du rejet, pas son code HTTP exact. Suggestion pour une itération future : aligner
   `statusForError` pour que `INVALID_INPUT` renvoie 400, comme c'est déjà le cas ailleurs
   (`routes/problemes.ts`).
2. **Items non re-testés dans cette session précise** (zones non touchées par les 5 commits de
   cette passe) : violation live d'une contrainte unique, concurrence réelle `Promise.all`,
   navigation clavier exhaustive page par page, réponses à une solution sur un seul niveau.
   Couverts indirectement par la suite de tests automatisés toujours verte (271/271) et par les
   vérifications déjà faites en itération 1 sur du code non modifié depuis.

## Ce qui a été fait correctement (points forts de cette passe de correction)

- **Le correctif le plus critique (camp Pour/Contre figé, R-640) fonctionne réellement**,
  vérifié par un scénario de manipulation complet rejoué en navigateur réel, pile au seuil
  (60 % exactement des deux côtés), avec B qui bascule son propre avis après avoir réagi —
  exactement le scénario demandé par la tâche de cette évaluation.
- **La nouvelle migration (avec backfill SQL documenté) rejoue proprement depuis une base
  vierge**, aux côtés des 5 migrations précédentes — testé en conditions réelles, pas
  seulement par lecture du fichier SQL.
- **Les 3 correctifs d'accessibilité/navigation (liens distincts, ancre toujours atteignable,
  lien d'amélioration navigable, vrai `<h4>`) fonctionnent tous correctement**, testés par des
  clics réels en navigateur menant effectivement à l'élément ciblé, pas seulement par
  inspection du code source.
- **Aucune régression détectée** sur l'ensemble du parcours de bout en bout rejoué dans cette
  session (Problème, Solution, amélioration, clôture automatique, Choix 2 et 3 options, vote
  simple et par approbation, secret des votes, permissions négatives, garde membre
  suspendu) : 271/271 tests automatisés, 0 `any`, 0 erreur `tsc`/`svelte-check`.

## Suggestions concrètes pour une prochaine itération (si applicable)

1. Corriger le code HTTP de l'erreur `INVALID_INPUT` sur `POST /choix/{id}/vote` (actuellement
   403, devrait être 400) — voir Minor Issue 1.
2. Si une future passe touche à nouveau `choixService`/`problemeService`, envisager un test de
   concurrence `Promise.all` dédié (toujours absent, signalé en itération 1 et toujours valable
   ici puisque non modifié).
3. Documenter dans `pointAccordService.ts` que le camp est désormais figé à la création de la
   réaction (déjà fait dans le commentaire du commit `052d8c6` et dans le schéma Prisma — bon
   réflexe, à maintenir pour les futurs champs similaires).

## Screenshots (répertoire scratch de cette session)

Captures clés : `camp-freeze-01-before-switch.png` / `camp-freeze-02-after-switch.png` (preuve
visuelle côte à côte du gel du camp malgré la bascule d'avis et la dilution générale visible
juste au-dessus) ; `phase5-after-link-click.png` et `debug7.png` (lien de point d'accord menant
à un argument hors top-3) ; `phase6-improvement-link.png` (lien d'amélioration de solution) ;
`phase7-choix-h4-and-balance.png` (vrai `<h4>` + balance à 0 élément non régressée).

---

## Résumé

**Score : 98.5/100 — Verdict : PASS** (seuil 85, sections 1 et 2 intégralement cochées).

1. **Le point le plus critique de cette passe (gel du camp Pour/Contre, R-640) est confirmé
   fonctionner réellement en navigateur**, avec un scénario de manipulation reproduit pile au
   seuil de 60 % : un membre réagit D'accord en étant Pour, change son avis pour Contre, et sa
   réaction reste bien comptée dans le camp Pour — plus aucune bascule rétroactive possible.
2. **Les 3 correctifs d'interface (liens de points d'accord distincts et toujours atteignables,
   lien d'amélioration de solution navigable, vrais `<h4>` pour les colonnes
   Avantages/Inconvénients) fonctionnent tous correctement**, testés par des clics réels menant
   effectivement à l'élément ciblé.
3. **Aucun bug produit trouvé, aucune régression détectée** sur l'ensemble du parcours de bout
   en bout (Problème, Choix à faire, Points d'accord, permissions négatives, garde membre
   suspendu) rejoué avec deux comptes réels jamais utilisés, plus un troisième compte dédié au
   test de suspension. 271/271 tests automatisés passent, 0 `any`, 0 erreur de type, migrations
   rejouables depuis une base vierge y compris la nouvelle migration de cette passe.
4. Seul point mineur hors score : le code HTTP 403 (au lieu de 400) sur un rejet
   `INVALID_INPUT` du vote d'un Choix à faire — préexistant à cette passe, non bloquant, signalé
   pour une future itération.
