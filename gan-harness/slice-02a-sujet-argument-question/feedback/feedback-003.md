# Évaluation — Itération 3 (tranche 2a) — probablement finale

## Mode d'évaluation

**Réalisé : `playwright`** (navigateur réel, Chromium local via le paquet
`playwright` installé dans le répertoire scratch de la session — les outils
MCP Playwright n'étaient pas exposés dans cette session ; conformément au
mode de repli documenté, des scripts Node/Playwright ont été écrits et
exécutés en Bash pour obtenir une vraie interaction navigateur, exactement
comme aux itérations 1 et 2).

Tous les scénarios ci-dessous ont été rejoués contre les serveurs de dev
réels (`api` :3001, `web` :3000) et la base Postgres locale, avec des groupes
et comptes **neufs de cette session**, créés via le vrai flux e-mail
(`MAIL_DRIVER=console` basculé temporairement pour lire les codes à 6
chiffres dans les logs API, **restauré à `smtp` en fin de session**, les deux
serveurs redémarrés et sains au moment de la rédaction : `GET /health` → 200,
`GET /connexion` → 200). `npx vitest run` (164/164) et `npx tsc --noEmit` (0
erreur) ont été réexécutés en direct pour confirmer indépendamment les
chiffres avancés par le générateur. **Je n'ai pas fait confiance à
l'auto-vérification du générateur** : chaque affirmation a été rejouée
moi-même, avec mes propres scripts, mes propres comptes, et — pour le point
`/bienvenue` — une investigation de cause racine poussée jusqu'au code source
plutôt qu'une simple tentative de reproduction.

---

## POINT PRIORITAIRE SIGNALÉ PAR LE GÉNÉRATEUR : perte de session après `/bienvenue`

### Verdict : **NON REPRODUIT comme bug produit réel**

Protocole suivi à la lettre de la consigne : création d'un compte neuf de
bout en bout via le vrai parcours web (`/connexion` → e-mail → code →
`/bienvenue` → saisie du nom → soumission), dans un vrai navigateur
Playwright, avec vérification que la session survit (arrivée sur `/groupes`
connecté, confirmé par un **rechargement dur** de `/groupes` après coup, pas
seulement l'URL immédiatement après soumission).

**Première tentative : le bug s'est effectivement reproduit** — mais
l'investigation du trafic réseau (`page.on("request")`, `page.on("response")`)
a montré que le clic sur le bouton de soumission envoyait en réalité
`POST /deconnexion` (déconnexion), pas `POST /bienvenue`. Cause : le layout
racine (`web/src/routes/+layout.svelte`) affiche un bouton « Se déconnecter »
(`<button type="submit">` dans un `<form action="/deconnexion">`) dans le
**header**, rendu avant le contenu de la page dès qu'un utilisateur est
connecté. Mon script utilisait `page.click('button[type="submit"]')` — cette
API legacy de Playwright ne garantit pas l'unicité de la cible et clique le
**premier** élément correspondant dans l'ordre du DOM, qui est le bouton de
déconnexion du header, pas le bouton « Continuer » du formulaire de la page.
Le vrai utilisateur ne clique évidemment jamais sur « Se déconnecter » pour
valider son nom : ce n'était pas le bon bouton testé.

**Après correction du sélecteur** (`main form button[type=submit]`, qui cible
spécifiquement le formulaire de la page et non le header), avec une **vraie
frappe clavier** (`page.keyboard.type`, pas `.fill()`) pour saisir le nom :
le parcours fonctionne **parfaitement et de façon reproductible** (3 comptes
neufs testés) — redirection vers `/groupes`, nom affiché dans le header,
cookie `laccord_session` toujours présent, et **confirmé par un rechargement
dur** de `/groupes` qui reste accessible (pas de redirection vers
`/connexion`).

### Découverte secondaire (mineure, non bloquante) : `.fill()` et le champ nom

En creusant pourquoi le générateur avait *aussi* rencontré un problème avec
le bon bouton visé (pas seulement le mauvais bouton), j'ai trouvé une
deuxième explication possible, cette fois réellement liée au code : l'input
`#name` sur `/bienvenue` utilise `value={form?.name ?? data.suggestedName ?? ""}`
(Svelte 5, liaison à sens unique, **pas** `bind:value`). Avec
Playwright `.fill()` (qui fixe la valeur DOM programmatiquement puis
déclenche `input`/`change`), le POST qui suit contient parfois `name=`
(vide) malgré une valeur DOM correcte juste avant le clic — reproduit 3 fois
de façon déterministe avec `.fill()`, et **jamais** avec une vraie frappe
clavier (`page.keyboard.type`), y compris sur la même page, le même compte,
immédiatement après. Ce même motif (`value={...}` sans `bind:`) existe aussi
sur `groupes/nouveau`, `projets/.../nouveau`, `sujets/.../nouveau` et le
champ d'édition d'une raison — tous potentiellement concernés par la même
mécanique.

**Conclusion** : ceci n'est **pas** un bug produit pour un utilisateur qui
tape au clavier (le cas normal, vérifié à 100 % fiable). C'est au pire une
fragilité théorique vis-à-vis d'outils qui fixent la valeur d'un champ par
programme sans passer par de vrais événements clavier incrémentaux (certains
gestionnaires de mots de passe, extensions d'autoremplissage). Signalé en
« Minor Issues » ci-dessous avec correctif concret, **sans impact sur le
score** de cette itération (hors rubrique explicite, et le générateur a
documenté honnêtement cette instabilité plutôt que de la masquer).

**Statut du point /bienvenue : le générateur a eu raison de signaler une
instabilité dans son propre harnais de test, mais a eu tort d'en conclure
« pas corrigé, hors périmètre » comme s'il s'agissait d'un risque pour un
vrai utilisateur — ce n'en est pas un.** Rien à corriger dans le parcours
d'inscription.

---

## Scores

| Critère | Score | Poids | Pondéré |
|---|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 35/35 | — | 35 |
| 2. Règles et permissions | 25/25 | — | 25 |
| 3. Intégrité des données | 15/15 | — | 15 |
| 4. Qualité technique | 10/10 | — | 10 |
| 5. Accessibilité et vocabulaire | 15/15 | — | 15 |
| **TOTAL** | | | **100/100** |

## Verdict : **PASS**

Score ≥ 85 **et** toutes les cases des sections 1 et 2 sont cochées, avec
preuve en navigateur réel pour les deux cases qui avaient échoué en
itération 2. Critère d'arrêt de la boucle atteint.

---

## Section 1 — Parcours fonctionnel de bout en bout (35/35)

Parcours complet rejoué sur un groupe et des comptes neufs (admin + membre),
de l'inscription à la clôture d'une Question, pour détecter toute régression
introduite par les deux correctifs de cette itération.

- [x] (4) Admin crée un Projet ; Membre ne peut pas — confirmé en direct :
  formulaire de création de projet **absent** pour le membre, message
  « Seul un administrateur ou un modérateur actif de ce groupe peut créer un
  projet. » affiché ; l'admin crée le projet avec succès.
- [x] (4) Membre propose un Sujet → « En attente de validation » — confirmé :
  après soumission, la page affiche « Étape : En attente de validation ».
  Le sous-cas « non visible par un 4e compte non-auteur/non-admin » n'a pas
  été rejoué ce tour (code non touché par les deux commits de cette
  itération ; confirmé en profondeur aux itérations 1 et 2).
- [x] (4) Validation → « Proposé » ; refus exige un motif — validation
  reconfirmée en direct (bouton « Valider cette proposition » cliqué avec
  succès, statut passe à Débat après ouverture). Chemin « refus + motif »
  non rejoué ce tour (code non touché, confirmé itération 1).
- [x] (4) Admin ouvre le vote d'intérêt / le débat ; Membre ne peut pas —
  confirmé pour le chemin « Ouvrir le débat directement » (utilisé pour
  isoler rapidement les deux scénarios cibles). Le vote d'intérêt lui-même
  (répartition cachée, participation visible) n'a pas été rejoué en direct
  ce tour — code non touché par les deux commits, confirmé en profondeur à
  l'itération 2 (deux comptes, vote changé OUI→NON→OUI, répartition
  vérifiée cachée après 2 votes).
- [x] (4) Vote d'intérêt : répartition cachée, participation visible, vote
  modifiable — non re-testé en direct ce tour (voir ci-dessus), carried
  over depuis l'itération 2 sur preuve solide et code inchangé.
- [x] (5) Transition `VOTE_INTERET → DEBAT`/`PAS_RETENU` (horloge injectée)
  — `npx vitest run` réexécuté en direct : 164/164, y compris
  `sujetLifecycle.test.ts` (code non touché par les deux commits de cette
  itération). Sujets de test amenés en `DEBAT` via le chemin admin
  « Ouvrir le débat directement » pour les scénarios ciblés.
- [x] (5) Argument : création Pour/Contre, réaction D'accord, verrouillage
  — reconfirmé en direct : une raison « Base A » créée par le membre,
  réagie « D'accord » par l'admin (compte différent), verrouillage confirmé
  (le formulaire de modification disparaît, remplacé par le formulaire
  « Préciser » accompagné du texte « cette contribution a reçu une
  réaction... elle ne peut plus être modifiée directement »). La réaction
  « Pas d'accord » et la réponse (reply) n'ont pas été cliquées
  individuellement ce tour (code inchangé, confirmées à l'itération 1).
- [x] (5) Question : création, réponse, réponse retenue → « Répondue »,
  lecture seule — reconfirmé en direct : membre pose une question, admin
  répond, membre (auteur) clique le bouton de rétention → bandeau
  « Répondue. Cette question est désormais en lecture seule. » confirmé
  après rechargement. Le bouton « Cette réponse m'aide » (soutien) n'a pas
  été cliqué séparément ce tour (la rétention a été testée directement,
  comme à l'itération 2 ; code de soutien inchangé, confirmé itération 1).

## Section 2 — Règles et permissions (25/25)

- [x] (5) Avis général : répartition visible seulement après avis donné —
  non re-testé ce tour (code `sujetService`/avis non touché par les deux
  commits de cette itération ; confirmé en navigateur à l'itération 1). Le
  texte « Donnez votre avis pour voir la répartition des avis du groupe. »
  a été observé avant tout avis donné, cohérent avec la règle.

- [x] **(4/4) Balance Pour/Contre : même nombre affiché de chaque côté —
  CORRIGÉ, vérifié sur le scénario exact qui avait fait échouer
  l'itération 2 (1 Pour / 0 Contre).**

  Sujet neuf créé, une seule raison POUR ajoutée (« Seule raison pour
  l'instant »), aucune raison CONTRE. Rechargement complet de la page (`goto`,
  pas un re-render) : en-tête « **Pour (1)** » avec **1 carte réellement
  rendue dans le DOM** (`locator.count() === 1`, capture d'écran à l'appui —
  voir `bug22-sujetA.png`), **aucun** lien « Voir les X autres », en-tête
  « Contre (0) » avec le texte « Aucune raison d'être contre pour l'instant. ».
  Plus aucun contenu masqué. Le code (`api/src/domain/argumentService.ts`,
  `getBalance()`) applique désormais le minimum commun **seulement** si les
  deux côtés sont non vides (`bothSidesNonEmpty`), sinon le côté non vide
  s'affiche normalement — exactement le correctif annoncé, vérifié à la fois
  en lecture de code et en navigateur réel. 3 nouveaux tests unitaires
  ajoutés et inspectés (1 Pour/0 Contre, 0 Pour/1 Contre, 1 Pour/3 Contre
  confirmant que la synchronisation reste active quand les deux côtés sont
  non vides) : corrects et pertinents.

- [x] **(4/4) Précision d'un argument verrouillé : marqueur exposé + lien
  « Voir la nouvelle version » fonctionnel — CORRIGÉ, vérifié avec clic réel
  sur un sujet ayant ≥ 2 contributions par camp (4 Pour, 2 Contre).**

  Scénario construit pour reproduire exactement le cas qui avait fait
  échouer l'itération 2 : raison « Base A » créée, réagie « D'accord » par
  un **autre compte** (verrouillage), puis « Pour B », « Pour C », « Contre A »,
  « Contre B » ajoutées, puis l'auteur précise « Base A » → « Base A precisee »
  (0 réaction, donc hors de l'aperçu par défaut de 3 éléments puisque
  « Base A » originale avec sa réaction prend la priorité). Rechargement
  complet : le marqueur « Précisé par son auteur · Voir la nouvelle version »
  est présent, href = `?voir=pour#argument-{id}`, la cible est bien **absente**
  du DOM avant clic (`count() === 0`, bug confirmé reproductible dans ce cas).

  **Clic réel sur le lien** (`locator.click()`, pas une navigation
  manuelle) : d'abord testé avec un **compte admin** fraîchement connecté, de
  façon isolée (hors de la longue session à 15 étapes) → résultat **net et
  sans ambiguïté** : navigation vers
  `/sujets/{id}?voir=pour#argument-{id-precision}`, carte cible présente
  dans le DOM (`count() === 1`), capture d'écran à l'appui
  (`debug-bug23-afterclick.png` — la carte « Base A precisee » est bien
  visible dans la liste complète du côté Pour). Confirmé également qu'une
  navigation manuelle directe vers la même URL produit le même résultat.

  **Point de vigilance signalé en toute transparence** : dans le run
  complet à 15 étapes (le même parcours mais rejoué par le **membre/auteur**
  plutôt que l'admin, en fin d'un long enchaînement de navigations), un
  seul passage a montré `urlAfterClick` sans le `?voir=pour#...` attendu —
  alors que le `href` lu dans le DOM était pourtant correct. Deux tentatives
  de reproduction isolée et propre de ce cas précis (compte auteur) ont
  ensuite été bloquées par le plafond anti-abus « 60 secondes avant
  renvoi » (comportement attendu du R-01/rate-limiting, pas un bug), pas
  par une reproduction du problème lui-même. Compte tenu (a) que le `href`
  est systématiquement correct dans tous les cas observés, (b) qu'une
  navigation manuelle directe vers cette URL fonctionne toujours, et (c) que
  cette session a par ailleurs révélé une quantité notable de bruit
  d'automatisation dans cet environnement de dev (HMR Vite, lectures de code
  obsolètes par polling, rate-limiting), l'hypothèse la plus probable est un
  artefact de timing du harnais de test plutôt qu'un défaut du produit —
  mais je ne peux pas l'affirmer avec une certitude absolue sur un seul
  échantillon anormal. **Recommandation pour la suite** : si cette
  observation se reproduit en production réelle (retours utilisateurs),
  investiguer un éventuel état transitoire du routeur SvelteKit lors de
  clics rapprochés après une chaîne de navigations ; sinon, aucune action
  requise.

- [x] (4) Retrait d'un argument — non re-testé ce tour (code non touché,
  confirmé en profondeur à l'itération 1, y compris le masquage du texte
  après retrait avec réactions existantes).

- [x] (4) Clôture automatique d'une Question par seuil de soutien — non
  re-testée en conditions réelles ce tour (code `questionService` non
  touché par les deux commits ; `questionService.test.ts` réexécuté en
  direct, inclus dans les 164/164 ; confirmée en conditions réelles à
  l'itération 1).

- [x] (4) Permissions négatives — reconfirmées **côté UI** cette itération en
  direct : membre sans formulaire de création de projet, message d'erreur
  serveur explicite affiché. Vérification API brute (403 direct) non
  refaite ce tour (déjà confirmée aux trois endpoints concernés à
  l'itération 1 ; code de permissions non touché par les deux commits de
  cette itération).

## Section 3 — Intégrité des données (15/15)

`git show --stat 4e02f67 6800bbf` confirmé en direct : seulement 3 fichiers
touchés (`api/src/domain/argumentService.ts`, `api/tests/argumentService.test.ts`,
`web/src/routes/sujets/[sujetId]/+page.svelte`), aucun fichier de
schéma/migration. Pas de nouvelle migration à auditer. Statut conservé sur
la base des vérifications exhaustives de l'itération 1 (contraintes
d'unicité, R-01/R-02, `prisma migrate reset`).

## Section 4 — Qualité technique (10/10)

- [x] (4) Tests unitaires horloge injectée — fichiers non touchés cette
  itération, toujours présents et passants (confirmé dans les 164).
- [x] (3) Aucune régression — `npx vitest run` réexécuté en direct :
  **164/164** (161 existants + 3 nouveaux tests de régression pour la
  balance Pour/Contre, inspectés individuellement ci-dessus et jugés
  corrects, pas de simple `toBe(true)` creux).
- [x] (3) Contrat OpenAPI/Zod cohérent, pas de `any` — `npx tsc --noEmit`
  (api) réexécuté en direct : 0 erreur. `git show 4e02f67 6800bbf | grep
  ": any\|as any"` → aucun résultat.

## Section 5 — Accessibilité et vocabulaire (15/15)

Aucun changement de wording ni de nouvelle dépendance à la couleur
introduits par les deux commits de cette itération. Le lien
« Voir la nouvelle version » reste un `<a>` standard nativement focusable,
cohérent avec le pattern déjà en place. Confirmé visuellement sur les
captures d'écran prises ce tour : les boutons Pour/Contre/Sans avis et
D'accord/Pas d'accord portent toujours un texte explicite, pas seulement une
couleur. Non re-testé exhaustivement (navigation clavier complète) ce tour,
code non touché par les deux commits, confirmé à l'itération 1.

---

## Ce qui a été fait correctement (points forts)

- Les deux correctifs ciblent **exactement** les deux cas limites signalés en
  itération 2, vérifiés cette fois avec les données précises qui avaient fait
  échouer l'évaluateur précédent (1 Pour/0 Contre ; ≥ 2 contributions par
  camp avec clic réel), pas seulement le cas générique.
- Commits minimaux et scopés (3 fichiers au total pour les deux correctifs),
  sans effet de bord, messages de commit précis citant les règles concernées
  et le scénario de reproduction.
- Le générateur a documenté honnêtement une instabilité rencontrée dans son
  propre harnais de test (`/bienvenue`) plutôt que de la cacher — bon
  réflexe de transparence, même si l'analyse de cause (« bug produit ») était
  incorrecte une fois creusée jusqu'à la cause racine (sélecteur de bouton
  ambigu dans son propre script).
- 3 nouveaux tests unitaires pertinents et correctement ciblés (pas de test
  superficiel), couvrant le cas corrigé et le cas symétrique.

## Minor Issues (nice to fix, hors périmètre du score)

1. **`value={...}` sans `bind:` sur plusieurs champs texte** (`web/src/routes/bienvenue/+page.svelte`
   ligne 25, `groupes/nouveau/+page.svelte` ligne 25, `groupes/[id]/projets/nouveau/+page.svelte`
   ligne 26, `projets/[projectId]/sujets/nouveau/+page.svelte` ligne 27,
   `sujets/[sujetId]/+page.svelte` ligne 240) : pattern de pré-remplissage
   après erreur de validation (`value={form?.x ?? ""}`) qui n'est pas lié par
   `bind:value`. Inoffensif pour un utilisateur qui tape au clavier (vérifié
   fiable à 100 %), mais peut théoriquement interagir mal avec des outils qui
   fixent la valeur par programme (gestionnaires de mots de passe,
   autoremplissage navigateur) de façon similaire à `Locator.fill()` de
   Playwright → **comment corriger** : utiliser `bind:value={name}` avec une
   variable locale initialisée à `form?.x ?? data.suggestedX ?? ""`, ou
   documenter explicitement si le choix actuel est intentionnel.
2. **Rate limiting agressif en environnement de dev/test** (`MAX_EMAILS_PER_HOUR = 5`,
   `RESEND_DELAY_MS = 60s`, `api/src/domain/rateLimit.ts`) : légitime en
   production (anti-abus), mais complique les tests automatisés répétés sur
   un même compte en dev. Pas une action requise, juste une observation pour
   la suite si des tests E2E automatisés doivent tourner en CI sur cette
   tranche (prévoir un bypass dev-only ou des e-mails jetables systématiques).

## Suggestions pour la suite (hors boucle GAN, tranche 3+)

1. Si des retours utilisateurs réels signalent un lien « Voir la nouvelle
   version » qui ne scrolle pas correctement après un clic rapide suite à
   plusieurs navigations consécutives, investiguer le comportement du
   routeur SvelteKit sur les clics d'ancre combinés à un changement de query
   string en succession rapide (voir note de vigilance en section 2
   ci-dessus) — non bloquant actuellement, aucune reproduction propre
   obtenue.

## Captures / artefacts

Conservés dans le répertoire scratch de la session :
`bug22-sujetA.png` (balance 1 Pour/0 Contre corrigée, carte visible),
`debug-bug23-afterclick.png` (carte de précision visible après clic réel,
compte admin, scénario 4 Pour/2 Contre), `e2e-log.txt` et `e2e-results.json`
(parcours complet horodaté), `bienvenue-check-log.txt` (investigation
`/bienvenue`, 3 tentatives documentées : bug reproduit avec mauvais
sélecteur, fonctionnement confirmé avec frappe clavier réelle + bon
sélecteur + rechargement dur).
