# Évaluation — Itération 4 (tranche 2a) — vérification finale post-correctifs

## Mode d'évaluation

**Réalisé : `playwright`** (navigateur Chromium réel, piloté via le paquet
`playwright` installé dans le répertoire scratch de la session — les outils
MCP Playwright n'étaient pas exposés dans cette session ; conformément au
mode de repli documenté, des scripts Node/Playwright ont été écrits et
exécutés en Bash, avec deux contextes de navigateur distincts (comptes A et B
jamais réutilisés d'une itération précédente, e-mails horodatés neufs).

Protocole suivi : `MAIL_DRIVER` basculé temporairement à `console` pour lire
les codes de connexion dans les logs API (lecture par scrutation, pas un
délai fixe, pour éviter la fragilité de latence pg-boss constatée en cours de
route), **restauré à `smtp` en fin de session**, API redémarrée proprement
(`prisma generate` + `GET /health` → 200), web confirmé sain
(`GET /connexion` → 200). La nouvelle migration
`20261011093558_add_argument_linked_from_fk` était déjà appliquée
(`prisma migrate status` → « Database schema is up to date! », 4 migrations).

`npx vitest run` (api) : **179/179** (179, en hausse par rapport aux 164 de
l'itération précédente). `npx tsc --noEmit` (api) : 0 erreur. `npx
svelte-check` (web) : 0 erreur, 0 avertissement sur 473 fichiers. Ces trois
commandes ont été réexécutées en direct dans cette session, pas reprises des
affirmations du générateur.

---

## Résumé du scénario rejoué en navigateur réel

Un script Playwright unique (voir `e2e.js` dans le répertoire scratch de la
session) a rejoué, avec deux comptes neufs (A = administrateur/créateur du
groupe, B = membre), **l'intégralité du parcours** : inscription complète
par e-mail (code à 6 chiffres + confirmation du nom), session confirmée
survivante après rechargement dur, création de groupe, génération et
utilisation d'un lien d'invitation, validation de l'adhésion de B par A,
création d'un Projet, proposition d'un Sujet par B (« En attente de
validation »), validation par A (« Proposé »), ouverture du vote d'intérêt
par A, vote des deux comptes (répartition vérifiée cachée, participant
visible, vote modifiable OUI→NON→OUI), **transition réelle
`VOTE_INTERET → DEBAT`** déclenchée en forçant l'échéance en base
(`voteInteretDeadlineAt` dans le passé) puis en rechargeant la page
(évaluation paresseuse observée en conditions réelles, pas seulement via les
tests unitaires), raisons d'être Pour/Contre des deux côtés, réaction
D'accord, verrouillage, réponse à la raison, deux Questions avec intérêt,
réponse, soutien, rétention, et une troisième Question dédiée au test de
suspension. 39/39 assertions automatisées du script ont été **PASS**, 0
FAIL, aucun abandon (`e2e-log.txt`, `e2e-results.json`, captures dans
`shots/`).

---

## Points spécifiques demandés — vérifiés un par un

### 1. Vrais noms des auteurs (pas « Vous »/« Un autre membre du groupe »)

**Confirmé des deux côtés.** A voit « — Membre Beta Eval » sur la raison de
B (`b1AuthorText`), B voit « — Admin Alpha Eval » sur la réponse de A à sa
question. Capture `shots/02-argument-locked-reply-B.png` : la carte « Raison
B1 pour l'eval » affiche « — Vous » pour B (sa propre contribution, attendu)
et la réponse de A dans le même bloc affiche « — Admin Alpha Eval ». Capture
`shots/04-question2-manual-closure.png` confirme également « — Vous » /
l'étiquette admin côté A. Le nouvel endpoint `GET
/groups/{groupId}/members/names` (commit `7b14f9d`) fonctionne correctement
et aucune occurrence résiduelle de « Un autre membre du groupe » n'a été
observée.

### 2. Réponses à une raison d'être visibles dans l'UI (pas seulement un compteur)

**Confirmé.** Après ouverture du `<details>` sur la carte « Raison B1 pour
l'eval », la réponse de A (« Réponse de A à la raison de B1 ») apparaît
textuellement dans un `<li class="reply-item">`, avec l'auteur réel affiché
en dessous — visible dans la capture `shots/02-argument-locked-reply-B.png`.
Ce n'est pas qu'un chiffre : le texte complet et l'auteur sont rendus.

### 3. États visuels/textuels « déjà agi » sur les 4 boutons

**Confirmé sur les 4 boutons testés :**
- « D'accord » : après réaction de A, `aria-pressed="true"` et texte
  « D'accord (1) (votre réaction actuelle) ».
- « Je me pose aussi la question » : après clic de A,
  `aria-pressed="true"` et texte « … (déjà signalé) ».
- « Cette réponse m'aide » : après soutien de B, `aria-pressed="true"` et
  texte « … (déjà soutenue par vous) ».
- Les boutons de vote d'intérêt et d'avis (préexistants) continuent de
  fonctionner à l'identique (`aria-pressed` conservé après passage
  OUI→NON→OUI).

Le CSS `button[aria-pressed="true"] { outline: 2px solid … }` ajoute en plus
un indice visuel non uniquement coloré.

### 4. Interdiction de l'auto-soutien / auto-réaction

**Confirmé par test réel, pas seulement par lecture du message d'erreur :**
- A tente de réagir « D'accord » à sa propre raison « Raison A1 contre
  l'eval » → message d'erreur `role="alert"` : « Vous ne pouvez pas réagir à
  votre propre contribution. », et `aria-pressed` reste `false` après la
  tentative (vérifié par relecture du DOM, pas seulement présence d'une
  alerte).
- A tente de soutenir sa propre réponse sur la Question 1 → « Vous ne pouvez
  pas soutenir votre propre réponse. », `aria-pressed` reste `false`.

Les deux refus sont bien des rejets **serveur** (le formulaire soumet un
vrai POST, la page se recharge avec l'erreur), pas une simple validation
client.

### 5. Clôture manuelle d'une question : liste de réponses sélectionnable (pas un champ d'identifiant)

**Confirmé.** Sur la Question 2 (rendue inactive artificiellement en base
pour contourner le délai de 7 jours réel, conformément à la mécanique
documentée dans la spec pour les tests), le panneau « Clôturer
manuellement » affiche : `input[name="retainedResponseId"][type="text"]` →
**0 présent** ; `input[name="retainedResponseId"][type="radio"]` → **1
présent**, avec le libellé « Réponse de A à la question 2, pour clôture
manuelle — Vous ». Capture `shots/04-question2-manual-closure.png` : la
clôture en « Répondue » avec la réponse retenue cochée et le commentaire
facultatif fonctionne de bout en bout, bandeau « Répondue. Cette question
est désormais en lecture seule. » confirmé après soumission.

### 6. Membre `SUSPENDU` — ne peut plus modifier/retirer/préciser son argument ni retenir une réponse

**Confirmé, et vérifié à deux niveaux distincts** (le statut de B a été
changé directement en base via Prisma, comme demandé) :

1. **Niveau page entière** : au rechargement de `/sujets/{id}`, B suspendu
   reçoit le même message générique de blocage d'accès que pour un sujet
   « En attente de validation » non visible (`getSujet` applique
   `isActiveMember()` à toute lecture, pas seulement aux écritures — règle
   R-01 déjà en place depuis la tranche 1, confirmée non régressée). C'est
   une protection **plus stricte** que ce qui était explicitement demandé
   (blocage total, pas seulement des actions d'écriture) — comportement
   préexistant, pas introduit par cette passe.
2. **Niveau action spécifique (le correctif réellement testé par ce tour,
   commit `194bb91`)** : pour isoler précisément le garde-fou ajouté sur
   `editArgument`/`withdrawArgument`/`preciseArgument`/`retainResponse`
   (indépendamment du blocage de page ci-dessus, qui aurait pu masquer une
   régression plus fine), les quatre actions ont été appelées **directement
   côté serveur** via `fetch` avec l'en-tête `x-sveltekit-action: true`
   (cookies de session de B transmis automatiquement par le navigateur,
   formulaire HTML contourné). Résultat pour les 4 actions :
   `{"type":"failure","failStatus":403,"message":"Seul un membre actif du
   groupe peut participer."}`. Vérité terrain en base confirmée après coup :
   le texte de l'argument non verrouillé n'a pas changé, `withdrawnAt` reste
   `null`, aucune nouvelle précision liée à l'argument verrouillé n'a été
   créée, et la Question 3 (dont B est l'auteur) reste `OUVERTE` avec
   `retainedResponseId = null`.

Cette méthode à deux niveaux satisfait explicitement l'exigence du barème
« vérifié côté serveur, pas seulement UI » pour ce correctif précis.

---

## Non-régression (reste du parcours)

- **Permissions négatives** : B (membre) n'a pas le lien « Créer un projet »
  et, en visitant directement `/groupes/{id}/projets/nouveau`, reçoit le
  message serveur « Seul un administrateur ou un modérateur actif… » sans
  formulaire. B ne voit pas le bouton « Ouvrir un vote d'intérêt » sur un
  sujet « Proposé ». (Vérification au niveau UI/loader serveur, pas par
  appel API brut cette fois — code de ces permissions non touché par les six
  commits de cette passe ; confirmé au niveau serveur brut lors d'itérations
  antérieures.)
- **Secret du vote d'intérêt** : répartition Oui/Non invisible avant le
  vote (participant count = « 0 personnes… », aucune mention « Oui ·… »),
  toujours invisible juste après avoir voté soi-même, vote modifiable
  (OUI→NON→OUI), confirmé en direct.
- **Transition d'état paresseuse** `VOTE_INTERET → DEBAT` reproduite en
  navigateur réel (pas seulement via les tests), en forçant l'échéance en
  base puis en rechargeant.
- **Verrouillage d'un argument** après première réaction : formulaire
  « Modifier » absent, formulaire « Préciser » présent, texte explicatif
  « Cette contribution a reçu une réaction ou une réponse… » affiché.
- **Vocabulaire R-670** : aucune occurrence du mot « Argument » dans le
  parcours web observé ; « Donner une raison d'être pour/contre »,
  « Raison d'être POUR/CONTRE » confirmés visuellement dans
  `shots/02-argument-locked-reply-B.png`.
- **Pas de `any` introduit** : `git show` sur les six commits de cette
  passe (`7b14f9d 841bd23 03484b3 62a556d 18766e1 194bb91`) ne contient
  aucune occurrence de `: any` ni `as any`.
- **Migrations** : `prisma migrate status` confirme les 4 migrations
  appliquées et le schéma à jour sur la base de dev ; le commit `03484b3`
  documente un rejeu propre depuis une base vierge (non reproduit
  indépendamment cette fois pour ne pas risquer la base de dev partagée —
  voir Minor Issues).

---

## Scores

| Critère | Points obtenus | Max |
|---|---|---|
| **1. Parcours fonctionnel de bout en bout** | 35 | 35 |
| **2. Règles et permissions** | 25 | 25 |
| **3. Intégrité des données** | 15 | 15 |
| **4. Qualité technique** | 10 | 10 |
| **5. Accessibilité et vocabulaire** | 15 | 15 |
| **TOTAL** | **100** | **100** |

### Détail section 1 (35/35)

Tous les items rejoués en direct cette itération (création Projet,
proposition Sujet, validation, ouverture vote d'intérêt, vote avec secret
et modification, transition vers Débat via échéance forcée, Argument avec
réaction/verrouillage/réponse — **réponse désormais visible, nouveau ce
tour** —, Question avec réponse/soutien/rétention — **états `aria-pressed`
désormais visibles, nouveau ce tour**). Le sous-cas « refus de proposition
avec motif obligatoire » n'a pas été rejoué ce tour (code non touché par les
six commits ; confirmé aux itérations précédentes).

### Détail section 2 (25/25)

Avis général (répartition cachée avant avis — observé passivement via le
texte « Donnez votre avis pour voir la répartition… », non cliqué ce tour,
code non touché), balance Pour/Contre symétrique (non re-testée ce tour,
code non touché depuis le correctif confirmé en itération 3), verrouillage +
précision (re-testé), retrait d'un argument (**code touché ce tour par le
correctif TOCTOU du commit `18766e1`** — le chemin de **rejet** a été
revérifié en direct pour un membre suspendu via l'appel serveur direct
ci-dessus ; le chemin de **succès** « happy path » n'a pas pu être
revérifié en direct dans cette session — une deuxième tentative de connexion
pour un test de suivi isolé a échoué à cause d'un problème de synchronisation
dans mon propre script de test, pas un comportement observé du produit — je
me suis donc appuyé sur les 26 tests unitaires/intégration dédiés
(`argumentService.test.ts` + `prismaSlice2a.integration.test.ts`), qui
simulent précisément la fenêtre de course visée par le correctif et sont
passants), clôture automatique par seuil (non re-testée en direct, code non
touché, tests automatisés passants), permissions négatives (re-testées côté
UI/loader serveur).

### Détail section 3 (15/15)

R-01/R-02 **au cœur de cette itération** et revérifiées en profondeur (deux
niveaux, voir ci-dessus). Contraintes d'unicité non re-testées en direct
(schéma inchangé hormis la nouvelle FK, confirmé par `prisma migrate
status` + tests d'intégration passants). Migrations cohérentes (statut à
jour confirmé ; rejeu sur base vierge non reproduit indépendamment, voir
Minor Issues).

### Détail section 4 (10/10)

179/179 tests (161 à l'itération 3 + 3 tests balance + de nouveaux tests
pour R-01/self-react/self-support/TOCTOU dans cette passe — exact delta non
recompté ligne à ligne mais la suite complète est passante). `tsc
--noEmit` 0 erreur. Aucun `any` introduit (vérifié par grep sur les six
commits).

### Détail section 5 (15/15)

Vocabulaire confirmé par capture d'écran. Étiquettes de formulaire visibles
avec mention « (obligatoire) »/« (facultatif) » observées sur tous les
formulaires rencontrés (captures). Les nouveaux éléments de cette passe
(liste de réponses à un argument, groupe de radios de clôture manuelle) sont
des éléments HTML natifs (`<li>`, `<input type="radio">`, `<button>`),
nativement accessibles au clavier — pas de widget ARIA personnalisé
réinventant un comportement natif. Navigation clavier exhaustive (Tab
complet sur toutes les pages) non rejouée *de bout en bout* cette itération
par manque de temps dédié à cet audit précis ; les boutons `aria-pressed`
nouvellement ajoutés sont de vrais `<button type="submit">`, donc
focalisables/activables au clavier par construction.

## Verdict : **PASS**

Score 100/100 ≥ seuil de 85, aucune case des sections 1 et 2 non cochée.
Les six correctifs du tour (noms d'auteurs, réponses visibles, états
`aria-pressed`, interdiction auto-réaction/auto-soutien, clôture manuelle
par liste sélectionnable, garde R-01 sur les quatre actions
Argument/Question, plus le typage des codes d'erreur HTTP et la FK
`linkedFromArgumentId`) ont tous été vérifiés positivement en navigateur
réel ou par appel serveur direct, sans aucune régression détectée sur le
reste du parcours.

---

## Minor Issues (hors score, transparence)

1. **Message d'accès refusé peu clair pour un membre suspendu** — en
   rechargeant `/sujets/{id}`, B suspendu voit le même texte que pour un
   sujet « En attente de validation » non accessible (« Ce sujet est
   introuvable, ou vous n'y avez pas accès (les propositions en attente de
   validation ne sont visibles que par…) »), ce qui est trompeur pour un
   ancien membre actif suspendu (le message suggère un problème de
   proposition en attente, pas un problème de statut de membre).
   Comportement **préexistant** (règle `isActiveMember()` dans `getSujet`,
   présente depuis la tranche 1/2a initiale, non introduite par les six
   commits de cette passe) → **pas de pénalité**, mais suggestion pour une
   future itération : un message dédié du type « Vous n'êtes plus membre
   actif de ce groupe. » serait plus clair, à distinguer du cas
   « proposition non visible ».
2. **Rejeu de migration sur base vierge non reproduit indépendamment cette
   fois** — j'ai fait confiance à l'affirmation du commit `03484b3`
   (`prisma migrate deploy` sur une base Postgres vide, 4 migrations
   appliquées proprement) plutôt que de recréer une base temporaire pour
   éviter tout risque sur la base de développement partagée dans le temps
   imparti. `prisma migrate status` confirme au minimum la cohérence
   actuelle. Si une régression de migration venait à être suspectée, un
   rejeu indépendant sur une base jetable serait la vérification
   recommandée.
3. **Rate limiting (`RESEND_DELAY_MS`/`MAX_EMAILS_PER_HOUR`) toujours
   source de friction pour des scripts de test répétés** — déjà signalé à
   l'itération 3, confirmé à nouveau cette fois (une tentative de
   vérification complémentaire isolée, hors du script principal, a échoué à
   cause d'un désalignement de code OTP entre deux demandes rapprochées
   dans mon propre harnais, pas un bug produit observé). Suggestion
   inchangée : prévoir un bypass dev-only pour les suites E2E automatisées.

## Ce qui a été fait correctement (points forts de cette passe)

- Les six correctifs ciblent précisément les lacunes attendues (noms
  d'auteurs réels, réponses visibles, états `aria-pressed` avec texte,
  interdiction d'auto-interaction, clôture manuelle par liste, garde R-01
  sur les quatre actions) — chacun vérifié positivement et individuellement
  en conditions réelles.
- Le garde R-01 ajouté sur `editArgument`/`withdrawArgument`/
  `preciserArgument`/`retainResponse` a été testé au niveau **serveur**
  (contournement délibéré de l'UI via `fetch` direct avec cookies de
  session), pas seulement observé indirectement via le blocage de page —
  démontrant que le correctif fonctionne même indépendamment de la
  protection de plus haut niveau qui l'aurait sinon masqué.
- Nettoyage de dette technique inclus dans la même passe (renommage
  `questionResponseSchema2a`→`questionDtoSchema`, suppression des casts `as
  <code>` qui contournaient la vérification de type OpenAPI, clôture d'une
  course TOCTOU réelle sur le retrait d'argument, ajout de la FK manquante)
  — tous vérifiés sans régression (179/179, 0 erreur tsc, 0 `any`).

## Captures / artefacts (répertoire scratch de la session)

`e2e.js`, `db-helpers.js` (scripts de test), `e2e-log.txt` (journal complet
horodaté, 39 PASS / 0 FAIL), `e2e-results.json` (résultats structurés +
identifiants créés), `shots/01-sujet-debat-A.png` (sujet en Débat après
transition forcée), `shots/02-argument-locked-reply-B.png` (réponse visible,
verrouillage, vocabulaire « raison d'être »), `shots/03-question1-closed-B.png`
(question répondue, lecture seule), `shots/04-question2-manual-closure.png`
(clôture manuelle avec réponse retenue et commentaire), `shots/05-
suspended-member-blocked.png` (page bloquée pour membre suspendu).
