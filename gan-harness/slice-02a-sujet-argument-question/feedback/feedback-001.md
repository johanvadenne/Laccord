# Évaluation — Itération 1 (tranche 2a)

## Mode d'évaluation

**Réalisé : `playwright`** (navigateur réel, Chromium 1243 déjà présent sur la machine,
piloté via le paquet `playwright` installé dans un répertoire scratch —
les outils MCP Playwright n'étaient pas exposés dans cette session, donc un
script Node/Playwright a été écrit et exécuté directement en Bash pour obtenir
une vraie interaction navigateur, conformément au mode de repli documenté).
Tous les parcours ci-dessous ont été exécutés contre les serveurs de dev
réels (`api` :3001, `web` :3000) et la base Postgres locale (`laccord_dev`),
avec trois comptes réels créés via le vrai flux e-mail (code à 6 chiffres lu
dans les logs API après bascule temporaire `MAIL_DRIVER=console`, remis à
`smtp` à la fin — configuration restaurée, serveurs redémarrés sains).
29 captures d'écran ont été prises tout au long du parcours.

## Scores

| Critère | Score | Poids | Pondéré |
|---|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 35/35 | — | 35 |
| 2. Règles et permissions | 19/25 | — | 19 |
| 3. Intégrité des données | 15/15 | — | 15 |
| 4. Qualité technique | 10/10 | — | 10 |
| 5. Accessibilité et vocabulaire | 15/15 | — | 15 |
| **TOTAL** | | | **94/100** |

## Verdict : **FAIL** (malgré un score de 94/100, seuil 85)

Le score global dépasse largement le seuil de 85, mais le critère d'arrêt de
la boucle est explicite : *« Passage : score ≥ 85 ET aucune case non cochée
dans les sections 1 et 2 »*. La section 1 est intégralement validée, mais la
section 2 contient une case clairement en échec (2.2) et une case
partiellement en échec (2.3) — détaillées ci-dessous avec preuves
reproductibles. Le parcours et les permissions sont donc non-négociables au
sens de la grille : **FAIL**.

---

## Section 1 — Parcours fonctionnel de bout en bout (35/35)

- [x] (4) Admin crée un Projet ; Membre ne peut pas — confirmé UI (message
  « Seul un administrateur ou un modérateur actif... ») **et** API directe
  (`POST /groups/{id}/projects` avec session Membre → `403 FORBIDDEN`).
- [x] (4) Membre propose un Sujet → « En attente de validation », visible
  seulement auteur/admin/modo — confirmé : un 3e compte (Membre C, ni auteur
  ni admin) reçoit le message d'erreur en UI **et** `403` sur
  `GET /sujets/{id}` en API directe. L'admin voit correctement la page.
- [x] (4) Validation → « Proposé » ; refus exige un motif — confirmé.
  Testé aussi le contournement : suppression de l'attribut HTML `required`
  sur le champ motif puis soumission → le serveur rejette quand même avec
  « Le motif de refus est obligatoire. » (validation serveur réelle, pas
  seulement HTML5).
- [x] (4) Admin ouvre le vote d'intérêt → « Faut-il en discuter ? » ; Membre
  ne peut pas — UI : aucun bouton visible pour le Membre. API directe :
  `POST /sujets/{id}/open-vote-interet` avec session Membre → `403`.
- [x] (4) Vote d'intérêt : répartition cachée, participation visible, vote
  modifiable — confirmé : le texte reste « La répartition Oui/Non restera
  cachée jusqu'à la fin du vote » après 1 puis 2 votes, le compteur de
  participants progresse (0→1→2), et un membre a voté Non puis changé pour
  Oui avec succès (bouton affichant « (votre réponse actuelle) »).
- [x] (5) Transition `VOTE_INTERET → DEBAT`/`PAS_RETENU` — vérifiée **en
  conditions réelles** : échéance `voteInteretDeadlineAt` forcée dans le
  passé directement via Prisma contre la base Postgres réelle, puis un
  simple `GET` (chargement de la page sujet) a déclenché la transition et
  l'a **persistée en base** (`status` relu directement en base = `DEBAT`,
  `debatOuvertAt`/`debatDeadlineAt` correctement posés). De plus,
  `npx vitest run` exécuté deux fois (159/159 tests passés à chaque fois,
  y compris `sujetLifecycle.test.ts` avec couverture explicite du cas
  `PAS_RETENU` : participation insuffisante, majorité Non, égalité stricte,
  zéro membre actif).
- [x] (5) Argument : création Pour/Contre, réaction D'accord **et**
  Pas d'accord (les deux testées séparément via API), réponse, verrouillage
  après 1re réaction/réponse confirmé par un `PATCH` renvoyant
  `409 LOCKED` avec message explicite.
- [x] (5) Question : création, réponse, soutien, réponse retenue par
  l'auteur → statut « Répondue », bandeau de clôture affiché, formulaire de
  réponse disparu (lecture seule réelle), et tentative de réponse après
  clôture → `409 CLOSED` confirmé en API directe (idem pour une tentative de
  soutien après clôture).

## Section 2 — Règles et permissions (19/25)

- [x] (5) Avis général : répartition cachée avant d'avoir donné son propre
  avis (« Donnez votre avis pour voir la répartition »), puis visible après
  (« Répartition : 0 Pour · 1 Contre · 0 Sans avis. ») — confirmé en direct
  sur le même compte, avant/après.

- [ ] **(0/4) Balance Pour/Contre : même nombre affiché de chaque côté — EN
  ÉCHEC, reproductible.** La grille exige explicitement (et `spec.md`
  également, R-650/651) que le même nombre de contributions soit affiché de
  chaque côté au départ. J'ai créé volontairement 4 raisons « Pour » et 1
  raison « Contre » sur le même sujet, puis interrogé
  `GET /sujets/{id}/balance` : résultat `pour.shown.length = 3` et
  `contre.shown.length = 1` (confirmé aussi côté rendu HTML : en-tête
  « Pour (4) » avec 3 cartes + lien « Voir les 1 autres », en-tête
  « Contre (1) » avec 1 seule carte, aucun lien « voir plus »). L'algorithme
  (`argumentService.ts`, fonction `getBalance`/`buildSide`) tronque
  **chaque côté indépendamment** à `BALANCE_SIDE_PREVIEW_COUNT` (3), sans
  jamais tenir compte du nombre réellement disponible de l'autre côté. Dès
  que les deux côtés n'ont pas chacun ≥ 3 éléments, les nombres affichés
  divergent — exactement le cas que la règle est censée éviter. **Capture
  d'écran** : `23-balance-asymetrique.png`.
  → **Comment corriger** : calculer `previewCount = Math.min(3, pourTotal, contreTotal)`
  (ou au minimum `Math.min(3, side.length)` appliqué de façon symétrique aux
  deux côtés à partir du plus petit total) avant de trancher chaque côté,
  plutôt que `side.slice(0, 3)` appliqué indépendamment par camp.

- [ ] **(2/4) Argument modifiable uniquement avant réaction/réponse ;
  précision crée un nouvel argument lié — PARTIELLEMENT satisfait.** Le
  verrouillage après 1re réaction/réponse fonctionne parfaitement (`409`
  confirmé). La précision crée bien un nouvel argument avec
  `linkedFromArgumentId` pointant vers l'original (`201`, champ correct).
  **Mais** `spec.md` (R-658) exige explicitement : *« l'original affiche un
  marqueur "précisé par" (texte à exposer côté API) »*. Test : après avoir
  verrouillé un argument puis créé une précision dessus, j'ai relu
  l'argument ORIGINAL via `GET /sujets/{id}/arguments?orientation=...` — sa
  réponse JSON ne contient **aucun champ** indiquant qu'une précision
  existe (pas de `precisedByArgumentId`, pas de flag équivalent ; seul le
  champ `linkedFromArgumentId` existe, mais uniquement côté *nouvel*
  argument, jamais côté original). Confirmé aussi côté rendu : le mot
  « précisé » n'apparaît nulle part dans le texte de la page après
  rechargement. Un lecteur de la page ne peut donc jamais savoir qu'une
  précision existe pour une contribution verrouillée en consultant
  l'original — seule la nouvelle contribution se signale elle-même
  (« Précision d'une contribution précédente »), ce qui est insuffisant si
  on ne scanne pas par ordre de soutien.
  → **Comment corriger** : exposer un champ (p. ex. `precisedByArgumentId`
  ou `hasPrecision: boolean`) sur la réponse de l'argument original — soit
  calculé à la volée dans `toArgumentResponse`/`withCounts` en cherchant les
  arguments dont `linkedFromArgumentId` pointe vers lui, soit dénormalisé en
  base — puis afficher un texte dédié côté web sur la carte de l'original.

- [x] (4) Retrait : suppression si aucune réaction (`{deleted:true}`
  confirmé, argument disparu), conservation avec texte masqué si réactions
  existantes (`{deleted:false}`, marqueur « Retiré par son auteur » affiché,
  texte original absent du rendu HTML après coup — confirmé par recherche
  textuelle dans la page). Capture : `25-argument-retire-masque.png`.

- [x] (4) Clôture automatique d'une Question par seuil de soutien — testée
  **en conditions réelles**, pas seulement unitairement : 3 comptes
  distincts ont soutenu la même réponse (seuil minimum absolu = 3 atteint),
  puis un simple `GET /questions/{id}` a déclenché la résolution paresseuse
  et persisté `status = REPONDUE` avec le bon `retainedResponseId`, sans
  aucune action explicite de l'auteur. Bandeau de clôture affiché
  correctement côté web. Capture : `29-question-cloture-automatique.png`.

- [x] (4) Permissions négatives côté serveur — les **trois** actions citées
  par la grille testées directement en API avec la session d'un Membre
  simple (pas seulement absence de bouton en UI) :
  - `POST /groups/{id}/projects` → `403`
  - `POST /sujets/{id}/validate` (y compris en tant qu'**auteur** du sujet,
    donc pas seulement un tiers quelconque) → `403`, message
    « Seul un administrateur ou un modérateur peut valider une
    proposition. »
  - `POST /sujets/{id}/open-vote-interet` → `403`

## Section 3 — Intégrité des données (15/15)

- [x] (5) Contraintes d'unicité en base — confirmées par
  `prismaSlice2a.integration.test.ts` (4 tests contre Postgres réel,
  `SujetAvis`, `VoteInteret`, `ArgumentReaction`, `QuestionResponseSupport`,
  tous rejettent un doublon avec `P2002`) et vérifiées structurellement dans
  le SQL de migration (`CREATE UNIQUE INDEX` présent pour les 6 tables
  concernées, y compris `question_interests` et `sujet_suivis`).
- [x] (5) R-01/R-02 toujours respectées — chaque action testée en direct a
  systématiquement vérifié l'appartenance active au groupe ; cohérent avec
  les suites de tests de permissions (`sujetService.test.ts` 28 tests,
  `argumentService.test.ts` 13 tests, `questionService.test.ts` 11 tests).
- [x] (5) Migrations Prisma cohérentes — `npx prisma migrate status` →
  « Database schema is up to date! », 3 migrations séquentielles et
  logiques. (Vérification faite par inspection + statut plutôt qu'un
  `migrate reset` destructif sur la base de dev partagée ; le générateur
  affirme l'avoir testé lui-même avec `migrate reset`, ce qui est cohérent
  avec la structure observée.)

## Section 4 — Qualité technique (10/10)

- [x] (4) Tests unitaires avec horloge injectée — `sujetLifecycle.test.ts`
  (10 tests) et `questionLifecycle.test.ts` (11 tests), fonctions pures,
  aucune attente réelle.
- [x] (3) Aucune régression — `npx vitest run` exécuté deux fois pendant
  cette évaluation (avant et après le test manuel intensif) : **159/159**
  tests passés à chaque fois.
- [x] (3) Contrat OpenAPI/Zod cohérent, pas de `any` — `npx tsc --noEmit`
  propre (API), `npx svelte-check` propre (0 erreur, 473 fichiers, web),
  `grep -rn ": any\|as any"` sur `api/src` → aucun résultat.
  `/openapi.json` interrogé en direct sur le serveur vivant, 32 chemins
  documentés, cohérents avec les routes implémentées.

## Section 5 — Accessibilité et vocabulaire (15/15)

- [x] (4) Vocabulaire « Argument » absent du parcours visible (R-670) —
  `page.locator('body').innerText()` sur la page sujet en Débat (avec
  contributions, réactions, précisions, retraits déjà présents) ne contient
  **jamais** le mot « Argument » (regex insensible à la casse) ; le wording
  utilisé est systématiquement « raison d'être pour/contre ».
- [x] (4) Étiquettes visibles + mention obligatoire/facultatif — vérifié sur
  tous les formulaires traversés (connexion, bienvenue, création de groupe,
  création de projet, proposition de sujet, motif de refus, raison
  pour/contre, question, réponse) : `<label for=...>` systématique,
  mentions « (obligatoire) »/« (facultatif) » cohérentes.
- [x] (4) Pas de dépendance à la seule couleur — chaque bouton d'état
  (Pour/Contre/Sans avis, Oui/Non, D'accord/Pas d'accord) porte un texte
  explicite, et l'état sélectionné ajoute un suffixe textuel
  (« (sélectionné) », « (votre réponse actuelle) ») en plus de
  `aria-pressed` correctement positionné (vérifié par inspection DOM :
  `aria-pressed="false"` sur les 3 boutons avant tout avis). **Remarque
  mineure** (n'affecte pas ce critère, car le texte reste la source de
  vérité) : le premier bouton de chaque triplet (« Pour », « Oui ») utilise
  systématiquement le style « primaire » (fond plein vert) même quand il
  n'est *pas* sélectionné, ce qui peut visuellement laisser croire qu'il est
  déjà choisi avant toute interaction — voir capture `22-transition-paresseuse-debat.png`
  où « Pour » apparaît plein alors qu'aucun avis n'a encore été donné.
  → Suggestion : donner aux 3 boutons le même style neutre par défaut, et
  réserver le style plein/accentué à l'état réellement sélectionné
  (`aria-pressed="true"`).
- [x] (3) Navigation clavier — tabulation testée sur la page sujet :
  ordre logique (lien d'évitement → déconnexion → fil d'Ariane → actions de
  la page), focus visible systématique (contour 3px net sur chaque élément
  atteint).

---

## Bugs reproductibles (hors grille, trouvés pendant les tests)

### Bug critique de test (corrigé dans mon script, mais révélateur d'un vrai risque de fragilité)
Les pages `/connexion`, `/connexion/code` et `/bienvenue` utilisent une
liaison Svelte à sens unique (`value={form?.email ?? ""}`, pas
`bind:value`). Lors de l'hydratation côté client, si l'utilisateur (ou un
outil d'automatisation) remplit et soumet le champ **avant que l'hydratation
Svelte ne soit terminée**, la valeur saisie est silencieusement écrasée par
la valeur initiale vide, et le formulaire part vide côté serveur (message
« String must contain at least 3 character(s) »/« Nom invalide » sans
aucune valeur visible dans le champ après rechargement). Reproduit à coup
sûr en pilotant le navigateur immédiatement après `page.goto()` sans
attendre `networkidle` + un court délai. Peu probable pour un humain qui
tape lentement, mais un remplissage automatique de navigateur/gestionnaire
de mots de passe au chargement de la page pourrait déclencher exactement ce
scénario en conditions réelles. → Remplacer `value={...}` par `bind:value`
sur ces champs, ou ne rendre la valeur initiale côté serveur qu'après
`onMount`.

### Erreur de script d'évaluateur (pas un bug applicatif)
Le sélecteur générique `button[type=submit]` cible en priorité le bouton
« Se déconnecter » du layout global une fois connecté (il précède les
formulaires de page dans le DOM), ce qui a fait échouer mes premières
tentatives de script (déconnexion accidentelle au lieu de soumission du
formulaire voulu). Corrigé en scopant les sélecteurs à `main button[type=submit]`.
Signalé ici uniquement par souci de transparence méthodologique — ce n'est
pas un défaut de l'application.

## Ce qui a été fait correctement (points forts à noter)

- Architecture BFF propre : le navigateur ne parle jamais directement à
  l'API, le cookie de session `laccord_session` est `httpOnly`, signé, et
  relayé serveur-à-serveur — aucune exposition CORS/cookie cross-origin.
  Bon réflexe de sécurité.
- Toutes les permissions négatives testées ont renvoyé des codes HTTP et
  des messages d'erreur clairs et cohérents, y compris pour des cas
  limites non explicitement listés dans le chemin de test (ex. l'auteur
  d'une proposition qui tente de la valider lui-même).
- La validation serveur est réellement indépendante du HTML (testé en
  retirant l'attribut `required` côté client).
- Les trois écarts explicitement tolérés par `generator-state.md` (noms
  d'auteur simplifiés, « voir les X autres » en paramètre d'URL, pas de
  table d'historique dédiée) ont été observés tels que décrits et ne sont
  pas comptés comme des échecs.
- Aucune trace de fonctionnalité hors périmètre : `/openapi.json` (32
  chemins) ne contient aucune route liée à Problème/Choix à faire, pièces
  jointes, anonymat, SSE, etc. — seules les valeurs d'enum `RELECTURE`/
  `REALISATION` apparaissent (attendu et explicitement toléré par
  `spec.md`, aucune logique ne les gère).

## Suggestions concrètes pour l'itération suivante

1. Corriger l'algorithme de balance Pour/Contre pour afficher un nombre
   symétrique de part et d'autre (voir détail ci-dessus, section 2.2).
2. Exposer un marqueur « précisé par » sur l'argument original (R-658),
   côté API puis côté web.
3. (Optionnel, qualité) Remplacer les liaisons `value={}` à sens unique par
   `bind:value` sur les formulaires de connexion/bienvenue pour éliminer le
   risque de perte de saisie pendant la fenêtre d'hydratation.
4. (Optionnel, UX) Neutraliser le style par défaut des boutons Pour/Oui pour
   qu'il ne ressemble pas à un état « sélectionné » avant toute interaction.

## Captures d'écran

29 captures prises dans
`C:\Users\johan\AppData\Local\Temp\claude\c--Users-johan-Desktop-DEV-Laccord\3a0462b0-84bd-4757-8fcd-cc336b4b895a\scratchpad\pw\shots\`
(non versionnées, dossier temporaire de la session d'évaluation) —
notamment `23-balance-asymetrique.png` (preuve visuelle du bug 2.2),
`25-argument-retire-masque.png` (retrait avec masquage confirmé),
`28-question-repondue.png` et `29-question-cloture-automatique.png`
(cycle de vie complet de la Question), `12-membrec-sujet-attente-refuse.png`
et `17-membreb-sujet-propose-pas-de-bouton.png` (permissions négatives en
UI, en plus des vérifications API).
