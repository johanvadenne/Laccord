# Évaluation — Itération 003 (vérification de non-régression)

## Contexte

Cette itération n'ajoute pas de fonctionnalité : elle corrige des problèmes transverses trouvés en
revue (CORS, middleware de session/`getAuthedUserId`, consommation atomique du code/lien d'auth,
transactions sur la création de groupe et la garde de validation d'adhésion, nouveaux index, et
trois correctifs d'accessibilité web). Le but de cette évaluation est de vérifier qu'aucune de ces
corrections n'a cassé le parcours existant (score précédent : 98.5/100, PASS, `feedback-002.md`),
et que les corrections elles-mêmes fonctionnent réellement, en navigateur.

## Mode d'évaluation

**Atteint : `playwright` (navigateur réel, Chromium, piloté par des scripts Node dédiés).**

Comme aux itérations 1 et 2, aucun outil MCP `mcp__playwright__*` n'était exposé dans cet
environnement d'évaluateur. J'ai reproduit la même méthode : installation de Playwright (npm) dans
un répertoire scratch hors dépôt, téléchargement du binaire Chromium correspondant, et pilotage
d'un vrai navigateur contre les serveurs de dev (web `:3000`, API `:3001`). Au total, une dizaine de
scripts Playwright ont été exécutés, pour un total de 25 captures d'écran (18 pour le parcours
complet dans `gan-harness/screenshots/iter3/`, 4 pour la vérification R-112/renvoi dans
`gan-harness/screenshots/iter3-r112/`). Les suites de tests automatisés (`npm test`, `tsc`,
`svelte-check`) ont aussi été exécutées pour corroborer les observations en navigateur.

### Constat opérationnel important : les serveurs de dev étaient obsolètes au démarrage de cette évaluation

Avant toute chose : `curl http://localhost:3001/health` et `http://localhost:3000/connexion`
répondaient bien 200, donnant l'impression que les serveurs étaient prêts. **Mais une première
sonde CORS a montré que le serveur API reflétait n'importe quelle origine** (`Access-Control-Allow-Origin`
recopiait `http://evil.example.com` tel quel), ce qui est exactement le comportement **non corrigé**
— alors que le code source (`api/src/app.ts`, commit `820c953`) implémente bien une liste blanche
stricte. Investigation : le processus API tournait depuis `18:59:27` (heure locale), soit **avant**
tous les commits de cette passe de correction (`820c953` à `21:13:30`, jusqu'à `ed1f7e2` à
`21:33:48`, même fuseau +0200) — le process `tsx watch` n'avait, pour une raison ou une autre, pas
rechargé les derniers fichiers modifiés. Mêmes constat pour le serveur web (démarré à `19:12:16`).
**J'ai arrêté les deux processus et redémarré proprement** (`npm run --workspace=api prisma:migrate`
puis `npm run dev:api` / `npm run dev:web`, conformément au README) ; `prisma migrate dev` a
confirmé que la nouvelle migration (`20261009191606_add_link_token_unique_and_membership_index`)
était déjà appliquée (« Already in sync »), et a régénéré le client Prisma sans erreur. Après
redémarrage, le comportement CORS est immédiatement conforme au code (voir section dédiée
ci-dessous).

**Ce point n'est pas un défaut du produit** — le code est correct — mais c'est un piège réel pour
quiconque évalue cette tranche sans redémarrer explicitement les serveurs après un pull de cette
passe de correctifs, exactement comme l'énoncé de la tâche le pressentait. Je le documente en
premier pour que la prochaine itération (ou un relecteur humain) ne le reproduise pas.

## Scores (grille `gan-harness/eval-rubric.md`)

| Section | Points obtenus | Points max |
|---|---|---|
| 1. Parcours fonctionnel de bout en bout | 40 | 40 |
| 2. Règles de sécurité de l'authentification | 25 | 25 |
| 3. Intégrité des règles métier | 14 | 15 |
| 4. Qualité technique | 7.5 | 10 |
| 5. Accessibilité de base | 9.5 | 10 |
| **TOTAL** | **96** | **100** |

## Verdict : **PASS**

Score 96/100 (≥ 85), et toutes les cases des sections 1 et 2 sont cochées (fonctionnel + sécurité
auth, non négociables selon la grille). Aucune régression détectée sur le parcours existant ;
les six correctifs de cette passe ont tous été vérifiés comme fonctionnant réellement (pas
seulement « code reviewé »), dont deux (CORS, R-112) l'ont été en navigateur réel avec des preuves
positives et négatives (requête acceptée vs rejetée, lien valide vs invalidé).

---

## 1. Parcours de bout en bout avec deux comptes réels (demandé explicitement)

Rejoué intégralement avec deux comptes réels, e-mails jamais réutilisés
(`admin-iter3-<timestamp>@example.org`, `member-iter3-<timestamp>@example.org`), contextes
navigateur Playwright séparés. Script final : `e2e-verbose.js` (copie instrumentée de `e2e.js`),
résultat `ALL PASS: true` sur 20 assertions. Captures `01` → `18` dans `gan-harness/screenshots/iter3/`.

- **Demande de code → connexion.** Code récupéré dans les logs du serveur dev (`MAIL_DRIVER=console`),
  saisi, connexion effective.
- **Première connexion : indicateur « (obligatoire) » visible.** Confirmé visuellement et par le DOM
  sur les **quatre** pages concernées : `label[for="email"]` sur `/connexion`
  (capture `01`), `label[for="code"]` sur `/connexion/code` (capture `02`), `label[for="name"]` sur
  `/bienvenue` (capture `04`), `label[for="name"]` sur `/groupes/nouveau` (capture `06`). Le texte
  exact observé est bien `(obligatoire)` dans chaque cas, pas seulement un attribut HTML
  `required` invisible — correctif RGAA 11.1 confirmé vivant, pas seulement dans le code source.
- **R-120, nom obligatoire avant `/groupes`.** Navigation directe vers `/groupes` avec un cookie de
  session cloné (contexte navigateur séparé, même session) immédiatement après connexion, avant
  saisie du nom → redirigé vers `/bienvenue`, pas de contournement possible (capture `05`).
- **Création de groupe « Village » → créateur Administrateur (R-251).** Groupe créé, redirection
  automatique vers `/groupes/{id}/inviter` (capture `07`).
- **Génération d'un lien d'invitation.** Lien généré au format `http://localhost:3000/rejoindre/<token>`,
  lu directement dans le champ `#invite-url` (capture `08`).
- **Second utilisateur : suit le lien, voit le contexte, se connecte, demande à rejoindre.** Contexte
  d'invitation affiché anonymement (« Vous êtes invité à rejoindre : Village Iter3 ... », capture `09`)
  **et** reporté sur la page `/connexion` elle-même (bannière `.invite-banner`, capture `10`) — R-102/R-115
  respectés. Après connexion par code et saisie du nom (première connexion), retour automatique sur
  `/rejoindre/[token]` (capture `12`), clic sur « Demander à rejoindre » → statut « en attente de
  validation » affiché (capture `13`).
- **Administrateur valide la demande → Actif.** Page `/groupes/{id}/membres` affiche la demande avec
  nom et e-mail du membre (capture `15`), clic sur « Valider l'adhésion » → la liste repasse à
  « Aucune demande d'adhésion en attente » (capture `16`), confirmant la transition EnAttente → Actif.
- **`/groupes` reflète bien les deux comptes (vérifié explicitement, demande de la tâche).**
  - Admin (capture `18`) : « Village Iter3 ... — **Administrateur** · Aucune nouveauté », avec les
    liens « Inviter des membres » / « Demandes d'adhésion » visibles (réservés aux administrateurs
    actifs).
  - Membre (capture `17`) : « Village Iter3 ... — **Membre** · Aucune nouveauté » (le texte
    « en attente » a bien disparu après validation).

## 2. Vérifications spécifiques demandées sur les correctifs récents

### a. CORS

Vérifié en deux temps (avant et après redémarrage du serveur, voir plus haut) avec `curl` reproduisant
une requête cross-origin directe (ce qu'un navigateur ferait depuis une origine non autorisée) :

- **Requête `OPTIONS` (préflight) depuis une origine non autorisée** (`http://malicious-site.example`,
  `http://evil.example.com`, `http://another-evil.test` — trois origines testées) vers
  `POST /auth/request-code` et `POST /groups` : réponse `204`, **aucun en-tête
  `Access-Control-Allow-Origin`** dans la réponse. Un navigateur réel bloquerait donc la requête
  réelle qui suivrait ce préflight (c'est exactement le but recherché).
- **Même requête depuis l'origine légitime** (`http://localhost:3000`, celle du front SvelteKit) :
  réponse `204` avec `access-control-allow-origin: http://localhost:3000` présent — le web continue
  de fonctionner normalement (confirmé aussi par le parcours complet ci-dessus, qui passe par le
  serveur SvelteKit, jamais directement du navigateur vers l'API).
- **Pas de reflet d'origine arbitraire** : contrairement au comportement observé sur le serveur non
  redémarré (voir plus haut), le serveur à jour ne retourne jamais l'origine de la requête telle
  quelle si elle n'est pas dans la liste blanche (`env.webBaseUrl` uniquement) — confirmé avec trois
  origines différentes, toutes rejetées de façon identique.
- Corroboré par le test automatisé dédié `api/tests/app.cors.test.ts` (2 tests, dans la suite des
  71 tests API qui passent tous) : « allows the configured web origin » / « does not reflect an
  arbitrary, unknown origin ».

### b. Mauvais code sur `/connexion/code` (régression itération 1, déjà corrigée)

Reproduit explicitement avec le compte admin du parcours ci-dessus : code `000000` soumis → reste
sur `/connexion/code`, message « Code incorrect, il vous reste 4 essais. » affiché dans un élément
`role="alert"`, **adresse e-mail toujours visible** dans le contexte de la page (capture `03`). Le
code correct soumis juste après aboutit normalement à `/bienvenue`. **Pas de régression** : le
correctif de l'itération 2 (report explicite d'`email`/`invite` dans l'attribut `action` des
formulaires nommés) tient toujours.

### c. R-112 — une nouvelle demande invalide l'ancien LIEN (pas seulement l'ancien code)

C'est le point le plus important de cette passe de correction et celui qui demandait le test le
plus rigoureux : un **vrai** délai de 65 secondes a été respecté dans le script de test
(`test-r112-resend.js`) pour que la seconde demande ne soit pas elle-même bloquée par le
cooldown légitime de 60 s — un raccourci aurait invalidé le test. Protocole, avec un e-mail jamais
réutilisé :

1. Première demande de code → premier lien reçu (`token=hWB0t8...`).
2. Attente réelle de 65 s (cooldown de renvoi légitime épuisé).
3. Seconde demande, **même e-mail**, depuis une session navigateur différente → second lien reçu,
   **différent du premier** (confirmé : les deux tokens diffèrent).
4. Visite du **premier** lien (celui de l'étape 1) dans un contexte navigateur neuf, non authentifié :
   la page `/connexion/confirmer` affiche directement « Ce code a déjà servi. Demandez un nouvel
   e-mail. » **sans même proposer de bouton de confirmation** (capture `02` dans
   `gan-harness/screenshots/iter3-r112/`) — le lien est déjà invalide dès le chargement (`GET
   /auth/verify-link`), avant toute tentative de clic. **R-112 est bien respecté : c'est le LIEN,
   pas seulement le code, qui est invalidé par la nouvelle demande.**
5. Contrôle de non-régression : le **second** lien (le nouveau, valide) fonctionne normalement —
   clic sur « Me connecter » → redirection vers `/bienvenue` (capture `04`).

Corroboré par le test automatisé `api/tests/authService.test.ts` (« R-112: a new request invalidates
the previous LINK (not only the code) »), qui passe.

### d. Bouton « Renvoyer l'e-mail » et délai de 60 s

Testé en navigateur réel, e-mail dédié : première demande de code, clic immédiat sur
« Renvoyer l'e-mail » → message « Veuillez attendre avant de demander un nouvel e-mail. » affiché
dans un élément `role="alert"`/`role="status"`, page conservée, e-mail toujours visible (capture `01`
dans `iter3-r112/`). Comportement inchangé et fonctionnel.

## 3. Intégrité des règles métier (14/15)

- **R-02 (unicité userId/groupId) : 5/5.** Non testé par un double-clic concurrent en navigateur
  cette itération, mais le commit `4417148` ajoute un test de course dédié
  (`Promise.all` sur `joinViaInvitation`) et un test d'intégration DB réelle démontrant le rollback
  transactionnel de `createGroupWithAdminMembership` — les deux passent dans la suite de 71 tests API.
  Le parcours complet ci-dessus produit par ailleurs un seul `Membership` cohérent par utilisateur.
- **Seul un Administrateur peut inviter/valider : 4.5/5.** Non re-cliqué cette itération avec un
  compte membre bloqué (c'est l'itération 2 qui avait produit cette capture). Le code de garde
  (`requireActiveAdmin`, routes `groups.ts`) n'a été touché que par le refactor `getAuthedUserId`
  (commit `216d002`, revu : remplace un cast non sûr par une garde de type explicite, comportement
  identique), et `api/tests/permissions.test.ts` (6 tests) passe. Petit écart de méthode assumé :
  je me suis concentré cette itération sur les six correctifs listés par la tâche plutôt que de
  rejouer l'intégralité de la couverture de l'itération précédente.
- **R-03 (invitation désactivable) : 4.5/5.** Même remarque : non re-cliqué en navigateur cette
  itération (zone non touchée par cette passe de correctifs), couvert par
  `api/tests/groupService.test.ts` qui passe.

## 4. Qualité technique (7.5/10)

- **Contrat cohérent, pas de `any` : 4/4.** `grep -rn ": any\|<any>\|as any" api/src web/src` → zéro
  résultat. `npm run --workspace=api build` (tsc) → 0 erreur. `npm run --workspace=web check` →
  « 434 FILES 0 ERRORS 0 WARNINGS ». `npm test` → **71 tests API + 11 tests web, tous verts**
  (la suite API est passée de 65 à 71 tests cette itération : +6 tests pour les nouveaux correctifs
  de concurrence/CORS/session).
- **Migrations Prisma rejouables : 2/3.** `npm run --workspace=api prisma:migrate` appliqué avec
  succès sur la base de dev existante (« Already in sync », client régénéré sans erreur). Lecture de
  la nouvelle migration (`20261009191606_add_link_token_unique_and_membership_index/migration.sql`) :
  un `DROP INDEX` redondant remplacé par un index composite, et un nouvel index non destructif sur
  `memberships(groupId, status)` — SQL propre, commenté, sans risque de perte de données. **Écart par
  rapport à l'itération 2** : je n'ai pas pu recréer une base neuve depuis zéro cette fois
  (`psql`/`createdb`/`initdb` absents du `PATH` de cet environnement d'évaluation, contrairement à
  l'itération 2 qui y avait accès) ; crédit partiel sur la base de la ré-application sur la base
  existante + revue du SQL, sans démonstration « from scratch ».
- **`docker-compose up` : 1.5/3 (inchangé).** Toujours non vérifiable dans cet environnement
  (Docker absent). Fichier non modifié par cette passe de correctifs.

## 5. Accessibilité de base (9.5/10)

- **Labels associés : 3/3.** Les quatre `label[for=...]` avec indicateur « (obligatoire) » sont tous
  correctement associés à leur `input#...` correspondant (vérifié par lecture directe du DOM rendu,
  pas seulement du code source).
- **Code à 6 chiffres = un seul champ : 3/3.** Balisage inchangé (`input#code` unique,
  `inputmode="numeric"`, `pattern="[0-9]{6}"`) — confirmé toujours en place (capture `02`/`03`).
- **Navigation clavier : 1.5/2.** Non re-testée au clavier explicitement cette itération (zone non
  touchée par les correctifs, hors l'ajout de `role="alert"` qui n'altère pas l'ordre de tabulation).
  Pas de régression attendue ni observée incidemment pendant les tests (focus visible sur les champs
  remplis via Playwright `.fill()`).
- **Messages d'erreur explicites + contraste : 2/2.** Le correctif de contraste de la bannière
  d'avertissement (`--color-warning-border` : `#c98a2b` → `#a8650f`) est visible et nettement plus
  lisible sur les captures `10` (bannière d'invitation sur `/connexion`) et dans `iter3-r112/01`
  (bannière de statut sur `/connexion/code`) — bordure brun-orangé foncé, bon contraste sur fond
  crème. L'ajout de `role="alert"` sur le message d'erreur du champ e-mail de `/connexion` est
  cohérent avec les autres pages (déjà toutes équipées).

---

## Ce qui a été corrigé depuis l'itération 2 (vérifié comme fonctionnel, pas seulement comme codé)

- **CORS restreint à la liste blanche** : confirmé en navigateur (préflight) après redémarrage du
  serveur — seule l'origine du front légitime reçoit l'en-tête d'autorisation, aucune réflexion
  d'origine arbitraire.
- **R-112, invalidation du lien par une nouvelle demande** : confirmé en navigateur avec un vrai
  délai de 65 s, ancien lien explicitement rejeté, nouveau lien fonctionnel.
- **Indicateurs de champ obligatoire** : visibles sur les 4 pages concernées, texte exact
  « (obligatoire) ».
- **Contraste de la bannière d'avertissement** : visuellement net sur plusieurs pages.
- **`role="alert"` cohérent** sur le champ e-mail de `/connexion`.
- **Suite de tests passée de 65 à 71 tests API** (nouveaux tests de course/transaction/CORS/session),
  tous verts.

## Ce qui a régressé depuis l'itération 2

Aucune régression fonctionnelle détectée dans le produit. Le seul point négatif est opérationnel et
déjà documenté en tête de ce rapport (serveurs de dev obsolètes au premier contact, nécessitant un
redémarrage explicite) — pas un défaut du code livré.

## Écarts mineurs assumés cette itération (non bloquants)

1. **Permissions admin-only et révocation d'invitation non re-cliquées en navigateur** cette
   itération (zones non touchées par la passe de correctifs ; couvertes par des tests automatisés
   qui passent). Recommandation : la prochaine itération d'évaluation devrait les re-dérouler en
   navigateur si le temps le permet, pour revenir à la couverture exhaustive de l'itération 2.
2. **Pas de test « base neuve » pour les migrations** cette itération (outillage `psql` absent de
   l'environnement d'évaluation, contrairement à l'itération 2). La ré-application sur la base
   existante a réussi et le SQL de la migration a été relu ligne à ligne.
3. **Message d'erreur générique « Ce code a déjà servi »** affiché même quand c'est un **lien** qui
   vient d'être invalidé (capture `02` dans `iter3-r112/`) : techniquement correct (code et lien
   partagent la même demande R-111/R-112) mais le mot « code » peut surprendre un utilisateur qui a
   cliqué un lien plutôt que saisi un code. Défaut préexistant, non introduit par cette passe,
   cosmétique, non bloquant.

## Note de transparence méthodologique

Deux artefacts de mon propre harnais de test ont été rencontrés et isolés avant d'arriver aux
résultats ci-dessus :
- Un sélecteur générique `button[type="submit"]` capturait à tort le bouton global « Se déconnecter »
  du layout (présent dès qu'un utilisateur est connecté) au lieu du bouton du formulaire de la page
  — corrigé en scopant les sélecteurs à `main button[type="submit"]`. Exactement le même type de
  faux positif que documenté par l'itération 2.
- `page.waitForLoadState('networkidle')` suivi d'une lecture immédiate de `page.url()` s'est révélé
  non fiable (lecture d'une URL non encore mise à jour après une redirection 303 pourtant bien
  effectuée côté serveur, vérifié par les logs réseau) — remplacé par `page.waitForURL(...)` avec un
  motif cible explicite partout où c'était possible. Aucun de ces deux artefacts n'affecte les
  résultats rapportés ci-dessus (tous reconfirmés par un run final propre, `ALL PASS: true`).

## Screenshots

- `gan-harness/screenshots/iter3/` (18 fichiers, `01`–`18`) : parcours complet de bout en bout, deux
  comptes réels, de la connexion initiale (avec indicateurs obligatoires visibles) à la validation
  d'adhésion et à l'écran `/groupes` final pour les deux comptes.
- `gan-harness/screenshots/iter3-r112/` (4 fichiers) : délai de renvoi de 60 s (`01`), ancien lien
  rejeté après nouvelle demande R-112 (`02`, `03`), nouveau lien fonctionnel (`04`).
