# Évaluation — Itération 001

## Mode d'évaluation

**Atteint : `playwright` (navigateur réel, headless Chromium 1.64, piloté par un script Node dédié).**

Les outils MCP Playwright n'étaient pas exposés dans cet environnement d'évaluateur (aucun
outil `mcp__playwright__*` disponible). Plutôt que de dégrader vers un mode `screenshot` ou
`code-only`, j'ai installé Playwright (npm, dans un répertoire scratch, hors du dépôt) et écrit
un script Node pilotant un vrai Chromium contre les deux serveurs de dev déjà lancés par le
générateur (API `:3001`, Web `:3000`). Toutes les actions décrites ci-dessous (clics, saisies de
formulaire, navigations, lecture de cookies de session réels, captures d'écran) ont donc été
exécutées dans un navigateur réel, pas simulées. C'est cette méthode qui a permis de découvrir le
bug critique détaillé plus bas — un test par requêtes HTTP directes (comme l'a fait le
générateur, cf. `generator-state.md`) ne l'aurait pas révélé, car il dépend précisément du
comportement de rendu/relance de SvelteKit après une action de formulaire échouée.

Les deux serveurs répondaient (`/health` → 200, `/connexion` → 200) ; je n'ai pas eu besoin de
les redémarrer. J'ai utilisé `.devdata/api.log` (déjà configuré par le générateur,
`MAIL_DRIVER=console`) pour récupérer codes et liens en temps réel, et une connexion Prisma
directe ainsi que `psql`/`createdb`/`dropdb` (PostgreSQL 18 client trouvé sur la machine) pour
inspecter la base et revalider les migrations sur une base vierge.

27 captures d'écran sont dans `gan-harness/screenshots/` (`01-...` à `27-...`), nommées dans
l'ordre du scénario ; celles contenant `BUG` documentent le défaut critique.

## Scores

| Section | Points obtenus | Points max |
|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 40 | 40 |
| 2. Règles de sécurité de l'authentification | 20 | 25 |
| 3. Intégrité des règles métier | 15 | 15 |
| 4. Qualité technique | 8.5 | 10 |
| 5. Accessibilité de base | 10 | 10 |
| **TOTAL** | **93.5** | **100** |

## Verdict : **FAIL**

Le score numérique (93.5/100) dépasse largement le seuil de 85, mais le critère d'arrêt de la
boucle est une conjonction (`gan-harness/eval-rubric.md` ligne 44) :

> **Passage** : score ≥ 85 **ET** aucune case non cochée dans les sections 1 et 2.

La section 2 a **une case non cochée** (2.4, rate limiting — voir ci-dessous), donc le verdict est
**FAIL** malgré un score élevé. C'est une implémentation globalement très solide, trahie par un
bug ponctuel mais sévère et à large rayon d'action dans une seule fonction `load()`.

---

## Détail des cases, section par section

### 1. Parcours fonctionnel de bout en bout (40/40) — toutes les cases cochées

- [x] **(10) Demande de code → code reçu → connexion réussie.** Testé en direct : saisie de
  l'e-mail sur `/connexion`, code à 6 chiffres récupéré dans les logs API, saisi sur
  `/connexion/code`, connexion effective (redirection vers `/bienvenue`). Captures
  `01-connexion-page.png` → `04-after-correct-code.png`.
- [x] **(5) Lien instantané alternatif, même demande que le code (R-111).** Testé via une demande
  dédiée : `GET /auth/verify-link` répété (2×) reste à 200 sans effet de bord ; clic explicite sur
  « Me connecter » (page `/connexion/confirmer`) → `POST /auth/consume-link` → session créée
  (`GET /me` passe de 401 à 200) ; tentative ultérieure du **code** de la même demande → rejetée
  (400), confirmant que lien et code partagent bien une seule demande. Captures `16-17`.
- [x] **(5) Nom obligatoire avant `/groupes` (R-120).** Tentative de navigation directe vers
  `/groupes` juste après la connexion (avant saisie du nom) → redirigé vers `/bienvenue` à chaque
  fois. Capture `06-attempt-bypass-groupes-without-name.png`.
- [x] **(5) Création de groupe « Village » → créateur Administrateur (R-251).** Groupe créé via
  `/groupes/nouveau`, redirection automatique vers `/groupes/[id]/inviter` (page réservée aux
  administrateurs actifs), et `/groupes` affiche bien « Administrateur · Aucune nouveauté ».
  Capture `13-groupes-list-admin.png`.
- [x] **(5) Génération d'un lien d'invitation par l'administrateur.** Lien généré et affiché dans
  un champ en lecture seule, format `http://localhost:3000/rejoindre/<token>`. Capture
  `15-inviter-page-after.png`.
- [x] **(5) Second utilisateur rejoint via le lien → En attente → validé → Actif.** Parcours
  complet avec un deuxième compte (e-mail et contexte navigateur distincts) : contexte
  d'invitation affiché anonymement, connexion par code, retour automatique sur
  `/rejoindre/[token]`, clic « Demander à rejoindre » → statut affiché « en attente de validation » ;
  côté admin, la demande apparaît dans `/groupes/[id]/membres` avec nom et e-mail du demandeur,
  clic « Valider l'adhésion » → la demande disparaît de la liste des demandes en attente. Captures
  `18` → `26`.
- [x] **(5) `/groupes` liste bien les groupes de l'utilisateur connecté.** Vérifié pour les deux
  comptes après validation : l'admin voit « Administrateur », le second membre voit « Membre ».
  Captures `27-member-groupes-list.png` et texte capturé pour l'admin.

### 2. Règles de sécurité de l'authentification (20/25) — une case non cochée

- [x] **(5) Code et token hachés, jamais en clair (R-113).** Vérifié par lecture directe de la
  table `AuthRequest` via Prisma (hors application) : `codeHash` et `linkTokenHash` sont des
  chaînes hexadécimales de 65 caractères (HMAC-SHA256), jamais le code à 6 chiffres ni le token
  brut.
- [x] **(5) Message identique, e-mail inconnu ou non (R-110).** Comparé le HTML rendu de
  `/connexion/code` après saisie d'un e-mail jamais vu vs. d'un e-mail qui sera utilisé pour un
  compte réel juste après : message structurellement identique (seule l'adresse e-mail affichée
  change, le gabarit est le même). Confirmé aussi par lecture du code : `requestCode()` ne touche
  jamais la table `User` avant de répondre. Captures `02` et `03`.
- [x] **(5) Lien non consommé par un simple GET automatique (R-114).** `GET /auth/verify-link`
  appelé deux fois de suite reste 200 sans effet ; chargement de la page
  `/connexion/confirmer?token=...` seul → `GET /me` reste à 401 (pas de session créée) ; seul le
  clic explicite sur le bouton « Me connecter » déclenche `POST /auth/consume-link` et crée la
  session. Très bien implémenté, avec un commentaire explicite dans le code expliquant la
  protection anti-antivirus de messagerie.
- [ ] **(5) Rate limiting respecté : 5 tentatives, 60 s avant renvoi, 5 e-mails/heure.** **NON
  COCHÉ — voir le bug critique détaillé ci-dessous.** La logique serveur est correcte et a été
  vérifiée par appels API directs (5 codes erronés → `TOO_MANY_ATTEMPTS`, puis le bon code est
  lui-même rejeté). Mais testée **via le vrai navigateur**, la fonctionnalité est **inutilisable** :
  saisir un code erroné, ou cliquer sur « Renvoyer l'e-mail » moins de 60 s après l'envoi,
  renvoie silencieusement l'utilisateur sur une page `/connexion` vierge, sans aucun message
  d'erreur, sans son adresse e-mail pré-remplie — rien n'indique qu'une tentative a eu lieu ni
  pourquoi elle a échoué. Voir reproduction détaillée plus bas.
- [x] **(5) Expiration 15 min et usage unique (code OU lien).** L'usage unique a été vérifié en
  direct (R-111 ci-dessus : le code est invalidé après usage du lien). Le délai de 15 minutes
  (`AUTH_REQUEST_TTL_MS`) est correct dans le code et couvert par les tests unitaires existants
  (`tests/rateLimit.test.ts`, 11 tests, tous verts) ; je ne l'ai pas re-testé en conditions réelles
  (attente de 15 minutes non réalisée dans cette session), d'où une vérification partiellement
  statique sur ce sous-point précis, mais la mécanique d'usage unique — le cœur de la règle — est
  confirmée dynamiquement.

#### Bug critique — reproduction exacte

**Symptôme observé (navigateur réel, deux fois, avec deux e-mails dédiés et jamais réutilisés) :**

1. Aller sur `/connexion`, saisir un e-mail, cliquer « Continuer avec mon e-mail » → arrivée sur
   `/connexion/code?email=...`, code visible dans les logs.
2. Saisir un code **erroné** (ou cliquer immédiatement sur « Renvoyer l'e-mail », moins de 60 s
   après l'envoi) et valider.
3. **Résultat observé** : redirection silencieuse vers `/connexion` **vierge** (aucun champ
   pré-rempli, aucun message « Code incorrect, il vous reste N essais. », aucun message
   « Veuillez attendre avant de demander un nouvel e-mail. »). L'utilisateur doit tout
   recommencer, sans comprendre ce qui s'est passé. Captures `09-BUG-after-one-wrong-code.png` et
   `10-BUG-after-immediate-resend.png`.

**Cause racine (confirmée par lecture du code et par `curl` avec les en-têtes d'un vrai
navigateur, sans JavaScript) :**

Dans `web/src/routes/connexion/code/+page.server.ts` :
```ts
export const load: PageServerLoad = async (event) => {
  ...
  const email = event.url.searchParams.get("email");
  if (!email) throw redirect(303, "/connexion");   // <-- déclenché à tort
  ...
};
```
Les formulaires de cette page utilisent des actions nommées sans porter l'e-mail dans leur URL
d'action :
```svelte
<form method="post" action="?/verify">   <!-- pas de &email=... -->
<form method="post" action="?/resend">   <!-- pas de &email=... -->
```
Or en SvelteKit, l'URL cible d'une action nommée (`?/verify`) **remplace entièrement** la chaîne
de requête de la page courante : après soumission, l'URL devient `/connexion/code?/verify` (plus
aucun paramètre `email`). Quand l'action échoue (`fail(400, ...)`, ce qui est le cas pour un code
erroné, un renvoi trop rapide, un code expiré ou déjà utilisé), SvelteKit ré-exécute `load()` pour
construire la page de réponse — et comme `email` est absent de cette URL, `load()` déclenche sa
redirection de garde vers `/connexion`, qui **écrase la réponse d'échec et son message d'erreur**.

Confirmé indépendamment par `curl` (sans JS, en-tête `Accept: text/html` pour imiter une vraie
soumission de formulaire navigateur) :
```
POST /connexion/code?/verify  (code=000000, mauvais)
→ HTTP/1.1 303 See Other
  location: /connexion
```
Le message d'erreur **existe bel et bien côté serveur** (`"Code incorrect, il vous reste 4
essais."`, confirmé en inspectant la réponse JSON brute de l'action), mais n'atteint jamais le
navigateur dans le flux normal sans JavaScript.

**Portée du bug** : ce n'est pas spécifique à l'environnement de dev (ce n'est pas un problème de
hot-reload Vite) — c'est une erreur de routage SvelteKit pure, qui se reproduira à l'identique en
build de production. Elle touche **toutes** les réponses d'échec de `/connexion/code` : code
erroné, trop de tentatives, code expiré, code déjà utilisé, et renvoi trop rapide — potentiellement
le scénario d'erreur le plus fréquent de toute l'application (une simple faute de frappe sur 6
chiffres).

**Correctif suggéré (minimal)** : porter l'e-mail dans l'URL des deux actions nommées, par
exemple dans `web/src/routes/connexion/code/+page.svelte` :
```svelte
<form method="post" action="?/verify&email={encodeURIComponent(data.email)}">
<form method="post" action="?/resend&email={encodeURIComponent(data.email)}">
```
(ou, plus robuste, ne pas faire dépendre `load()` d'un paramètre d'URL pour cette page et
s'appuyer sur un cookie de demande en cours côté serveur). Après correctif, revérifier que les 5
sous-scénarios listés ci-dessus (erroné / trop de tentatives / expiré / déjà utilisé / renvoi
trop rapide) affichent bien leur message respectif sans perte de contexte.

### 3. Intégrité des règles métier (15/15) — toutes les cases cochées

- [x] **(5) Contrainte unique (userId, groupId) (R-02).** `@@unique([userId, groupId])` présent
  dans `schema.prisma` (contrainte réelle en base, pas seulement applicative). Testé en direct :
  un second appel `POST /invitations/:token/join` pour un membre déjà Actif renvoie 200 de façon
  idempotente (pas de doublon, pas d'erreur).
- [x] **(5) Seul un Administrateur peut inviter / valider.** Testé avec le second compte
  (statut Membre, pas administrateur) : `/groupes/[id]/inviter` et `/groupes/[id]/membres`
  affichent tous deux « Seul un administrateur actif de ce groupe peut... » au lieu du contenu
  protégé ; en direct sur l'API, `POST /groups/:id/invitations` sans session → 401, avec une
  session non-admin → 403. Captures `23` et `24`.
- [x] **(5) Invitation désactivable et expirable par l'administrateur (R-03).** Testé en direct
  (scénario dédié) : génération d'un lien, vérification qu'il fonctionne, clic sur « Désactiver ce
  lien » côté admin → message de confirmation « Ce lien a été désactivé ; il ne peut plus être
  utilisé. » ; re-visite du **même** lien par un visiteur anonyme → « Cette invitation n'est plus
  valide. Demandez-en une nouvelle à l'administrateur du groupe. ». Fonctionne parfaitement.

### 4. Qualité technique (8.5/10)

- [x] **(4) Contrat OpenAPI cohérent, pas de `any`.** `grep` sur `api/src` et `web/src` : aucune
  occurrence de `: any`, `<any>` ou `as any`. Le web importe directement les schémas Zod de l'API
  via le workspace npm (`@laccord/api/contract`). `npm run --workspace=api build` (tsc) et
  `npm run --workspace=web check` (svelte-check) passent tous les deux avec 0 erreur, 0
  avertissement.
- [x] **(3) Migrations Prisma rejouables.** Revérifié indépendamment : créé une base PostgreSQL
  vierge (`createdb laccord_eval_fresh`), lancé `prisma migrate deploy` dessus → la migration
  unique `20261009165854_init` s'applique proprement, confirmé « All migrations have been
  successfully applied. ».
- [~] **(1.5/3) `docker-compose up` sans intervention manuelle.** **Non vérifiable dans cet
  environnement d'évaluation** : Docker n'est pas installé ici non plus (`docker: command not
  found`), exactement la même contrainte que celle documentée par le générateur. Le fichier
  `docker-compose.yml` est syntaxiquement standard (3 services, healthcheck Postgres, migrations
  automatiques au démarrage du conteneur `api`), mais je ne peux pas confirmer qu'il démarre
  réellement sans intervention — crédit partiel accordé sur la base de la revue de code
  uniquement, pas d'une exécution réelle.

### 5. Accessibilité de base (10/10) — toutes les cases cochées

- [x] **(3) Labels associés correctement.** Vérifié sur toutes les pages testées : chaque
  `<input>` a un `<label for="...">` correspondant à son `id` (e-mail, code, nom, nom de groupe).
- [x] **(3) Code à 6 chiffres = un seul champ.** `<input id="code" ...>` unique avec label
  explicite « Code de connexion, 6 chiffres », `inputmode="numeric"`, `pattern="[0-9]{6}"`,
  `autocomplete="one-time-code"` — annoncé comme un seul champ par un lecteur d'écran, pas 6
  cases séparées. Un commentaire dans le code source cite explicitement le RGAA 2.11 comme
  justification de ce choix.
- [x] **(2) Navigation clavier complète.** Testé en direct avec de vraies pressions `Tab` sur
  `/connexion` : premier arrêt sur le lien d'évitement (« Aller au contenu », devient visible au
  focus), puis le champ e-mail, puis le bouton de soumission — ordre logique, pas de piège au
  clavier.
- [x] **(2) Messages d'erreur explicites, pas de couleur seule.** Les messages d'erreur observés
  et fonctionnels (nom de groupe trop court, demande refusée côté non-admin, lien d'invitation
  expiré/désactivé) sont tous du texte avec `role="alert"`, jamais une indication de couleur
  seule. **Réserve** : à cause du bug critique de la section 2, le message d'erreur du code
  (« Code incorrect, il vous reste N essais. ») — pourtant bien écrit et accessible dans son
  composant — n'atteint en pratique jamais l'utilisateur sur ce parcours précis ; je garde la
  case cochée car le *patron* d'affichage des erreurs est correct partout où il s'exécute
  réellement, mais ce point mérite d'être revérifié après correction du bug.

---

## Bugs et écarts, classés par sévérité

### Critique (bloque le passage)

1. **Perte totale du message d'erreur et du contexte e-mail sur `/connexion/code` après tout
   échec (code erroné, renvoi trop rapide, et vraisemblablement code expiré/déjà utilisé).**
   Reproduction exacte ci-dessus (section 2). Fichier en cause :
   `web/src/routes/connexion/code/+page.server.ts`, fonction `load()`, combinée aux attributs
   `action="?/verify"` / `action="?/resend"` dans `+page.svelte` du même dossier qui ne portent
   pas l'e-mail dans l'URL de l'action. Correctif suggéré ci-dessus.

### Majeur

Aucun identifié en dehors du point critique ci-dessus.

### Mineur

1. **`docker-compose.yml` jamais exécuté réellement** (ni par le générateur, ni par moi — Docker
   absent des deux environnements). Le fichier semble correct à la lecture mais reste
   non-vérifié à l'exécution. À tester dès qu'un environnement avec Docker est disponible.
2. **Expiration à 15 minutes non re-testée en conditions réelles** (seulement via code + tests
   unitaires existants) faute de pouvoir attendre 15 minutes dans cette session. Risque jugé
   faible : la constante et son point d'application sont triviaux et couverts par
   `tests/rateLimit.test.ts`.
3. Pendant l'investigation, j'ai observé qu'une saisie de formulaire **extrêmement rapide
   immédiatement après une navigation `goto()` programmatique** (avant la fin de l'hydratation
   Svelte) pouvait occasionnellement vider un champ non contrôlé (`value={...}` sans
   `bind:value`) sur `/groupes/nouveau`. Ce n'est **pas retenu comme un bug produit** : il ne
   s'est jamais reproduit une fois une attente réaliste (quelques centaines de ms après
   chargement, bien en-deçà du temps de frappe humain) ajoutée dans le script de test ; je
   mentionne ce point uniquement par souci de transparence méthodologique.

---

## Ce qui a bien fonctionné (point fort de cette itération)

- Le cœur métier (hachage, permissions, unicité, transitions de statut, R-114/R-111) est
  implémenté avec beaucoup de soin et se comporte exactement comme spécifié une fois qu'on
  parvient à l'exercer. La désactivation d'invitation, en particulier, fonctionne parfaitement du
  premier coup.
- 54 tests Vitest côté API (logique métier pure) + 9 côté web, tous verts ; `tsc` et
  `svelte-check` propres ; aucun `any` dans le code source.
- Accessibilité manifestement pensée dès la conception (lien d'évitement, labels, champ de code
  unique avec justification RGAA en commentaire, tableau avec en-têtes `scope="col"` pour les
  demandes d'adhésion).
- Le bug trouvé est de nature précise et localisée (une fonction `load()`), pas un signe de
  fragilité générale — mais il illustre exactement pourquoi un test par requêtes HTTP directes
  (ce que le générateur a fait, faute de Docker/Playwright dans son environnement) ne suffit pas :
  il ne peut pas détecter une redirection SvelteKit déclenchée par l'absence d'un paramètre
  d'URL après une action de formulaire échouée, puisque ce chemin dépend du cycle
  `action → load() → rendu` propre au framework.

## Suggestions concrètes pour la prochaine itération

1. **Corriger le bug critique** (voir correctif suggéré ci-dessus) puis **ajouter un test
   automatisé qui l'aurait empêché** : un test Playwright (ou à défaut un test d'intégration
   SvelteKit qui exécute réellement `load()` après un retour `fail()` d'action) soumettant un
   code erroné et vérifiant que l'URL reste `/connexion/code` avec le message d'erreur visible.
   C'est exactement la classe de régression que les 63 tests Vitest actuels ne peuvent pas
   couvrir puisqu'ils testent la logique métier en isolation, jamais le routage SvelteKit.
2. Une fois corrigé, revérifier manuellement (ou via Playwright) les **5 sous-scénarios
   d'échec** de `/connexion/code` : code erroné, 5e tentative (verrouillage), code expiré, code
   déjà utilisé, renvoi trop rapide — chacun doit afficher son message spécifique sans perdre le
   contexte e-mail.
3. Si un environnement avec Docker devient disponible, vérifier `docker compose up --build` de
   bout en bout au moins une fois avant la prochaine évaluation.
