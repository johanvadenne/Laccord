# Evaluation - Tranche 8 (navigation web, accueil, groupe, projet), code FINAL (HEAD a78bc38)

## Mode d'evaluation

**Atteint : `playwright`** (Chromium sans interface pilote par la bibliotheque playwright, hors depot) + HTTP reel + SQL reel sur `laccord_dev`.
Serveurs propres : API :3201 (`MAIL_DRIVER=console`, secrets bidons), web :3200 (build adapter-node reconstruit depuis HEAD). Les codes de connexion ont ete lus dans les logs de MON API (aucun serveur historique en ecoute, donc pas de vol de job pg-boss). Le parcours "nouvel utilisateur" a ete fait entierement par l'interface (e-mail, code, nom). Instrumentation independante : seconde API :3202 avec preload Prisma journalisant chaque requete SQL (mesure N+1). Proxy :3203 -> web :3204 (API /accueil en 500) et web :3205 (API injoignable). `api/.env` jamais lu.

## Note : 94 / 100 (seuil 85)

| Section | Note | Max |
|---|---|---|
| 1. Parcours fonctionnel | 33 | 35 |
| 2. Regles et cas limites | 23 | 25 |
| 3. Integrite des donnees | 15 | 15 |
| 4. Qualite technique | 10 | 10 |
| 5. Accessibilite | 13 | 15 |
| **Total** | **94** | **100** |

## Verdict : FAIL au sens strict de la boucle (score >= 85 mais 2 cases non cochees dans les sections 1 et 2)

Aucun bug critique (pas de fuite, pas de perte de donnees, pas de zero-admin, pas d'ecriture sur projet clos, pas de N+1). Les quatre defauts majeurs releves par l'evaluation precedente (M1 actions non poussees en direct, M2 page brute si API injoignable, M3 statut HTTP 200 sur pages refusees, M4 debordement horizontal sur la page sujet) **sont toujours presents** : l'iteration 002 ne les traitait pas. Ils expliquent les 2 cases ouvertes et les points retires en section 5.

## Cases non cochees

- Section 1, "Navigation globale" (3/5) : en-tete, avatar, fil d'Ariane, lien d'evitement, cloche SSE OK ; mais (a) les actions attendues n'apparaissent pas en direct sur l'accueil (M1), (b) API injoignable -> page brute "Internal Error" sans en-tete (M2).
- Section 2, "Etats particuliers" (3/5) : aucun groupe, attente, refusee, chargement, erreur avec "Reessayer" (API qui repond 500) OK ; mais l'erreur la plus courante (API injoignable) n'atteint jamais l'etat d'erreur de l'accueil (M2) : le `catch` de `groupes/+page.server.ts` ("Le serveur ne repond pas") est inatteignable car `+layout.server.ts` relance l'exception avant.
- Section 5 "Indicateurs et annonces" (3/4) et "Cibles et contrastes" (2/3) : voir bugs mineurs.

## Detail par case, avec preuves

### 1. Parcours fonctionnel (33/35)

- [x] (5/5) Nouvel utilisateur -> page du groupe. Chromium, e-mail `ev8-new-*@example.test` : `/connexion` -> `/connexion/code` -> `/bienvenue` -> `/groupes` (h1 "Mes groupes", etat vide : "Vous ne faites encore partie d'aucun groupe." + 2 actions) -> `/groupes/nouveau` (radios `village:enabled:true, association:disabled, vacances:disabled, personnalise:disabled`) -> redirection `/groupes/<id>`, h1 = nom du groupe, onglet "Projets" `aria-current="page"`, texte "Aucun projet en cours. ... Creez le premier avec le bouton « + », ou ici : Creer un projet | Inviter des membres" -> `/groupes/<id>/projets/nouveau` -> `/projets/<id>` ("Ce projet n'a pas encore de sujet. Creer le premier sujet") -> `/projets/<id>/sujets/nouveau` -> `/sujets/<id>`, fil d'Ariane `Accueil > Groupe > Projet > Sujet`. Aucune erreur JS. Double clic sur "Creer" : 1 seul groupe, 1 seul projet en base.
- [x] (4/4) Accueil : blocs `li.block` : initiale coloree `aria-hidden` (fond de la palette), nom, ligne d'information, bulle ; `href="/groupes/<id>"`. Capture 1280 px verifiee visuellement.
- [x] (4/4) Indicateurs : groupe avec 1 action + 2 nouveautes -> `<span class="bubble action">` "1 action attendue" seule (R-230) ; 121 notifications non lues inserees en SQL -> `<span aria-hidden>99+</span><span class="sr-only">121 nouveautes</span>` (R-231) ; ouverture du groupe -> retour accueil : indicateur de nouveautes disparu (R-232) ; ouverture du groupe a action -> "1 action attendue" persiste (R-233) ; "Marquer comme lu" retire les nouveautes, pas l'action.
- [x] (4/4) Menu "..." : `aria-label="Actions pour <nom>"`, `aria-expanded`, items "Marquer comme lu / Epingler en haut (Desepingler) / Monter / Descendre / Parametres de notification" (Monter absent du 1er epingle, Descendre du dernier), tri verifie avec 3 epingles puis Monter/Descendre apres rechargement, aucun "Quitter" (R-242) ; bloc en attente : seulement "Annuler ma demande d'adhesion".
- [x] (4/4) Page du groupe : 3 onglets en liens `?onglet=` (`aria-current`), 1 seul h1 ; bouton "+" `Creer dans <groupe>` -> "Nouveau projet" + "Proposer un sujet dans « Projet P1 »" ; Participants (6) + demandes en attente ; membre simple : aucun "Creer un projet". Cloture par page de confirmation `/projets/<id>/cloturer` ("Attention : 6 sujets ne sont pas termines..." + liste), bandeau "Ce projet est clos le 18 octobre 2026. Il est consultable en lecture seule.", onglet "Projets clos" (carte + recherche), reouverture `/rouvrir`.
- [x] (4/4) Page projet : rubriques "A FAIRE POUR VOUS", "EN ATTENTE DE VALIDATION (1)", "FAUT-IL EN DISCUTER ? (4)", "EN DEBAT (1)" (sections vides masquees), "Proposer un sujet" (bouton + FAB), 8 liens directs `/sujets/<id>`.
- [ ] (3/5) Navigation globale : voir "Cases non cochees". Verifie : lien d'evitement (1er Tab -> "Aller au contenu", Entree -> `#contenu`, focus sur `main`), avatar `aria-label="Parametres de Eval h"`, cloche en direct : validation de la demande par un admin -> bloc cliquable en 757 ms, cloche "Notifications, 1 non lue", `role=status` "La liste de vos groupes a ete mise a jour.", focus inchange. **M1** : un admin ouvre un vote d'interet (`POST /sujets/{id}/open-vote-interet` 200) ; apres 20 s l'accueil affiche toujours "1 action attendue" alors que `GET /accueil` dit 2 (aucune notification creee, donc aucun evenement SSE) ; seul un rechargement (visibilite/navigation) rattrape.
- [x] (5/5) Permissions negatives (details plus bas) : aucune fuite constatee (corps, titre, fil d'Ariane, accueil).

### 2. Regles et cas limites (23/25)

- [x] (5/5) Actions attendues calculees sur une base reelle : vote d'interet non vote ("Votre avis : faut-il debattre de Sujet VI ?") ; vote final non vote (`status VOTE_FINAL`, echeance +30 h) -> "1 action attendue", apres `POST /vote-final` -> disparue ; designation (`POST /sujets/{id}/responsables` userId=B) -> "1 action attendue", apres `POST /responsables/{id}/reponse` -> disparue ; demandes d'adhesion pour l'admin ("2 actions attendues" avec 2 demandes) ; vote final + vote d'interet = 2 ; echeance depassee -> action retiree ; projet clos -> plus d'action. Recherche de `POUR|CONTRE|valeur` dans le JSON `/accueil` : aucun resultat.
- [ ] (3/5) Etats particuliers : aucun groupe OK ; demande en attente (bloc grise, `a.body` absent) + annulation depuis le menu ("Votre demande d'adhesion est annulee.", `role=status`) OK ; refusee ("Votre demande d'adhesion a ce groupe a ete refusee." + "J'ai compris" -> bloc retire, `role=status` "C'est note...") OK ; chargement : navigation client avec `__data.json` retarde 1,5 s -> `aria-busy=true` + "Chargement de vos groupes..." OK ; erreur : API qui repond 500 sur `GET /accueil` -> `role=alert` "Vos groupes n'ont pas pu etre charges. Une erreur est survenue." + lien "Reessayer" (48 px, 1 requete au clic) OK ; **API injoignable : HTTP 500 `<title>Internal Error</title>`, page brute** (M2).
- [x] (5/5) Quitter : page de confirmation (R-300) ; dernier admin : API `409 LAST_ADMIN` + UI `role=alert` "Vous etes le dernier administrateur de ce groupe. Designez d'abord un autre administrateur avant de le quitter." ; **concurrence reelle** : 6 groupes a 2 admins, 4 `POST /quitter` simultanes -> reponses `200,409,403,409`, >= 1 admin restant a chaque tour ; 6 tours exclusion croisee + quitter (`201,200,409:LAST_ADMIN,409:LAST_ADMIN`) -> 1 admin restant partout, 0 occurrence de zero admin ; exclusion du dernier admin seul -> 409 LAST_ADMIN ; non-membre 404, anonyme 401 ; absent du menu "..." ; membre simple quitte -> redirection `/groupes`.
- [x] (5/5) Types de groupe R-250/R-251 : 3 radios desactives "Bientot disponible" ; createur = `ADMINISTRATEUR` en base.
- [x] (5/5) Horloge injectee : aucun `new Date()` dans `api/src/domain` (les 15 occurrences du diff sont dans `routes/*.ts` et `projets/[projectId]/+page.server.ts`, couche de composition) ; gardes `isActiveMember`/suspension sur toutes les routes testees ; suites vertes (693 + 83 + 50).

### 3. Integrite des donnees (15/15)

- [x] (5/5) Epingles : index unique `group_pins_userId_groupId_key`, index `(userId, position)`, `(groupId)` ; 12 epingles simultanees (6 groupes x 2) -> positions `[0,1,2,3,4,5]` sans doublon ; 10 monter/descendre simultanes -> `[0..5]`, 6 groupes distincts ; melange desepingle/epingle -> positions denses `[0,1,2]` ; bornes -> `moved:false` ; non epingle -> 409 `NOT_PINNED` ; non-membre / suspendu -> 403 ; re-epingler place en tete (position 0) : coherent.
- [x] (5/5) Migrations rejouables **sur base vierge** : `create database laccord_replay_eval` ; `prisma migrate deploy` -> "All migrations have been successfully applied" ; `_prisma_migrations` : 14 lignes, 14 terminees ; `prisma migrate diff --from-url ... --to-schema-datamodel ... --exit-code` -> "No difference detected." ; CHECK `projects_closed_consistency` presente (`(status = 'CLOS') = (closedAt IS NOT NULL)`) et **appliquee** sur la base de dev (`UPDATE projects SET status='CLOS'` sans `closedAt` -> "viole la contrainte de verification") ; FKs `group_pins` en `confdeltype = 'c'` (CASCADE) ; index `notifications(userId, groupId, createdAt)`, `projects(groupId, status)`, `responsables(userId, statut)`. Base supprimee (`pg_database` : aucune `laccord_replay%`).
- [x] (5/5) **N+1, mesure independante** (preload Prisma journalisant chaque requete SQL, API :3202) : `GET /accueil` pour un utilisateur a 1 groupe : **12 requetes** (BEGIN + 10 lectures + COMMIT), pour un utilisateur a 20 groupes (10 avec vote d'interet ouvert) : **12 requetes** ; rejeu identique (12 / 12).

### 4. Qualite technique (10/10)

- [x] (4/4) `cd api && npm run typecheck` : EXIT 0 (src + tests) ; `npm run check --workspace=web` : `COMPLETED 635 FILES 0 ERRORS 0 WARNINGS` ; `git diff c36710c HEAD -U0 -- api/src web/src | grep` sur `: any`, `as any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, cast sur code d'erreur : 0 occurrence.
- [x] (3/3) `cd api && npx vitest run` : `Test Files 65 passed (65) / Tests 693 passed (693)` ; `cd web && npx vitest run` : `15 files, 83 tests` ; `--config vitest.component.config.ts` : `8 files, 50 tests`.
- [x] (3/3) OpenAPI : `/openapi.json` servi par l'API courante identique (apres tri des cles) a `openapi/openapi.json` (0.8.0, 113 chemins) ; `/groups/{id}/quitter` 200/401/403/404/409, `/accueil` 200/401, `/epingle/monter` 200/401/409 ; `git diff c36710c HEAD --stat -- mobile` : vide (0 ligne) ; seule modification de dependances : plancher `svelte ^5.25.0` (package.json + lock). Reserve : le code `PROJECT_CLOSED` n'apparait nulle part dans le contrat (403 generique).

### 5. Accessibilite (13/15)

Audit automatise 18 pages x 3 viewports (1280, 375, 320) avec admin / membre / non-membre.
- [x] (4/4) Reperes : 1 `h1`, 1 `main`, `header`, `footer`, tous les `nav` libelles ("Navigation principale", "Fil d'Ariane", "Sections du groupe"), `lang` renseigne, ids uniques, aucune page sans nom accessible reel (les 2 alertes de l'audit etaient des faux positifs : contenu de `<details>` ferme) ; fil d'Ariane : dernier element `aria-current` ; lien d'evitement fonctionnel.
- [x] (4/4) Menu et onglets : Entree ouvre (focus dans le panneau), ArrowDown / Home / End, Echap ferme et rend le focus au declencheur (`document.activeElement.id === "menu-<id>"`), clic exterieur ferme, `aria-expanded` bascule, items de 44 px, declencheur 44x44, aucune action a appui long (clic droit seulement en plus). Patron "disclosure" (pas de `role=menu`), acceptable. Onglets = liens `aria-current`.
- [ ] (3/4) Indicateurs et annonces : equivalents texte OK, `role=status` ("Groupe epingle en haut de la liste.", "Les nouveautes de ce groupe sont marquees comme lues.", "Chargement de vos groupes..."), focus non deplace (reste sur le declencheur). **-1** : un `<span class="sr-only">.</span>` precede la ligne d'information de chaque bloc ; apres une erreur de formulaire (`/groupes/nouveau` nom vide, `/groupes/<id>/quitter` dernier admin) le `role=alert` apparait mais le focus tombe sur `BODY`.
- [ ] (2/3) Cibles et contrastes. Contrastes calcules (formule WCAG) : initiales (blanc) `#0F5E63` 7,50 ; `#1D4ED8` 6,70 ; `#6B21A8` 8,72 ; `#9A3412` 7,31 ; `#166534` 7,13 ; `#A21CAF` 6,32 ; `#475569` 7,58 ; `#854D0E` 6,85 ; bulle action `#C2410C` 5,18 ; bulle nouveaute `#1D4ED8` 6,70 ; texte action `#7C2D12` 9,37 (blanc) ; ink-soft 8,77 ; focus `#1B63C4` 5,45 : tous >= 4,5. Gris `#6B7280` : 4,83 sur blanc mais 3,95 sur `#ECE8DC` (item de menu desactive au survol, controle desactive donc exempt). **-1 : cibles < 44 px** : liens autonomes de 20-21 px de haut sur 10 pages dont celles de la tranche : "Annuler et revenir aux projets" (208x21), "Annuler et revenir au projet" (194x21), "Revenir a mes groupes" (160x21), "Revenir au groupe" (129x21), "Ouvrir le centre de moderation" (196x20), "<- Retour au projet" (133x21) ; les radios de `/groupes/nouveau` (13-19 px) sont correctes parce que leur `label` fait 335x75 px.

## Bugs classes par gravite

### Critique : aucun.

### Majeur (tous presents depuis l'iteration 001, non traites par l'iteration 002)

**M1. Les actions attendues ne sont pas poussees en direct sur l'accueil.**
Repro : A ouvre `/groupes` (bloc "Eval8 Groupe" : "1 action attendue") ; un admin appelle `POST /sujets/{id}/open-vote-interet` ; apres 20 s le bloc est inchange, `GET /accueil` renvoie 2 actions ; aucune notification n'est creee, donc aucun evenement SSE. Un `visibilitychange` visible declenche `reload(true)` (code lu dans `groupes/+page.svelte`), un rechargement aussi. Correctif : evenement SSE d'invalidation de l'accueil a chaque creation d'action (ouverture des votes, designation, nouvelle demande d'adhesion, cloture), ou sondage leger (60 s) tant que l'onglet est visible.

**M2. API injoignable -> page brute "Internal Error" (500), sans en-tete ni "Reessayer".**
Repro : web avec `API_BASE_URL=http://localhost:3299` (rien n'ecoute) : `GET /groupes` avec cookie valide -> `500`, `<title>Internal Error</title>`. Cause : `web/src/routes/+layout.server.ts` ne rattrape que `ApiError` 401 et relance le reste. Correctif : rattraper les erreurs reseau (`{ user: null, apiDown: true }`) et ajouter `web/src/error.html` en francais.

**M3. Pages refusees servies en HTTP 200.**
Repro (non-membre) : `/groupes/<id>`, `/projets/<id>`, `/sujets/<id>`, `/groupes/<id>/parametres`, `/quitter`, `/membres` -> 200 "Groupe introuvable"/"Projet introuvable" (aucune fuite : titre "Groupe - Laccord", pas de nom) ; suspendu et membre simple (`/projets/<id>/cloturer`, `/projets/nouveau`, `/inviter`) : idem 200. `/groupes/<id>/parametres` d'un non-membre : "Groupe : Vous ne faites pas partie de ce groupe." (message d'erreur dans l'emplacement du nom) et titre `Parametres -  - Laccord`. Correctif : `error(403|404)` dans les `load` + `+error.svelte`.

**M4. Debordement horizontal sur la page d'un sujet avec un mot long (WCAG 1.4.10).**
Repro : sujet dont la description est `"W" x 600`, viewport 375 px : `scrollWidth - innerWidth = 8612` sur `/sujets/<id>` (0 partout ailleurs : accueil, groupe, projet, titres de 110 caracteres). Correctif : `overflow-wrap: anywhere` sur les textes de contribution de `sujets/[sujetId]/+page.svelte`.

### Moyen / mineur

1. Cibles < 44 px (voir section 5) : 10 pages.
2. Focus perdu sur `BODY` apres erreur de formulaire (nom de groupe vide ; quitter en dernier admin).
3. Apres depart volontaire (`/groupes/<id>/quitter` confirme par un membre simple) : redirection vers `/groupes` sans aucun message de confirmation (`role=status` vide).
4. `PROJECT_CLOSED` absent du contrat OpenAPI ; ordre des gardes : `POST /arguments/{id}/react` sur son propre argument d'un projet clos repond 409 `CANNOT_REACT_TO_OWN_ARGUMENT` avant `PROJECT_CLOSED` (sans consequence : aucune ecriture).
5. `<span class="sr-only">.</span>` avant la ligne d'information de chaque bloc.
6. Doublons de liens : "Rejoindre avec une invitation" deux fois dans l'accueil vide ; "Proposer un sujet" bouton + FAB sur la page projet.
7. Textes : "0 sujets realises" (bilan d'un projet clos) ; la carte d'un projet clos affiche "5 sujets en cours" ; `POST /invitations/{token}/join` d'un exclu repond 404 `EXCLUDED` (statut inattendu, tranche 5).
8. Cooldown de refus : `refuseAt` est remis a `NULL` apres une nouvelle demande acceptee (voulu) ; le delai est strictement 30 jours (J+29,96 -> 403, J+31 -> 200).

## Preuves permissions (reproduites cette session)

```
POST /groups/{G}/projects : membre simple 403 FORBIDDEN, non-membre 403, anonyme 401, moderateur 201
POST /projects/{P}/close  : membre 403, non-membre 403, anonyme 401, moderateur 200, 2e fois 409 ALREADY_CLOSED
POST /projects/{P}/reopen : membre 403 ; sur projet ouvert 409 NOT_CLOSED
GET  /groups/{G}/projects | participants | /projects/{P} | /projects/{P}/a-faire :
     non-membre 403, SUSPENDU 403, anonyme 401
GET  /sujets/{S} (suspendu) 403 ; POST /groups/{G}/epingle (non-membre | suspendu) 403 ; POST arguments (suspendu) 403
GET  /accueil : non-membre {"groupes":[]} 200 ; anonyme 401 ; suspendu -> statut SUSPENDU, indicateur AUCUN, nouveautes 0, actions 0, epingle false
Isolation : pour 13 utilisateurs de test, l'ensemble des groupId de /accueil == memberships attendues en base (ACTIF, SUSPENDU, EN_ATTENTE, refus non acquitte) : 13/13, 0 ecart
Web non-membre : corps sans nom de groupe/projet/sujet ; anonyme : 303 -> /connexion
```

## Projet clos (cloture / reouverture)

`403 PROJECT_CLOSED` ("Ce projet est clos : il est consultable en lecture seule.") sur **26 routes d'ecriture** verifiees en vrai : `POST /projects/{P}/sujets` (admin et membre), `/sujets/{S}/arguments`, `/arguments/{A}/replies`, `/arguments/{A}/react` (par un autre membre), `PATCH /arguments/{A}`, `/arguments/{A}/withdraw`, `/sujets/{S}/questions`, `/questions/{Q}/interest`, `/questions/{Q}/responses`, `/sujets/{S}/problemes`, `/problemes/{P}/solutions`, `/sujets/{S}/choix`, `/choix/{C}/options`, `/choix/{C}/vote`, `/choix/{C}/start-vote`, `/sujets/{S}/vote-interet` (2 sujets dont un reellement en VOTE_INTERET), `/sujets/{S}/vote-final`, `/sujets/{S}/taches`, `/sujets/{S}/responsables`, `/sujets/{S}/open-debat`, `/sujets/{S}/validate`, `/sujets/{S}/refuse`, `/sujets/{S}/anonymat-mode`. Apres reouverture, les memes routes repondent 200/201 ou une erreur metier (409 `NOT_OPEN`, `WRONG_STATUS`, `LOCKED`), jamais `PROJECT_CLOSED`. GET sujet/projet restent 200 ; signalement (`POST /arguments/{A}/report`) 201 sur projet clos (exception documentee). Web sans JavaScript : `POST /sujets/<id>?/poserQuestion` et `?/raisonPour` sur projet clos -> `failure 403 "Ce projet est clos : il est consultable en lecture seule."` ; avec JavaScript, formulaires de contribution `disabled` (3/3), formulaires de signalement restes actifs.

Non verifie : course reelle cloture vs ecriture hors votes (la fenetre non atomique est documentee dans `permissions.ts` et couverte par aucun test de course ; seuls les 3 votes sont proteges par `FOR SHARE`).

## Securite

- Controle Origin (web) : `POST /groupes?/epingler` avec `Origin: http://evil.test` -> 403 (garde de SvelteKit) et aucune epingle creee ; `POST /groupes/<id>/lu` (sans corps) : `Origin evil` 403, `Sec-Fetch-Site: cross-site` 403, `same-site` 403, `Origin` legitime 200, `same-origin` 200, curl sans en-tete 200 (accepte, non navigateur) ; `POST /deconnexion` cross-origin 403 et session intacte (`GET /groupes` 200). Non teste : enchainement Caddy + `ORIGIN`.
- Encodage des identifiants avec `groupId='../projects/<P>/close#'` : actions `?/epingler`, `?/lire`, `?/monter` -> `failure 400` "Identifiant de groupe invalide" **sans appel API** ; `POST /groupes/<enc>/lu` 400 sans appel API ; `/projets/<enc "../groups/<G>/quitter#">/cloturer` -> appel API `POST /projects/..%2Fgroups%2F<G>%2Fquitter%23/close` 404 (encode, donc inoffensif) ; apres tous les essais : projet toujours `EN_COURS`, membership toujours `ACTIF`.
- Redemande apres refus (<30 jours) : `403 REQUEST_REFUSED` (message neutre) meme apres "J'ai compris" ; J+29,96 -> 403 ; J+31 -> 200 EN_ATTENTE ; depart volontaire -> retour immediat 200 ; exclu -> 404 `EXCLUDED` ; annulation immediate puis redemande 200.

## Ce qui est bien fait

- Chemin connexion -> sujet propose en 7 pages claires, double clic inoffensif, XSS echappee (`<script>alert(1)</script> 🚤` : aucun dialogue, aucun noeud injecte).
- `GET /accueil` : 12 requetes constantes mesurees independamment, aucune fuite de contenu de vote.
- Verrous : zero administrateur impossible sous concurrence reelle (exclusion et depart), positions d'epingles denses sous concurrence.
- Menu "..." et fil d'Ariane de qualite ; etat de chargement/erreur/attente/refus tous lisibles.

## Ameliorations demandees (ordre de priorite)

1. M2 : rattraper les erreurs reseau dans `+layout.server.ts` + `error.html` francais (ferme la case "Etats particuliers").
2. M1 : evenement SSE (ou sondage 60 s) pour les actions sans notification (ferme la case "Navigation globale").
3. M3 : vrais statuts 403/404 sur les pages refusees ; corriger le titre `Parametres -  -`.
4. M4 : `overflow-wrap: anywhere` sur les contributions de la page sujet.
5. Hauteur min. 44 px sur les liens autonomes ("Annuler et revenir...", "Revenir a mes groupes", "Retour au projet", "Ouvrir le centre de moderation").
6. Rendre le focus a `h1`/au message apres une erreur de formulaire ; message de confirmation apres depart d'un groupe ; documenter `PROJECT_CLOSED` dans le contrat ; retirer le `.` sr-only ; dedupliquer les liens.

## Environnement et nettoyage

- Serveurs arretes (API :3201 et :3202, web :3200/:3204/:3205, proxy :3203) ; `netstat` : 0 port en ecoute ; wrappers `bash`/`tsx watch` tues. Aucun fichier de l'arbre applicatif modifie (`git status` : seul ce rapport). `web/build` (ignore par git) a ete reconstruit depuis HEAD. Mes fichiers temporaires (scripts, cookies de session, logs contenant des codes) ont ete supprimes du scratchpad (`.../scratchpad/e8`) ; rien de tel dans le depot.

### Donnees laissees dans `laccord_dev` (rien reinitialise, rien supprime)
- ~51 utilisateurs `ev8-*@example.test` (a, m, b, c, o, s, h, qa, qx, qy, qz, rd, re, rf, r1, r2, va, vb, pc, n1/n1b, n20/n20b, ca0-5, cb0-5, ea0-5, eb0-5, new), avec sessions et `auth_requests`.
- ~100 groupes de test (`Eval8 Groupe`, `Pin0-2`, `Quit`, `Conc 0-5`, `Excl 0-5`, `N1`, `N20-0..19`, `H-99plus/H-nouveautes/H-calme`, `PC0-5`, `VF`, `Village des Tilleuls`, `Double clic`) avec memberships, invitations, projets (dont un a nom de 111 caracteres), sujets (dont une description de 600 `W`, un titre `<script>alert(1)</script> 🚤 é`), arguments/questions/problemes/choix, votes, 1 sanction SUSPENSION (utilisateur `s`) et des EXCLUSION (groupes `Excl`, `Quit`), des epingles, `refuseAt`/`refusVuAt`.
- ~127 notifications inserees en SQL (121 + 3 + 2 pour `ev8-h`) en plus de celles creees par l'API ; statuts de sujets forces en SQL (`DEBAT`, `VOTE_FINAL`, `REALISATION`) dans mes propres groupes.
- La suite API (`npx vitest run`) a ajoute ses lignes habituelles `@example.org` (aucun nettoyage, comme avant).
- Base jetable `laccord_replay_eval` : creee puis supprimee.
