# Generator State — Tranche 19 (refonte UX : groupe à onglets, page du projet, boîte « Ajouter », invitation, membres et demandes), itération 2 (passe de corrections consolidée)

## Passe de corrections consolidée (après l'évaluateur, 82/100, et les revues TypeScript, accessibilité, sécurité)

### Plafonds mesurés (tenus ; chiffres réellement obtenus)

Commande exacte (jeu `ux-seed.mjs` sur la copie jetable `laccord_copy_s19f`, API 3280, web 3281 ; 3 lignes « À faire ici », 3 projets en cours, 1 projet clos) :

`node scripts/ux-mesure.mjs --web http://localhost:3281 --api http://localhost:3280 --api-log <api.log> --as camille.roux@example.test --routes "/groupes/<id>,/groupes/<id>?onglet=membres,/groupes/<id>?onglet=annonces,/groupes/<id>?onglet=agenda,/projets/<id>" --widths 375 --sessions <fichier>` (même commande avec `--as paul.martin@example.test` pour le membre simple).

| Écran (375 px) | Mots UI / totaux | Actions | Hauteur | Cibles < 44 | Plafond |
|---|---|---|---|---|---|
| Groupe, Projets, administrateur (avant la passe : 40 / 72 / **16** / **1055 px**) | 39 / 71 | **14** | **985 px** | 0 | 45 / 90 / 14 / 1000 : **tenu** |
| Groupe, Projets, membre simple Paul (3 lignes + « Voir les 3 autres ») (avant : 16 / 1052 px) | 37 / 72 | **14** | **974 px** | 0 | tenu |
| Groupe, Membres, administrateur (avant : 32 / 35 / **15**) | 30 / 33 | **12** | 800 px (page plus courte que l'écran) | 0 | 40 / 90 / 14 : tenu |
| Groupe, Annonces ; Agenda | 33 / 36 ; 14 / 28 | 10 ; 11 | 800 px | 0 | tenu |
| Groupe, filtre Clos | 34 / 57 | 13 | 841 px | 0 | tenu |
| Page du projet « Fête du village 2027 » (2 sujets) | 29 / 60 | 6 (administrateur), 5 (membre) | 800 px | 0 | tenu |
| Boîte « Que voulez-vous ajouter ? » ; boîte « Inviter » (1 ou 2 liens) | 18 / 18 ; 20 / 20 | 8 ; 7 | | 0 | tenu |

Leviers (aucune fonction retirée) : le doublon du bouton « Ajouter » disparaît de la page du groupe et de l'en-tête du projet (la barre haute porte déjà le contexte `?groupe=` / `?projet=` ; le bouton reste dans l'état vide de qui peut créer) ; le filtre COURANT En cours / Clos est du texte (`aria-current`), seul l'autre filtre est un lien ; le lien « Gérer le rôle » par ligne disparaît (le nom du membre mène à la même fiche, une phrase l'indique à l'administrateur) ; en-tête du groupe sur une rangée ; lignes de la carte et cartes de projet un peu plus serrées. Le chiffre annoncé à l'itération 1 (15 actions, 996 px) n'était pas reproductible : il est remplacé par ces mesures.

### Corrections faites

- **Menu ⋯** : « Paramètres du groupe » et « Transférer l'administration » : administrateur ; « Modération » : administrateur et modérateur ; non-administrateur : « Mes réglages dans ce groupe » ; « Quitter le groupe » : tous. `/groupes/<id>/parametres` répond 200 à un membre mais ne montre que ses réglages personnels (notifications, sanctions, quitter), vérifié sur le serveur réel (ni « Confidentialité » ni « Zone sensible ») ; son `h1` est « Mes réglages dans ce groupe » hors administrateur.
- **Focus** : après « Créer le groupe » ou « Proposer le sujet » réussis, le focus est sur le `h1` de la page d'arrivée (Chrome : `H1:Jardiniers F19`, `H1:Un sujet de test F19`), posé APRÈS la navigation (SvelteKit remet le focus sur `<body>`). Erreur de validation : focus sur le champ fautif (titre OU description), `aria-invalid` seulement sur lui ; la même erreur répétée est ré-annoncée (texte retiré puis remis, `nonce`) et refocalisée, y compris dans la boîte.
- **Invitations** : la boîte et la page listent TOUS les liens actifs, chacun avec Copier, Partager et « Désactiver ce lien » (confirmation) ; `createInvitation` côté API inchangé. Double clic sur « Créer un lien » ou « Nouveau lien » : un seul lien (Chrome : 1 puis 2 liens côté API). « Nouveau lien » annonce (`role=status`) que l'ancien reste valable. Focus : confirmation vers « Désactiver », « Garder le lien » vers « Désactiver ce lien », après désactivation vers le lien suivant ou « Créer un lien », après création vers le nouveau champ. `reloadInvite` : garde de fraîcheur (session et identifiant), réponse tardive ignorée, erreur (réponse non ok ou réseau) annoncée en `role=alert`.
- **Double soumission** : `createSubmitGuard` (`submitGuard.svelte.ts`) dans les trois formulaires, l'invitation et le bandeau des demandes : second envoi annulé, `aria-disabled` sur le bouton. **Boîte occupée** : Échap, croix, Annuler et fond sont ignorés pendant l'envoi (« Envoi en cours… » annoncé) ; une réponse qui arrive après une réouverture est ignorée (aucun `goto` surprise). `afterNavigate` ne ferme la boîte que pour la navigation qu'elle a provoquée ; le focus va à la page d'arrivée (`restoreFocus` faux).
- **Divergences boîte / page** : un projet de contexte désigne LE projet (pas de liste) ; condition « clos » unique (`isProjectClosed` : CLOS et `closedAt`) ; un 403 sur « inviter » est un refus clair dans les deux (`readInvitations`).
- **Bandeau des demandes** : le focus ne bouge que si la décision réussit ; `listMembershipRequests` en panne (5xx) : état d'erreur (« ne peuvent pas être lues ») et non « aucune demande » (seuls 403 et 404 donnent une liste vide).
- **Qualité** : un seul `Promise.all` pour les lectures indépendantes de `groupes/[id]/+page.server.ts` ; `parseDialogPayload` (aucun cast de `response.json()`, `default` du `switch`) ; `MembershipLike` dérivé du contrat ; plus de `action.search.includes` ; code mort supprimé (`.chips-row`, `onSuccess`, sélecteur `.item.add` dupliqué, `$effect` d'InviteForm) ; `wasOpen` seulement après une ouverture réelle ; un glisser qui finit sur le fond ne ferme pas la boîte ; liens `target` et `download` non interceptés ; titre de boîte avec anneau de focus ; `<p>` imbriqué corrigé ; phrase « Tous les champs sont obligatoires » dans « Proposer un sujet » ; « Chargement… » annoncé (région `role=status` du `Dialog`).
- **Texte à 200 % (320 px)** : la mesure réelle (`--fontsize 200`) a révélé des mots coupés (« Demandes », « Événement », « demandes », « membres ») : puce d'état plus serrée, titre de boîte en 1,25 rem, bandeau des demandes plus serré (icône masquée sous 22 rem). Après correction : aucun mot coupé, aucun défilement horizontal, 0 cible < 44 px sur groupe (Projets, Membres), projet, boîtes Ajouter, Inviter, Un groupe, Un projet, Un sujet, à 320 et 375 px.
- **Sécurité** : `Cache-Control: no-store` sur `GET /groups/{groupId}/invitations` (200 et 403) et sur le `load` de `/groupes/[id]/inviter`, un test pour chacun, vérifié sur les serveurs réels. **Point ouvert (antérieur à la tranche, non corrigé ici)** : le jeton d'invitation figure dans le journal d'accès de `POST /invitations/<jeton>/join` (journal par défaut de Hono, chemin de la requête).

### Vérifications réelles dans Chrome (vrais clics et vraies touches)

`ux-mesure.mjs --trap 12 --esc` (boîtes Ajouter et Inviter, 375 et 1280 px) : **24 appuis réels sur Tab et Maj+Tab par scénario, 0 sortie de la boîte ; Échap ferme et rend le focus au déclencheur** (4 sur 4). Scripts ad hoc (même classe `Browser`) : titre vide vers focus sur le titre ; description vide vers focus sur la description, `aria-invalid` seulement dessus, même erreur répétée vers focus de retour ; double clic réel sur « Créer le groupe » : 1 groupe ; double clic sur « Créer un lien » puis « Nouveau lien » : 1 puis 2 liens ; Échap après désactivation vers focus sur « Inviter ».

### Tests (ajoutés ou corrigés ; aucun supprimé ni affaibli)

`slice19Fixes.test.ts` (28 : double soumission avec une doublure FIDÈLE d'`enhance` qui compte les envois, boîte occupée, boîte rouverte, `afterNavigate` et `goto` non neutralisés, focus après navigation, erreurs et ré-annonce, invitations : liste, Nouveau lien, Désactiver, double clic, rechargement en erreur, réponse tardive ; charge utile inattendue) ; `dialogPayload.test.ts` ; `slice19Invite.test.ts` ; `slice19Group.test.ts` (demandes en panne, lectures lancées ensemble) ; `slice19Add.test.ts` (tous les liens, 403, condition clos, projet de contexte) ; `dialog.test.ts` (+5) ; API `routesSlice19Invitations` (+1 : no-store). Une mutation volontaire de la garde (second envoi non annulé) fait échouer 4 tests (vérifié, puis annulé). `enhanceState` est remis à zéro avant chaque test. Tests existants adaptés au spec sans retirer d'assertion : menu par rôle ; filtre Clos (texte au lieu de lien) ; « Ajouter » absent de la page ; `ev()` d'`accessGuards` (`setHeaders`) ; fixture de projet clos (`closedAt`) ; doublure de panne de « À faire » en `ApiError` 503 (une erreur de programmation n'est plus avalée, test ajouté).

LIMITES : le test « 12 appuis sur Tab » reste une SIMULATION (jsdom ne tabule pas) : il est renommé en conséquence et complété par un test de ce que le piège décide réellement ; la vraie vérification est celle de Chrome ci-dessus. Le test « texte agrandi » lit toujours le source (renommé « garde-fou de source ») ; la mesure réelle est `--fontsize 200`.

### Non vérifié

Lecteur d'écran réel (NVDA, VoiceOver, TalkBack) : aucune annonce n'a été écoutée (régions `role=status` et `alert` vérifiées dans le DOM et par observation des mutations). Zoom réel du navigateur (200 %, 400 %) : simulé par `html{font-size}` (les requêtes média en `rem` ne suivent pas cette simulation, d'où la règle `max-width: 22rem`). Contraste des nouveaux états (`aria-disabled`, anneau du titre) : jetons existants, non recalculés. Hauteur des pages avec des noms de projets plus longs que ceux du jeu Montclair.

---

# Itération 1 (état initial de la tranche, conservé pour mémoire ; les chiffres de plafond, le menu ⋯ et « un seul lien » ci-dessous sont remplacés par la passe ci-dessus)

## Réalisé, par priorité

| Priorité | Contenu | Où |
|---|---|---|
| **P1 A** | `Dialog.svelte` : `<dialog>` modal (`showModal()`), `aria-labelledby` sur un `h2`, piège de focus écrit à la main (Tab et Maj+Tab bouclent), Échap ferme, focus au premier champ (sinon au titre), retour du focus sur le déclencheur (sauf après une navigation de succès : focus sur `#contenu`), clic sur le fond refusé après une saisie, défilement de la page bloqué, feuille pleine largeur à 375 px / boîte de 40 rem au-delà, mouvements réduits. | `web/src/lib/components/Dialog.svelte`, `web/src/lib/dialogFocus.ts`, `web/tests/component/dialog.test.ts` (16) |
| **P1 B** | Bouton « Ajouter » de la barre = vrai lien (`/ajouter?groupe=` ou `?projet=`, `data-dialog`) ; page de repli **`/ajouter`** ; boîte « Que voulez-vous ajouter ? ». Lignes calculées côté serveur (`buildAddRows`, pure, testée) : absentes, pas grisées, pour qui n'y a pas droit ; contexte inconnu, sans appartenance active ou suspendu **ignoré sans erreur**. `GET /ajouter` répond aussi en JSON (même URL que la page, `accept: application/json`) pour alimenter les boîtes avec les mêmes contrôles que les pages de repli. | `lib/addOptions.ts`, `lib/server/addData.ts`, `routes/ajouter/*`, `AddList`, `AddDialog` |
| **P1 C** | Page du groupe à 4 onglets (liens `?onglet=`, choisis côté serveur, sans JavaScript) ; anciens `?onglet=clos` et `?onglet=participants` conservés ; en-tête (retour 44 px, nom, rôle en un mot, « Inviter » administrateur actif seulement, menu ⋯) ; carte « À faire ici » (3 lignes + « Voir les N autres », source `getTodoOnce`) ; « Prochaines étapes » repliable ; filtre En cours / Clos (liens `aria-current`) et recherche repliée ; cartes-lignes de projet ; onglets Annonces et Agenda = éléments « à la une » + liens vers les pages existantes ; onglet Membres avec bandeau des demandes (admin seulement) et compteur lu dans le nom (« Membres, 2 demandes »). | `routes/groupes/[id]/*`, `GroupTabs`, `RequestsBanner`, `lib/groupTab.ts`, `lib/groupTodo.ts` |
| **P1 D** | Page du projet : retour 44 px nommé (« Retour au groupe … »), nom du groupe en lien, menu ⋯ (`MenuDetails`), un seul bouton plein, « Voir les N autres », sujets en 3 groupes au plus (À décider, En débat ou En cours, Terminés replié avec compteur), lignes de 56 px avec puce (icône + mot) et chevron, recherche repliée (à partir de 6 sujets), description du projet derrière « À propos du projet », **un seul** `<details>` « Annonces, événements et sondages du projet (N) » (les trois pages acceptent `?projet=`, vérifié dans leur code). | `routes/projets/[projectId]/*`, `lib/projectSections.ts` |
| **P1 E** | Formulaires courts, même composant pour la page et la boîte, même action serveur : groupe (1 champ, type replié « Plus d'options · Type : village »), projet (1 champ, « Plus d'options · tous facultatifs »), sujet (titre + description, projet en liste seulement avec plusieurs projets ouverts, phrase de validation pour un membre simple seulement). Erreurs de 20 mots au plus, `role="alert"` toujours présent, saisie conservée. | `GroupForm`, `ProjectForm`, `SujetForm`, `MoreOptions`, actions `+page.server.ts` |
| **P2 F** | `GET /groups/{groupId}/invitations` (administrateur actif ; actives seulement, plus récente d'abord ; `id`, `url`, `expiresAt`, `createdAt` ; aucun détail sur les utilisateurs ; 401, 403 uniforme). Boîte et page `/groupes/[id]/inviter` : lien actif affiché dès l'ouverture, Copier (« Lien copié. » en `role="status"`, repli champ sélectionné), Partager si possible, Désactiver (confirmation légère), Nouveau lien, « Créer un lien » seulement sans lien actif. **Ouvrir la boîte ne crée jamais de lien** (vérifié : 10 ouvertures, 1 lien avant, 1 après). | `api/src/routes/groups.ts`, `groupService`, dépôts, `InviteForm`, `openapi/openapi.json` régénéré |
| **P2 G** | `/groupes/[id]/membres` : même `RequestsBanner` (ouvert), « Accepter » / « Refuser », actions `validate` / `refuse` conservées. | `routes/groupes/[id]/membres/*` |
| **P2 H** | 0 cible < 44 px mesurée sur toutes les pages et boîtes de la tranche (320, 375, 640, 1280), texte à 150 % et 200 % sans mot coupé ni défilement horizontal sur groupe, projet, formulaires, boîtes (voir mesures). | `scripts/ux-mesure.mjs` |
| **P3 I/J** | `ux-mesure.mjs` : `--click`, `--click-text`, `--then`, `--scope`, `--trap`, `--esc` ; `ux-seed.mjs` : 2 demandes en attente, projet clos, groupe « Jardin ouvert » sans projet, groupe « Équipe test » (modérateur, membre, suspendue), reprise après limite de débit 429. Docs : README, `doc/specification-fonctionnelle-v1.md`, `plan-de-tranches.md`. | |

## Vérifications demandées par le spec

- **(a) Routes** : `gan-harness/slice-19-captures/routes-web-avant|apres.txt` et `routes-api-avant|apres.txt`. Ajouts : `web/src/routes/ajouter/+page.svelte`, `+page.server.ts` et `+server.ts` (une seule URL, `/ajouter`) et `GET /groups/{groupId}/invitations`. Rien n'a disparu.
- **(b)** Il n'existait aucune route de liste des invitations ; le jeton est stocké en clair (`Invitation.token`), d'où la route de lecture.
- **(c)** Le web n'envoyait pas le champ `type` à l'API (l'action ne lit que `name`) ; le type reste un choix d'affichage (R-250), inchangé.
- **(d)** Annonces, agenda et sondages acceptent `?projet=` (un projet inconnu est ignoré, sans erreur).
- **(e)** `parseGroupTab` : `clos` -> Projets + filtre Clos, `participants` -> Membres ; testé (tests unitaires et chargement par rôle).
- **(f)** 403 constatés par requêtes réelles sur ma base jetable : membre, modérateur, suspendue, sans groupe et refusé reçoivent 403 sur `GET` et `POST` des invitations ; membre, suspendue, sans groupe, refusé : 403 sur la création de projet ; modérateur : 201 (autorisé) ; membre et modérateur : 403 pour accepter ou refuser une demande.

## Mesures à 375 px (copie jetable, jeu Montclair étendu, administrateur)

| Écran | Mots UI / totaux | Actions | Hauteur | Cibles < 44 | Plafond |
|---|---|---|---|---|---|
| Groupe, Projets (3 lignes « À faire ici », 3 projets) | 35 / 68 | **15** | 996 px | 0 | 45 / 90 / 14 / 1000 : **actions +1** |
| Groupe, Membres (2 demandes, 4 membres) | 32 / 36 | **15** (16 avant retrait du lien « Gérer le rôle » sur soi) | < 1000 | 0 | 40 / 90 / 14 : **actions +1** |
| Groupe, Annonces / Agenda | 33 / 37 ; 14 / 29 | 10 ; 11 | < 1000 | 0 | ok |
| Projet « Fête du village 2027 » (2 sujets, pas 4) | 30 / 62 | 7 | 817-893 px | 0 | ok |
| Boîte « Que voulez-vous ajouter ? » | 18 / 18 | 8 | zone 339 px | 0 | ok |
| Formulaires en boîte : groupe / projet / sujet / inviter | 18 ; 15 ; 12 ; 20 mots | 6 ; 5 ; 6 ; 7 | 330-490 px | 0 | ok ; champs 1 / 1 / 3 / 1 |
| Pages de repli (/ajouter, /nouveau, inviter, membres) sans JavaScript, 320-1280 | 19-29 mots | 5-8 | < 860 px | 0 | ok ; 1 `h1`, aucun défilement horizontal |
| Barre + fil d'Ariane | | | 57 px (groupe et projet : fil masqué, remplacé par le retour) ; 117 px ailleurs | | |

Audit à battre : groupe 96 mots / 17 actions / 1 531 px ; projet 132 / 13 / 1 815 px. Le dépassement d'une action vient du jeu lui-même : retour + Inviter + ⋯ + 4 onglets + 2 puces + Ajouter + 3 lignes de carte + 3 projets = 16 éléments interactifs que le spec exige tous ; je ne les ai pas supprimés. Hauteur du groupe tenue seulement parce que l'initiale décorative est masquée sous 30 rem.

## Interactions mesurées dans Chrome (profil temporaire, vrais clics)

Tâche 9 (créer un groupe) : Ajouter, Un groupe, Créer = 3. Tâche 6 (proposer un sujet, membre) : Ajouter, Un sujet, Proposer = 3. Tâche 8 : groupe, Inviter, Copier = 3 avec un lien actif (4 sans). Décision d'une demande : 2 depuis l'onglet Membres (ouvrir le bandeau, Accepter) ; 3 depuis l'onglet Projets en passant par l'onglet ; la ligne « Demandes » de « À faire ici » mène à la page de repli où le bandeau est déjà ouvert (carte, Accepter = 2). Tâches 1 à 5, 7, 10 : non remesurées (pages inchangées).

Vérifié dans Chrome : erreur de validation dans la boîte (`role="alert"` focalisé, boîte ouverte), erreur de l'API avec saisie conservée, succès -> page du nouveau groupe / du sujet, boîte fermée ; piège de focus : 24 appuis réels sur Tab et Maj+Tab, 0 sortie, à 375 et 1280 px ; Échap ferme et rend le focus au déclencheur ; accepter une demande : bandeau 2 -> 1, focus sur la demande suivante, message en `role="status"` ; refuser la dernière : bandeau retiré, focus sur la liste des membres ; l'accepté voit le groupe (200), le refusé non (403).

## Décisions et écarts avec les maquettes

- **Description du sujet** : reste obligatoire (API inchangée) : 2 champs (3 avec la liste de projets).
- **Menu ⋯** : « Paramètres du groupe » et « Quitter le groupe » sont proposés à **tous** les membres actifs (l'ancien engrenage l'était, et la page contient les réglages de notifications et le lien « Mes sanctions » propres à chaque membre) ; « Modération » : administrateur et modérateur ; « Transférer l'administration » : administrateur. « Mes sanctions » n'est pas dans le menu (aucune donnée ne dit si une sanction existe sans appel de plus) ; elle reste atteignable depuis les paramètres et la page de suspension. Écart au spec (« Paramètres » réservé à l'administrateur).
- **Fil d'Ariane masqué** sur la page du groupe et du projet (le bouton retour le remplace, pas de doublon) ; `hideBreadcrumb` dans les données de page, la colonne des groupes garde son repère.
- **« À faire ici »** et « Prochaines étapes » : seulement sur l'onglet Projets (plafonds des autres onglets). « Prochaines étapes » est ouverte seulement quand « À faire ici » est absente et que moins de deux étapes sont faites (pas de mémoire de « première visite »).
- **Groupes de sujets** : le groupe du milieu s'appelle « En débat » (débat, relecture) et « En cours » dès qu'il contient une réalisation.
- **Ligne d'action d'un projet** raccourcie côté web (`shortActionLine`) : « Vote à faire, se termine demain » ; phrase de l'API gardée si elle est inconnue.
- **Lignes de la boîte** : « Un sujet » est absent quand aucun projet n'est ouvert, pour tous les rôles ; l'aide « ? » sur les projets est dans l'état vide.
- **Boîte** : « Annuler » ferme tout (pas de retour à la liste). Rôle sans genre, onglets Annonces / Agenda en portes d'entrée, pas de barre d'onglets inférieure, Ajouter dans l'en-tête : écarts annoncés. Initiale du groupe masquée sous 30 rem.
- Le voile de la boîte est un noir à 60 % (pas un jeton) ; la boîte a une bordure `--color-muted-border` (3:1). **Aucun jeton ajouté.**
- 404 groupe inconnu de la route de lecture : 403 uniforme (comme `POST`, pour ne rien révéler).

## Tests ajoutés / baselines

API : `routesSlice19Invitations.test.ts` (6), `prismaSlice19Invitations.integration.test.ts` (1, Postgres). Web : `addOptions` (15), `slice19Add` (19), `groupTab` (8), `groupTodo` (4), `slice19Group` (16), `slice19Project` (6), `projectSections` (+6), `textHelpers` (+2) ; composants : `dialog` (16), `slice19` (38) ; tests existants mis à jour sans être affaiblis (onglets, barre haute, doublure `listActiveInvitations`). Totaux : voir « Résultat de `scripts/ci.sh` ».

## Limites honnêtes / non vérifié

- Plafond « actions visibles » dépassé de 1 sur Projets et Membres (voir ci-dessus) ; le jeu Montclair a 2 sujets (pas 4) dans « Fête du village 2027 ».
- Aucun lecteur d'écran réel ; arbre d'accessibilité non inspecté, seulement rôles et noms en test.
- 150 % et 200 % simulés par `html{font-size}` à 320 et 375 px (pas par le zoom du navigateur) ; la boîte à 200 % a été vérifiée sur la liste « Ajouter », pas sur chaque formulaire. Les requêtes média en `rem` ne suivent pas cette simulation (elles suivent le réglage du navigateur).
- Contrastes : aucune paire nouvelle (jetons existants) ; vérification visuelle clair et sombre seulement, pas des quatre palettes. État « en attente » et page suspendue non capturés (couverts par tests de chargement).
- Contour de focus des onglets (liens) vérifié à l'écran en clair seulement.
- Les pages `annonces`, `agenda`, `sondages` ne sont pas modifiées ; 6 anciennes pages non rephotographiées (aucun style global modifié hors `app.css` additif).
- `HighlightsBlock` et `CreateMenu` restent (utilisés ailleurs ou par des tests) : nettoyage en tranche 23.
- Mobile : `mobile/` non modifié.

## Plan de déploiement

Aucune migration. Déployer l'API (route de lecture additive) **puis** le web (`scripts/deploy.sh`) : le web appelle la nouvelle route (en cas d'erreur de l'API, la page d'invitation affiche un avertissement et « Créer un lien »). Anciens clients mobiles non affectés.

## Nouvelle variable d'environnement

**Aucune.**

## Dev Server

Mes instances : API 3261 et web 3260 sur la base jetable `laccord_copy_s19` (secrets bidons, `MAIL_DRIVER=console`) ; 3200, 3201 et 3205 d'autres processus : non touchés. Arrêtés et base supprimée à la livraison.

## Résultat de `scripts/ci.sh`



`scripts/ci.sh` : sortie 0 de bout en bout (« CI complete OK ») : API **2062** tests (baseline 2055), web **486** (410), composants **399** (343), mobile **1514** (1514), `flutter analyze` : aucun message, `svelte-check` 0 erreur 0 avertissement, `openapi.json` identique à `openapi:print`. `mobile/` non modifié. Une première exécution avait échoué sur un test de ma boîte (espace insécable avant « ? ») : corrigé, relancé.

## Résultat de `scripts/ci.sh` (passe consolidée)

`bash scripts/ci.sh` : sortie 0 (« CI complete OK »). API **2063** tests (base 2062 + 1), web **504** (base 486), composants **434** (base 399), mobile **1514** (base 1514, `mobile/` non modifié), `flutter analyze` : « No issues found », `svelte-check` : 0 erreur, 0 avertissement, `openapi.json` identique à `openapi:print` (aucune route ni schéma modifié : seul un en-tête de réponse a été ajouté). Copie jetable `laccord_copy_s19f` supprimée, serveurs 3280 et 3281 arrêtés par leurs PID.
