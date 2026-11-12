# Generator State — Tranche 18 (refonte UX, socle web : jetons, composants, coquille, accueil « À faire »), itération 1

## Réalisé, par priorité

| Priorité | Contenu | Où |
|---|---|---|
| **P1 A** | `GET /accueil/a-faire` (lecture, `requireAuth`, 401 typé). Fonction PURE `buildTodoList(facts, now)` qui réutilise `deriveActions`, `computeHome`, `describeAction` ; tri : urgent, échéance, type (règle de `compareActionsByUrgency`), puis rang du groupe dans l'accueil (épinglés d'abord), puis titre, puis identifiant (ordre total). `total` = somme des `count` = somme des `actionsAttendues` (testé en unitaire, route, Postgres). Noms de projet : UNE lecture (`HomeRepository.loadProjectNames`). Champ `urgent` (annonce urgente) ajouté au DTO. Liens construits par le web à partir des identifiants. | `api/src/domain/todoList.ts`, `homeService.getTodo`, `api/src/routes/home.ts`, `api/src/contract.ts`, `openapi/openapi.json` régénéré (+180 lignes, aucun chemin existant modifié) |
| **P1 B** | Jetons dans `web/src/app.css` : `--color-ok`, `--color-ok-ink`, `--color-ok-bg`, `--color-pour`, `--color-contre`, `--color-sunken` (#f3ecdc), rayons, ombres, espacements, échelle typographique en rem, largeur de lecture ; une valeur dans CHAQUE thème et CHAQUE palette (clair, sombre, protanopie, deutéranopie, tritanopie, contraste élevé clair et sombre, blocs « Automatique » identiques). Composants : `Tabs` (tablist, flèches, Début/Fin, compteur dans le nom), `Card`, `TodoCard`, `HelpButton` (« ? », repli `<details>` sans JavaScript), `EmptyState`, `StatusChip`, `StatusMessage` (status/alert). Rayons 16 px / 12 px appliqués à toutes les pages existantes (script de remplacement, 41 cartes, 8 boutons). | `web/src/app.css`, `web/src/lib/components/*`, `web/tests/themeContrast.test.ts`, `web/tests/component/slice18Base.test.ts` |
| **P1 C** | Coquille : `TopBar` (logo vers `/a-faire`, À faire + pastille lue « N actions attendues », Mes groupes en menu, Ajouter en menu à 2 entrées, cloche, avatar avec Mon compte / Aide / À propos / Se déconnecter), `MenuDetails` (`<details>` natif ; Échap ferme et rend le focus, un seul menu ouvert, fermeture au clic ailleurs et après navigation), `SideNav` (colonne dès 1024 px, groupe courant en gras + trait), fil d'Ariane sur une ligne et 2 éléments (`Breadcrumb`), pied de page d'une ligne (À propos, Accessibilité, Aide), contenu limité à 40 rem. La liste des groupes vient d'UN seul `GET /accueil` par requête (`getHomeOnce`, partagé avec `/groupes`) ; en cas d'échec, menus réduits à « Tous mes groupes » et la page s'affiche. Mise à jour en direct de la pastille et de la colonne par l'événement SSE `home` (contenu immédiat, ordre conservé : R-222). | `web/src/routes/+layout.svelte`, `+layout.server.ts`, `web/src/lib/nav.ts`, `TopBar`, `SideNav`, `MenuDetails` |
| **P1 D** | `/a-faire` : « Bonjour {prénom} », « N choses vous attendent. » (accords), aide « ? » fermée, cartes par type (boutons : Voter, Donner mon avis, Voir et accepter, Répondre, J'ai lu + Lire, Je viens + Je ne viens pas, Voir les demandes, Voir les propositions), « Du nouveau » replié, états (vide, aucun groupe, API injoignable + Réessayer, squelettes, hors ligne). Actions de formulaire natives `?/repondre` et `?/lire`. Redirections vers `/a-faire` : `/`, connexion (code, lien), `bienvenue`, `compte-en-suppression`, `postAuthRedirectPath` ; fil d'Ariane « Accueil » -> `/a-faire`. R-222 pour la liste (`mergeTodoUpdate`) : contenu remplacé tout de suite, ajout/retrait/ordre sur « Actualiser la liste » ou au retour sur l'écran ; « Liste mise à jour » seulement si le visible change. | `web/src/routes/a-faire/*`, `web/src/lib/todo.ts` |
| **P2 E** | `scripts/ux-seed.mjs` (refuse base non `laccord_copy_*` / `laccord_ux_*`, hôte non local, API non locale : vérifié) et `scripts/ux-mesure.mjs` (Chrome sans interface, profil temporaire, fermeture par PID du seul processus lancé ; convention `data-ugc` pour le contenu des membres ; `--theme`, `--nojs`, `--sessions`, `--tag`, `--shots`). | `scripts/` |
| **P2 F/G** | Captures `gan-harness/slice-18-captures/` (375, 640 = 200 %, 1280, sombre, sans JS, menus ouverts, états, 7 anciennes pages), docs : `doc/specification-fonctionnelle-v1.md`, `doc/charte-graphique.md`, `README.md`, `gan-harness/ux/plan-de-tranches.md`. | |
| **H** | `mobile/` NON modifié (`git diff` vide). | |

## Vérifications demandées par le spec

- **(a) `loadHomeFacts`** : charge toutes les adhésions (tous statuts) ; les actions ne portent que sur les groupes où la personne est membre ACTIF et non suspendue par sanction (`deriveActions`), sujets de projets EN_COURS seulement (projets clos exclus), échéances passées ignorées. Le nom du projet n'y était PAS : ajout de `loadProjectNames` (une requête).
- **(b) Réponse à un événement** : `PUT /agenda/evenements/{id}/reponse` `{reponse, personnes?}` (1 par défaut). « Je viens » avec 1 personne est complet, sauf événement complet (EVENT_FULL ou liste d'attente), fenêtre fermée, sans inscription, annulé. L'action `?/repondre` relit donc la fiche (`GET`) avant d'enregistrer : complet ou fermé -> RIEN n'est enregistré, la carte passe à « Répondre » (lien vers la fiche) avec un message `role="alert"` ; si la place disparaît entre les deux appels, le message dit « liste d'attente », jamais « vous venez ». « Je ne viens pas » n'exige que la fenêtre ouverte.
- **(c) Actions d'administration comptées** : `ADHESION` (administrateur actif), `EVENEMENT_VALIDATION` (administrateur ou modérateur actif). Incluses dans la liste et dans la pastille (testé).
- **(d) Cache** : `getHomeOnce` / `getTodoOnce` dans `requestCache` (clé par requête). Le layout lit `GET /accueil` une fois par navigation (le layout se relance à chaque navigation, comme pour `me` et le compteur de notifications) ; `/groupes` réutilise cette lecture (0 appel de plus). Sur `/a-faire` : `me`, compteur, `GET /accueil`, `GET /accueil/a-faire` (un appel de plus que « au plus un » par page n'est pas nécessaire : le `GET /accueil` est le seul ajout ; la liste est propre à la page).
- **(e) Routes** : `gan-harness/slice-18-captures/routes-web-avant|apres.txt` et `routes-api-avant|apres.txt` : seules `/a-faire` (web) et `GET /accueil/a-faire` (API) sont ajoutées, rien n'a disparu. `GET /accueil/donnees` (web) accepte `?liste=a-faire` (aucune route ajoutée).

## Charge de l'API (mesurée)

Test Postgres `prismaSlice18Todo.integration.test.ts` : **17 requêtes** (BEGIN + 14 lectures + COMMIT pour les faits de l'accueil, + 1 lecture des noms de projet) avec 1 groupe comme avec 10 groupes. Temps de réponse sur la copie jetable de la base de dev : non chronométré en bout de chaîne (voir « Non vérifié »).

## Mesures à 375 px (copie jetable, jeu Montclair, `scripts/ux-mesure.mjs`)

| Écran | Mots UI / totaux | Actions | Hauteur | Cibles < 44 | Barre + fil |
|---|---|---|---|---|---|
| `/a-faire` (Paul : 5 cartes) | 60 / 121 | 8 | 1 381 px | 0 | 57 px |
| `/a-faire` (Marie : 7 cartes dont 3 sondages) | 64 / 127 | 7 | 1 430 px | 0 | 57 px |
| `/a-faire` (admin : 3 cartes) | 44 / 82 | 5 | 1 013 px | 0 | 57 px |
| Page avec fil d'Ariane (groupe, agenda, paramètres...) | | | | | 117 px (≤ 120) |

À 320 px la barre passe sur deux rangs (93 px). Aucun défilement horizontal mesuré (375, 320, 640, 1280). Un seul `h1` sur l'accueil. Maquette de référence : 48 / 119 / 8 / 1 584 px ; l'écart de mots vient des cartes de sondage et d'événement qui ont une ligne d'échéance.

## Parcours (clics depuis l'ouverture)

Tâche 1 : 0. Tâche 2 (voter) : 3 (Voter, choisir, valider) ; vérifié : « Voter » mène à `/sujets/{id}/vote-final`. Tâche 3 : 1, vérifié dans Chrome (carte disparue, message `role="status"`, pastille 7 -> 6, focus sur la carte suivante). Tâche 4 : 2 (carte, bouton d'avis sur le sujet). Tâches 5 à 8 : pages non modifiées ; leurs chemins passent toujours par groupe/projet/sujet (nombre d'interactions inchangé : non remesuré dans le navigateur, voir « Non vérifié »).

## Décisions

- Le texte d'échéance est écrit par le web (`whenText`, heure de Paris, « Se termine demain à 18 h ») ; le `libelle` de l'API (« se termine demain ») reste disponible (mobile, tranche 24).
- Pas de second texte sur les cartes « Tâche à accepter » et « À confirmer » (le type le dit déjà) : barème de mots.
- « Accessibilité » du pied de page mène à `/parametres/affichage` (aucune déclaration d'accessibilité n'existe encore ; pas de lien factice).
- À partir de 1024 px, « Mes groupes » est un simple lien dans la barre (la colonne porte la liste) ; dessous, c'est le menu.
- « Du nouveau » : un lien par groupe d'après `nouveautes`, replié.
- Pas de bump de `API_VERSION`.
- Titre de page : « À faire · Laccord ».
- Correction hors périmètre mais nécessaire : l'encart de découverte de la page projet était rendu DANS l'en-tête flex et écrasait le titre (visible sur la capture) ; déplacé après l'en-tête.

## Écarts avec la maquette `01-accueil.html`

- **Colonne « Cette semaine » (vue large) : NON implémentée** (aucune donnée dans l'API ; à confirmer par l'utilisateur après test).
- Contexte d'un événement : « Projet · Groupe » (pas la date de l'événement : l'API de la liste ne la fournit pas).
- Barre mobile : la maquette montre une barre d'onglets en bas (tranche 24 pour le mobile natif) ; ici le web garde une barre haute à icônes et mots.
- Barre haute large : la maquette a un bouton « Ajouter » plein vert ; ici c'est un menu `<details>` discret (la boîte de dialogue arrive en tranche 19).
- La carte « Sondage » montre « Se termine lundi à 0 h 11 » dans le jeu de données de test (échéances créées par durée en jours).

## Tests ajoutés / baselines

API : `todoList.test.ts` (18), `routesSlice18Todo.test.ts` (8), `prismaSlice18Todo.integration.test.ts` (3 sur Postgres), conformité OpenAPI (+2). Web : `slice18Todo.test.ts` (21), `accueilDonnees` (+1), composants `slice18Base.test.ts` (13) et `slice18Shell.test.ts` (7), contraste (+7). Tests existants mis à jour sans être affaiblis : destinations `/a-faire` (postAuthRedirect, publicAccess, slice15Actions), fil d'Ariane à deux éléments (navigation.test.ts), `nav` dans les données de page.
Totaux et `ci.sh` : voir la fin du rapport (section « Résultat de `scripts/ci.sh` »).

## Limites honnêtes / non vérifié

- Aucun lecteur d'écran réel ; arbre d'accessibilité non inspecté par un outil, seulement par les tests de rôles et noms.
- 200 % simulé par une fenêtre de 640 px, pas par le zoom du navigateur.
- Les pages anciennes gardent leurs défauts propres (cibles < 44 px sur la fiche sujet, un lien de retour de 12 px sur le projet) : leur cure est en tranches 19 à 23. Les mots d'interface des pages anciennes ne sont pas séparés du contenu de membre (pas encore de `data-ugc`).
- Le parcours R-222 en direct (événement SSE) est couvert par des tests de fusion, pas rejoué dans un navigateur avec un second compte.
- Contrastes calculés par test (formule WCAG) ; vérification visuelle faite sur les captures claire et sombre de l'accueil, pas des quatre palettes.
- Les tâches 5 à 8 n'ont pas été recomptées dans le navigateur (pages inchangées).
- Temps de réponse de `GET /accueil/a-faire` sur la copie complète de la base de dev non chronométré.
- Bruit : une API d'un ancien évaluateur écrivait dans un journal du dossier temporaire partagé (`api.log`) ; je n'y ai pas touché et utilise `api-s18.log`.

## Plan de déploiement

Aucune migration. Déployer l'API (route additive) puis le web (`scripts/deploy.sh`). Les anciens clients mobiles ne sont pas affectés (aucun chemin existant modifié).

## Nouvelle variable d'environnement

**Aucune.**

## Dev Server

Mes instances : API 3241 et web 3240 sur la base jetable `laccord_copy_s18` (`MAIL_DRIVER=console`, secrets bidons). Les serveurs 3200/3201 d'un ancien évaluateur n'ont pas été touchés.

## Résultat de `scripts/ci.sh`

Sortie 0, de bout en bout : API **2055** tests (baseline 2026), web **404** (373), composants **341** (320), mobile **1514** (1514), `flutter analyze` : aucun message, `svelte-check` 0 erreur 0 avertissement, `vite build`, rejeu des migrations, audit : verts. `openapi.json` identique à `openapi:print`. Mes serveurs de test (3240/3241) et la base jetable `laccord_copy_s18` ont été arrêtés / supprimés à la livraison (par PID, rien d'autre touché).

## Corrections après évaluation 001 (83/100)

| # | Point | Correction | Vérification |
|---|---|---|---|
| 1 | Lien « Aide » du pied de page 30 x 44 px | Liens du pied de page : `min-width: 44px`, padding horizontal ; libellé honnête « Affichage et accessibilité » (point 14) | `ux-mesure.mjs` mesure maintenant aussi le pied de page : 0 cible < 44 px à 320, 375, 640, 1280 |
| 2 | Mots d'interface > 60 | Échéance COURTE sur la carte (« Demain, 18 h », « Jusqu'à jeudi », « Jusqu'au 12 nov. », « Avant le 12 nov. » ; l'heure seulement pour aujourd'hui et demain) ; la phrase complète reste lue par les lecteurs d'écran (texte masqué `whenFull`) | Paul (5 cartes) **46** mots d'interface / 115 totaux, Marie (7 cartes) **50** / 130, 375 px |
| 3 | HTML invalide (aide dans un `<p>`) | `<div class="summary">` + `<p>` ; test statique ; aucun `node_invalid_placement` ni `hydration_mismatch` dans le journal du serveur web après navigation (0 occurrence) | journal web, test `slice18Todo` |
| 4 | Nom accessible du menu des groupes | Libellé visible et nom accessibles identiques : « Groupes » (le lien large écran reste « Mes groupes ») | mesuré |
| 5 | Menu ouvert après Tab | Fermeture à la sortie du focus déjà en place (`focusout` + `relatedTarget`) ; vérifié avec de vraies touches Tab dans Chrome (le menu se ferme, Échap ferme et rend le focus) | script Chrome |
| 6 | Focus des onglets rogné | `padding` de 3 px sur la liste et `outline-offset` négatif ; non vérifié visuellement (aucune page n'utilise encore les onglets) | |
| 7 | Texte tronqué | Plus de `line-clamp` ni de points de suspension : titre et contexte passent à la ligne | 320 px sans débordement horizontal |
| 8 | Régions muettes | Hors ligne : région `role="status"` toujours présente, contenu injecté ; « La liste a changé » : `StatusMessage` toujours présent, bouton « Actualiser la liste » dehors ; squelette annoncé par un `role="status"` masqué, liste `aria-hidden` | test composant, Chrome |
| 9 | Page `/a-faire` | (a) deux régions distinctes (résultat d'action effacé après 8 s, « Liste mise à jour. ») ; (b) garde de péremption contre l'état LOCAL (`isStaleSnapshot`, testée) ; (c) l'erreur de chargement disparaît dès qu'une relecture réussit ; (d) `primaryHref` renvoie `null` ou un repli sûr (jamais de segment nul), segments encodés, bouton masqué si pas de lien ; (e) focus sur la phrase de l'état vide quand la dernière carte part | tests `slice18Todo` |
| 10 | Scripts | `ux-seed.mjs` exige `--confirm-disposable <nom de la base>` égal à celui de `DATABASE_URL` et un port explicite pour l'API ; `ux-mesure.mjs` : port de débogage aléatoire (`--remote-debugging-port=0`, lu dans `DevToolsActivePort` du profil temporaire) ; `*.sessions.json` ignoré (`git check-ignore` vérifié) | |
| 11 | Onglets | Repli sur le premier onglet si la sélection est inconnue (test) | |
| 12 | Colonne des groupes | `aria-current="page"` seulement sur la page exacte du groupe, `"true"` sur ses sous-pages | |
| 13 | Barre à 320 px | Aucun débordement horizontal mesuré (deux rangs, 93 px) ; texte agrandi non testé | |
| 14 | Divers | Avatar « MD, menu du compte de … » ; « Créer un groupe » partout ; chevron pivotant sur Mes groupes, Ajouter, avatar (dès 640 px) et « Du nouveau » ; squelette annoncé | |
| 15 | Écarts de maquette | **Déclarés** : bordure brune fine sur les cartes « À faire » (contraste du miel, jeton `--color-warning-border`) ; pastille « ! » sur chaque carte (règle R-230 : action attendue) ; « Du nouveau » avec compteur de nouveautés | |
| 16 | Test fragile de suppression de compte | Sentinelles non hexadécimales (`zq-515151-zq`, `zq-424242-zq`) ; 5 exécutions de suite vertes | |
| 17 | Rayons en dur | Remplacés par `--radius-button` dans les 7 composants listés (cercles à 50 % conservés) | |
| 18 | Test de build | `publicEnvLeak.test.ts` construit dans un dossier temporaire (`LACCORD_BUILD_DIR`, lu seulement par `svelte.config.js` au build, valeur par défaut `build` ; variable d'outillage de test, pas de configuration de fonctionnement) ; le dossier est supprimé à la fin | |

**Plafonds remesurés (375 px)** : Paul 46 / 115 / 10 actions / 1 601 px ; Marie 50 / 130 / 11 / **1 820 px** (7 cartes : au-delà du plafond de 1 700 px prévu pour 5 à 6 cartes ; non corrigé, la hauteur vient des cartes sans troncature) ; barre 57 px, 117 px avec fil d'Ariane.
**Non fait / non vérifié** : contour de focus des onglets non vérifié visuellement ; texte agrandi à 200 % de la taille de police non remesuré ; aucun test Chrome de la course SSE en direct.

**Résultat final de la passe** : `scripts/ci.sh` sortie 0 (API 2055, web 407, composants 342, mobile 1514, `flutter analyze` propre, `svelte-check` 0) ; deux exécutions API supplémentaires consécutives vertes (2055 chacune, donc 3 au total) ; `openapi.json` à jour (aucun changement d'API dans cette passe).

**Texte agrandi (évaluation 002)** : barre haute en `flex-wrap` (plus de `nowrap`), seuils de mise en page en rem, `overflow-wrap: break-word` partout (fin de `anywhere`, cause de « Événemen / t »), blocs `GroupBlock`, `TodoCard`, `HighlightsBlock`, tête et cartes de la page du groupe passent à la ligne. Mesuré dans Chrome (mon processus) à 320 et 375 px avec `html{font-size:200%}` et 150 % sur `/a-faire`, `/groupes`, le groupe, un sujet : aucun défilement horizontal, aucun mot coupé (détecteur ajouté à `ux-mesure.mjs --fontsize`), un h1, 0 cible < 44 px sur la coquille et l'accueil. Restent des cibles de la fiche sujet (lien de membre étendu par pseudo-élément, résumé « Voir le détail » de 32 px) : page non refaite. Menu : fermeture robuste (Échap/Tab pris en compte avant l'événement `toggle`). Règle de hauteur par carte ajoutée à `architecture.md` §6. Test `textScaling.test.ts`.
