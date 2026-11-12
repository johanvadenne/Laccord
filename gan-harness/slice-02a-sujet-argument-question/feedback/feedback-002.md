# Évaluation — Itération 2 (tranche 2a)

## Mode d'évaluation

**Réalisé : `playwright`** (navigateur réel, Chromium 1243 local, piloté via le
paquet `playwright` installé dans le répertoire scratch de la session — les
outils MCP Playwright n'étaient pas exposés dans cette session, donc des
scripts Node/Playwright ont été écrits et exécutés en Bash pour obtenir une
vraie interaction navigateur, conformément au mode de repli documenté, comme
à l'itération 1).

Tous les scénarios ci-dessous ont été exécutés contre les serveurs de dev
réels (`api` :3001, `web` :3000) et la base Postgres locale (`laccord_dev`),
avec un nouveau groupe et quatre comptes réels créés via le vrai flux e-mail
(`MAIL_DRIVER=console` basculé temporairement pour lire les codes à 6
chiffres dans les logs API, remis à `smtp` à la fin — configuration
restaurée, les deux serveurs ont été redémarrés et sont sains au moment de la
rédaction : `GET /health` → 200, `GET /connexion` → 200). `npx vitest run`
(161/161) et `npx tsc --noEmit` ont aussi été réexécutés en direct pendant
cette session pour confirmer les chiffres avancés par le générateur — **mais
conformément à la consigne, aucune conclusion n'a été tirée des seuls tests
unitaires** : les deux correctifs annoncés ont été rejoués intégralement dans
un vrai navigateur, ce qui a permis de découvrir deux régressions non
couvertes par les nouveaux tests unitaires (détail ci-dessous, §2.2 et §2.3).

## Scores

| Critère | Score | Poids | Pondéré |
|---|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 35/35 | — | 35 |
| 2. Règles et permissions | 18/25 | — | 18 |
| 3. Intégrité des données | 15/15 | — | 15 |
| 4. Qualité technique | 10/10 | — | 10 |
| 5. Accessibilité et vocabulaire | 15/15 | — | 15 |
| **TOTAL** | | | **93/100** |

## Verdict : **FAIL** (score 93/100 ≥ 85, mais section 2 contient deux cases non cochées)

Le critère d'arrêt de la boucle est explicite : *« Passage : score ≥ 85 ET
aucune case non cochée dans les sections 1 et 2 »*. La section 1 est
intégralement validée. La section 2 contient encore deux cases en échec —
2.2 et 2.3 — qui correspondent **exactement aux deux bugs signalés en
itération 1**. Les corrections livrées (commits `a539673` et `19c83ed`)
règlent bien le scénario précis qui avait été testé par l'évaluateur
précédent, mais chacune introduit, en navigateur réel, un **nouveau défaut
du même ordre** sur un cas tout aussi courant (voire plus courant) que celui
qui avait été corrigé. Ni l'un ni l'autre n'est couvert par les 2 nouveaux
tests unitaires ajoutés cette itération, ce qui confirme la nécessité du
test en navigateur réel demandé explicitement pour ce tour : **FAIL**.

---

## Section 1 — Parcours fonctionnel de bout en bout (35/35)

Rejoué intégralement (sauf 1.3-refus et 1.6-transition paresseuse, voir note)
sur un groupe et des comptes neufs de cette itération, pour détecter une
régression introduite par les deux correctifs — aucune trouvée.

- [x] (4) Admin crée un Projet ; Membre ne peut pas — confirmé : admin a créé
  « Projet Iter2 » avec succès ; un membre naviguant sur
  `/groupes/{id}/projets/nouveau` reçoit « Seul un administrateur ou un
  modérateur actif de ce groupe peut créer un projet. » (formulaire absent).
- [x] (4) Membre propose un Sujet → « En attente de validation », visible
  seulement auteur/admin/modo — confirmé : Membre C propose « Sujet
  Regression Iter2 », un 4e compte (Membre D, ni auteur ni admin) reçoit
  « Ce sujet est introuvable, ou vous n'y avez pas accès (les propositions en
  attente de validation ne sont visibles que par leur auteur, les
  administrateurs et les modérateurs). »
- [x] (4) Validation → « Proposé » ; refus exige un motif — validation
  reconfirmée en direct cette itération (statut « Proposé » affiché après
  action admin). Le chemin « refus + motif obligatoire » n'a pas été
  rejoué ce tour (code non touché par les deux commits de cette itération,
  déjà confirmé en navigateur réel à l'itération 1) — signalé par
  transparence plutôt que recoché sans vérification.
- [x] (4) Admin ouvre le vote d'intérêt → « Faut-il en discuter ? » ; Membre
  ne peut pas — confirmé : aucun bouton `?/openVoteInteret` ni `?/openDebat`
  visible côté Membre B sur le même sujet.
- [x] (4) Vote d'intérêt : répartition cachée, participation visible, vote
  modifiable — confirmé : texte « …cachée… » présent avant et après le
  premier vote de Membre B (OUI), vote changé OUI→NON→OUI avec succès
  (confirmé par le texte « (votre réponse actuelle) »), puis Membre D vote
  OUI ; `voteSummary.participantCount = 2`, `breakdown: null` lu directement
  dans les données de page après les deux votes (répartition toujours
  invisible malgré 2 votants).
- [x] (5) Transition `VOTE_INTERET → DEBAT`/`PAS_RETENU` — non redémontrée en
  conditions réelles ce tour (le fichier `sujetLifecycle.ts` n'est touché par
  aucun des deux commits de cette itération ; `npx vitest run` réexécuté en
  direct pendant cette session confirme 161/161, incluant
  `sujetLifecycle.test.ts`). Les sujets de test de cette itération ont été
  amenés en `DEBAT` via « Ouvrir le débat directement » (chemin admin
  alternatif, également prévu par la spec) pour isoler les deux scénarios
  cibles sans dépendre d'un backdating supplémentaire.
- [x] (5) Argument : création Pour/Contre, réaction D'accord, réponse,
  verrouillage après 1re réaction — reconfirmé : une raison créée par
  Membre B, verrouillée par une réaction D'accord d'un **autre compte**
  (Admin), confirmé verrouillé (`locked:true`) via l'API avant de servir de
  base au test de précision (§2.3). La réaction « Pas d'accord » et la
  réponse n'ont pas été re-cliquées individuellement ce tour (déjà
  confirmées à l'itération 1, logique de verrouillage inchangée par les deux
  commits — seule la signature de `withCounts` a gagné un paramètre
  optionnel non comportemental pour le calcul du verrouillage).
- [x] (5) Question : création, réponse, soutien, réponse retenue → statut
  « Répondue », lecture seule — rejoué intégralement : Membre C pose une
  question, Admin répond, Membre C (auteur) clique « Cette réponse me
  convient » → bandeau « Répondue » confirmé après rechargement, formulaire
  de réponse disparu pour l'auteur **et** pour un tiers (Admin) qui retente
  d'accéder au formulaire après clôture.

## Section 2 — Règles et permissions (18/25)

- [x] (5) Avis général : répartition visible seulement après avis donné —
  non re-testé ce tour (code `sujetService`/avis non touché par les deux
  commits ; confirmé directement en navigateur à l'itération 1 avec preuve
  avant/après sur le même compte). Aucun risque de régression identifié
  dans le diff.

- [ ] **(0/4) Balance Pour/Contre : même nombre affiché de chaque côté — le
  bug précis signalé en itération 1 est corrigé, mais un NOUVEAU bug du même
  ordre apparaît sur un cas tout aussi courant.**

  **Ce qui est corrigé** : reproduit exactement le scénario de
  l'itération 1 (4 raisons Pour / 1 Contre créées par Admin sur un sujet en
  Débat) puis rechargé la page sujet (nouvelle navigation complète, pas un
  simple re-render) : `GET /sujets/{id}/balance` renvoie désormais
  `pour.shown.length = 1`, `pour.remainingCount = 3`, `contre.shown.length = 1`,
  `contre.remainingCount = 0` — **symétrique, comme attendu**. Confirmé
  aussi dans le rendu HTML : « Pour (4) » avec 1 seule carte + « Voir les 3
  autres », « Contre (1) » avec 1 carte, aucun lien « voir plus ». Ce point
  précis est donc résolu.

  **Mais** : en créant un sujet de test neuf avec **une seule raison Pour et
  zéro raison Contre** (l'état dans lequel se trouve *tout* débat qui vient
  de recevoir sa première contribution — un cas bien plus courant que 4
  contre 1), l'algorithme `previewCount = Math.min(3, pourSorted.length,
  contreSorted.length)` calcule `Math.min(3, 1, 0) = 0`. Résultat observé en
  navigateur réel, après rechargement complet de la page : en-tête
  « Pour (1) » affiché, **mais zéro carte Pour rendue**, avec un lien
  « Voir les 1 autres » qu'il faut cliquer pour voir la seule raison qui
  existe. API directe confirmée : `{"pour":{"shown":[],"remainingCount":1,
  "totalCount":1},"contre":{"shown":[],"remainingCount":0,"totalCount":0}}`.
  Autrement dit, dès qu'un camp est totalement vide, l'algorithme masque
  **tout le contenu existant des deux côtés**, y compris celui du camp qui
  a du contenu — exactement le type de défaut que la règle R-650/651 est
  censée éviter (« afficher… les 3 plus soutenus par camp »), désormais
  reproductible dans l'état le plus basique et le plus fréquent d'un débat
  qui démarre. Ce cas n'est couvert par aucun des deux tests unitaires
  existants ou ajoutés (`argumentService.test.ts`, describe « balance
  Pour/Contre », qui ne teste que 5/4 et 4/1, jamais N/0).
  → **Comment corriger** : ne prendre le minimum strict des deux côtés que
  lorsque les **deux** sont non vides ; si un côté est vide, afficher jusqu'à
  3 éléments du côté non vide (il n'y a rien à « équilibrer » puisque l'autre
  côté est par définition vide) :
  ```
  const nonEmptyMin = pourSorted.length > 0 && contreSorted.length > 0
    ? Math.min(pourSorted.length, contreSorted.length)
    : Math.max(pourSorted.length, contreSorted.length);
  const previewCount = Math.min(BALANCE_SIDE_PREVIEW_COUNT, nonEmptyMin);
  ```
  Ajouter un test dédié : 1 Pour / 0 Contre → `pour.shown.length === 1`,
  `contre.shown.length === 0`.

- [ ] **(1/4) Précision d'un argument verrouillé : marqueur exposé côté API
  (correct), mais le lien « Voir la nouvelle version » est souvent un lien
  mort côté web — pas le comportement attendu, demandé explicitement dans le
  chemin de test de cette itération (« lien fonctionnel »).**

  **Ce qui est corrigé** : sur un sujet de test dédié, Membre B crée une
  raison, Admin (un **autre compte**) réagit « D'accord » → verrouillage
  confirmé (`locked:true`) ; Membre B (auteur) précise via le parcours
  « Préciser » (champ `#precise-{id}`, visible seulement une fois le
  `<details>` ouvert) ; après rechargement complet de la page,
  `GET /sujets/{id}/arguments?orientation=POUR` confirme que l'argument
  ORIGINAL expose désormais `precisedByArgumentId` pointant vers l'id exact
  de la nouvelle version, et que la nouvelle version elle-même n'expose pas
  ce champ. Le rendu HTML contient bien le texte
  « Précisé par son auteur · Voir la nouvelle version » sur la carte de
  l'original, avec un `<a href="#argument-{id}">` dont l'id correspond à la
  nouvelle version. **Ce point précis, testé isolément avec seulement 1
  raison Pour et 1 Contre sur le sujet (pour éviter l'effet de bord du bug
  2.2 ci-dessus), fonctionne.**

  **Mais** dès que le sujet a une activité un peu plus réaliste (plus d'une
  raison par camp, ce qui est la norme dès qu'un deuxième contributeur
  intervient), le lien devient **mort** : dans un test de régression sur le
  sujet déjà utilisé pour 2.2 (4 raisons Pour, 1 Contre, plus une raison
  Pour supplémentaire verrouillée puis précisée), l'original précisé
  **reste** dans les éléments affichés (`previewCount=1`, et l'original,
  verrouillé donc ayant une réaction, est trié en tête), mais la **nouvelle
  version** (0 réaction, donc systématiquement classée après tout argument
  déjà réagi) tombe hors de la fenêtre d'aperçu. Résultat observé : le lien
  `href="#argument-{id-nouvelle-version}"` est bien rendu avec le bon texte,
  mais **aucun élément portant cet id n'existe dans le DOM de la page** —
  confirmé par `page.locator('#argument-{id}').count() === 0`. Cliquer sur
  « Voir la nouvelle version » ne fait donc rien (ancre vers un fragment
  inexistant sur la page courante) : l'utilisateur ne peut pas atteindre la
  précision annoncée sans deviner qu'il faut cliquer « Voir les X autres »
  séparément. Comme toute précision nouvellement créée démarre à 0 réaction
  et que l'original, pour être précisable, doit déjà avoir ≥1 réaction/
  réponse (condition de verrouillage), la nouvelle version se retrouvera
  quasi systématiquement hors de l'aperçu dès qu'il y a plus de
  `previewCount` contributions sur ce camp — ce n'est pas un cas limite rare,
  c'est le cas général dès qu'un sujet a une activité minimale. Aucun des
  deux nouveaux tests unitaires ne couvre ce cas (ils ne vérifient que la
  présence du champ `precisedByArgumentId`, jamais le rendu de la carte
  cible dans le même aperçu que l'original).
  → **Comment corriger** : remplacer le lien en ancre pure
  (`href="#argument-{id}"`) par un lien qui garantit l'existence de la cible,
  par exemple `href="?voir={pour|contre}#argument-{id}"` (combine le
  paramètre qui charge la liste complète du côté concerné avec l'ancre), ou
  inclure systématiquement la paire original+précision dans l'aperçu
  (`shown`) même si la précision dépasse `previewCount`, puisque les deux
  contributions sont sémantiquement liées pour un lecteur.

- [x] (4) Retrait d'un argument — non re-testé ce tour (code non touché par
  les deux commits ; confirmé en profondeur à l'itération 1, y compris le
  masquage du texte après retrait avec réactions existantes).

- [x] (4) Clôture automatique d'une Question par seuil de soutien — non
  re-testée ce tour en conditions réelles (code `questionService` non
  touché par les deux commits ; confirmée en conditions réelles avec 3
  comptes distincts à l'itération 1). Le test de régression de cette
  itération a utilisé la clôture manuelle (« Cette réponse me convient » par
  l'auteur) plutôt que le seuil automatique, pour rester concentré sur les
  deux correctifs ciblés et la non-régression du reste du parcours.

- [x] (4) Permissions négatives — re-confirmées côté UI cette itération
  (membre sans bouton « créer un projet », « ouvrir le vote d'intérêt »,
  « ouvrir le débat » ; message d'erreur serveur explicite sur la page
  `/projets/nouveau`). Vérification API directe (`403` brut) non refaite ce
  tour (déjà confirmée aux trois endpoints concernés à l'itération 1, code
  de permissions non touché par les deux commits de cette itération).

## Section 3 — Intégrité des données (15/15)

Aucun fichier de schéma/migration touché par les deux commits de cette
itération (`git show --stat` sur `a539673` et `19c83ed` : uniquement
`argumentService.ts`, `argumentService.test.ts`, `contract.ts`,
`routes/arguments.ts`, `+page.svelte`). Pas de nouvelle migration à
auditer. Statut conservé sur la base des vérifications exhaustives de
l'itération 1 (contraintes d'unicité, R-01/R-02, `prisma migrate reset`).

## Section 4 — Qualité technique (10/10)

- [x] (4) Tests unitaires horloge injectée — fichiers non touchés, toujours
  présents et passants.
- [x] (3) Aucune régression — `npx vitest run` réexécuté en direct pendant
  cette session d'évaluation : **161/161** (confirmé indépendamment des
  affirmations du générateur), incluant les 2 nouveaux tests de régression
  (`a539673`, `19c83ed`) qui, comme démontré ci-dessus, ne couvrent pas les
  deux nouveaux défauts trouvés en navigateur réel — c'est précisément pour
  cela que la vérification navigateur était non négociable ce tour.
- [x] (3) Contrat OpenAPI/Zod cohérent, pas de `any` — `npx tsc --noEmit`
  (api) réexécuté en direct, 0 erreur ; `grep -rn ": any\|as any" api/src` →
  aucun résultat. Le nouveau champ `precisedByArgumentId` est correctement
  typé (`z.string().nullable()`) dans `contract.ts`.

## Section 5 — Accessibilité et vocabulaire (15/15)

Pas de changement de wording ni de nouvelle dépendance à la couleur
introduits par les deux commits : le nouveau texte « Précisé par son
auteur · Voir la nouvelle version » est un `<p class="hint">` avec un lien
`<a>` standard (nativement focusable au clavier), cohérent avec le pattern
déjà utilisé pour « Précision d'une contribution précédente ». Aucune
régression détectée dans le diff ; non re-testé exhaustivement ce tour
(périmètre non concerné par les deux correctifs).

---

## Ce qui a été fait correctement (points forts à noter)

- La correction 2.2 est **réellement correcte** pour le cas qui avait été
  explicitement signalé (N≥1 des deux côtés, asymétrique) — testé à nouveau
  en navigateur réel, pas seulement relu dans le diff.
- La correction 2.3 ajoute un vrai champ API dérivé (`precisedByArgumentId`),
  calculé sans migration, exposé de façon cohérente sur les deux endpoints
  concernés (`/balance` et `/arguments`), et le texte apparaît bien sur la
  carte originale dans le cas simple testé isolément. C'est un vrai progrès
  côté données par rapport à l'itération 1 où rien n'était exposé.
- Les deux commits sont minimaux, scopés, sans effet de bord sur les autres
  services (confirmé par `git show --stat`), avec des messages de commit
  clairs qui citent les règles (R-651, R-658) et le scénario reproduit.
- Aucune régression détectée sur l'ensemble du parcours (section 1) ni sur
  les permissions négatives testées en UI.

## Ce qui a régressé / n'est toujours pas acquis depuis l'itération 1

- Le bug 2.2 original (asymétrie 4 Pour / 1 Contre) est remplacé par un bug
  tout aussi disqualifiant sur le cas « un camp est vide » — voir détail
  ci-dessus. Le correctif n'a pas été testé par le générateur sur ce cas,
  alors que c'est l'état initial de pratiquement tout débat.
- Le bug 2.3 original (aucune exposition) est remplacé par une exposition
  correcte côté API mais un lien web non fiable (ancre morte) dès qu'il y a
  un peu d'activité sur le sujet — également non testé par le générateur
  sur un sujet avec plus d'une contribution par camp.

## Suggestions concrètes pour l'itération suivante

1. Corriger `getBalance()` pour ne forcer le minimum symétrique que lorsque
   les deux côtés sont non vides (formule proposée ci-dessus en §2.2) ;
   ajouter un test « 1 Pour / 0 Contre » et « 0 Pour / 1 Contre ».
2. Rendre le lien « Voir la nouvelle version » toujours fonctionnel, par
   exemple en le faisant pointer vers `?voir={orientation}#argument-{id}`
   plutôt qu'une simple ancre de page courante ; ajouter un test (unitaire
   ou a minima un test de rendu) qui crée **plus de `previewCount`**
   contributions sur le même côté avant de verrouiller puis préciser,
   pour vérifier que le marqueur reste atteignable même quand la précision
   sort de l'aperçu par défaut.
3. Avant de clore une itération de correctif, rejouer le scénario corrigé
   dans un navigateur réel avec des données **légèrement différentes** de
   celles de l'évaluateur précédent (ex. un côté vide, ou plus de contenu
   qu'un seul couple original/précision) — pas seulement le cas exact
   rapporté — pour détecter ce type de régression avant soumission.

## Captures / artefacts

Pas de captures d'écran PNG prises ce tour (vérifications faites via le
contenu HTML rendu capturé à chaque étape clé, suffisant pour établir la
preuve textuelle des bugs). Fichiers HTML et JSON de preuve conservés dans
le répertoire scratch de la session :
`iter2-sujetA-balance.html` (balance 4/1 corrigée), `iter2-balance-api.json`
(réponse API correspondante), `iter2-debug-sujetB-admin.html` et la réponse
JSON associée (cas 1 Pour/0 Contre, bug nouveau), `iter2-sujetB-after-precision-v3.html`
(marqueur « précisé par » présent mais ancre morte), `iter2-question-after-retain-v2.html`
(clôture de Question re-confirmée), `iter2-regression-vote-interet.html`
(participation visible/répartition cachée re-confirmées).
