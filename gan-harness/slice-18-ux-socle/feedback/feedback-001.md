# Évaluation — Tranche 18, itération 001

## Mode atteint
`playwright` réel (playwright-core piloté sur Chrome sans interface, contextes à profil temporaire), API et web en direct (ports 3251 / 3250) sur une copie jetable de `laccord_dev` (migrations rejouées sur la copie : la base de dev est en retard de plusieurs migrations), jeu Montclair créé par `scripts/ux-seed.mjs`, comptes supplémentaires créés par appels API.

## Score : 83 / 100 — FAIL (seuil 85 ET sections 1 et 3 sans case non cochée)

| Section | Points | Sur |
|---|---|---|
| 1 Parcours fonctionnel | 26 | 30 |
| 2 Plafonds et parcours | 15,5 | 20 |
| 3 Accessibilité | 16 | 20 |
| 4 Design, ton | 8,5 | 10 |
| 5 API et données | 9,5 | 10 |
| 6 Qualité technique | 8 | 10 |

Motif du FAIL : la section 3 « cibles » a une case non cochée (cible < 44 px dans la coquille, bloquante selon la grille) ; le total (83) est aussi sous 85.

## Défauts (par gravité)

### Bloquant / critique
1. Cible < 44 px dans la coquille. Le lien « Aide » du pied de page mesure 30 x 44 px (largeur 30) sur TOUTES les pages connectées, à 375 px et à 1280 px (mesuré par `getBoundingClientRect` sur a-faire, groupes, groupe, projet, vote final, paramètres, etc.). Reproduction : se connecter, ouvrir `/a-faire`, mesurer `footer a` « Aide ». Correction : `min-width: 44px` (ou padding horizontal) sur les liens du pied de page.

### Majeur
2. Plafond de mots dépassé avec 6 cartes. Paul (5 cartes) : 58 mots d'interface hors symboles (<= 60 : OK), 119 totaux (<= 150). Marie (6 cartes dont 3 sondages) : environ 67 mots d'interface (> 60), 141 totaux. Cause : l'échéance en clair très longue (« Se termine le 12 novembre à 0 h 31 », 9 mots) répétée sur chaque carte. Correction : « Jusqu'au 12 novembre », ou jour seul quand l'heure n'apporte rien. (Les échéances à 0 h 31 viennent de ma base de test, mais le format long reste.)
3. HTML invalide sur `/a-faire` : `<p class="text" hidden>` du composant `HelpButton` est rendu DANS `<p class="summary">`. Svelte journalise `node_invalid_placement_ssr: <p> cannot be a descendant of <p>` (journal du serveur web) et avertit d'un risque de `hydration_mismatch`. Correction : `<div>`/`<span>` dans le composant ou le parent.
4. Menu « Mes groupes » : nom accessible « groupes » (le « Mes » est dans un `<span class="long">` masqué), libellé visible « Groupes » à 375 px alors que la grille attend « Mes groupes ». Correction : `aria-label="Mes groupes"` sur le résumé, ou texte complet.
5. Un menu `<details>` ouvert reste ouvert quand le focus quitte son contenu par Tab (6 Tab : le menu « Groupes » reste ouvert pendant que le focus est sur « Ajouter »). La grille exige « Tab sort proprement ». Échap, clic extérieur et « un seul menu ouvert » fonctionnent. Correction : fermer sur `focusout` hors du `<details>`.

### Mineur
6. Écarts à la maquette `01-accueil.html` : cartes avec bordure brune (la maquette : miel sans bordure) ; pastille « ! » sur chaque carte (la maquette : seulement dans la pastille de la barre), ce qui ajoute du bruit visuel ; « Du nouveau » sans chevron ni « N messages sans action » (la maquette) ; contexte d'événement sans date (déclaré) ; barre haute à 375 px = icônes + mots (déclaré) ; « Ajouter » discret et non plein vert (déclaré) ; colonne « Cette semaine » absente (déclaré). Ordre des cartes conforme à l'échéance, pas à la maquette (vote final d'abord) : cohérent avec la règle d'urgence.
7. Carte d'événement complet : « Je viens » est proposé alors que l'événement est complet ; au clic RIEN n'est enregistré (vérifié : `maReponse` reste null), la carte passe à « Répondre » avec `role="alert"` « L'événement est complet. Ouvrez-le pour voir vos options. ». Correct et sûr, mais coûte un clic inutile (l'API de liste n'expose pas `complet`).
8. Pages anciennes : cibles < 44 px persistantes (affichage : 11, sujet : 9, paramètres du groupe : 6, vote final : 4, événement/sondage : 4, créer un groupe : 5), déclarées par le générateur comme relevant des tranches 19 à 23 ; non pénalisées ici. Aucun débordement ni chevauchement constaté.
9. Test API `prismaSlice15Deletion.integration.test.ts` fragile (hérité, pas de la tranche 18) : il cherche la chaîne « 515151 » dans tout contenu de base, y compris les UUID : 1 échec sur 3 exécutions de la suite (« public.notifications.id contient 515151 »).
10. Parcours `connexion?next=/parametres/affichage` avec code : non conclu dans le navigateur (mon script a cliqué « Renvoyer l'e-mail » ; non rejoué). Couvert seulement par les tests unitaires de `postAuthRedirect`.

## Priorité 1 : endpoint `GET /accueil/a-faire` (solide)
- Cohérence : pour 7 comptes + 3 supplémentaires, `total` = somme des `actionsAttendues` de `/accueil`, avant et après actions (Je viens, J'ai lu, clôture d'un projet, vote d'intérêt ajouté, événement ajouté, sondage), y compris Marie 2 groupes.
- Pas de fuite : membre en attente (0), compte sans groupe (0), suspendu par sanction (0, groupe visible SUSPENDU dans /accueil, aucune action), exclu (0), ancien membre ayant quitté (0), second groupe invisible pour les non-membres (Paul ne voit rien du Comité ; Olivier rien de Montclair). Paramètres `?groupId=`, `?userId=`, `?limit=-1` ignorés. Projet clos : actions retirées de la liste ET de la pastille.
- Sans session : 401 typé `{"error":"UNAUTHENTICATED"}` ; cookie bidon 401 ; POST 404 ; aucun 500 rencontré.
- Charge : nombre de messages SQL (proxy TCP, messages Bind/Query) : 16 (0 groupe), 17 (11 groupes), 18 (1 et 2 groupes avec projets) ; `/accueil` : 16-17. Constant, indépendant du nombre de groupes, +1 requête pour les noms de projet. Temps : 9 à 23 ms.
- Contrat : `openapi:print` régénère un fichier identique (`git status` propre), 183 lignes ajoutées, aucune supprimée ; aucune migration ; `mobile/` inchangé (diff vide) ; routes : seules `/a-faire` (web) et `GET /accueil/a-faire` (API) ajoutées (diff git recalculé contre 5ad44d8).

## Priorité 2 : page `/a-faire`
- « Je viens » : 1 clic, carte retirée, `role="status"` « Réponse enregistrée : vous venez. », pastille = liste = API, focus sur le bouton de la carte suivante. Cas complet : rien d'enregistré, alerte, focus sur le message. « Voter » mène à `/sujets/{id}/vote-final`. « J'ai lu » : carte retirée, « Lecture confirmée. », pastille 6 -> 5.
- Sans JavaScript : « Je viens » (formulaire natif) fonctionne, message de statut, pastille mise à jour ; menus `<details>` s'ouvrent.
- SSE et R-222 : page ouverte, un événement urgent créé par un autre compte : la pastille passe de 5 à 6 en moins de 4 s, l'ordre et le nombre de cartes ne bougent pas, apparaît « La liste a changé. Actualiser la liste » (role status) ; après clic, la nouvelle carte est en tête.
- États : vide (« Rien ne vous attend pour le moment. » + « Voir mes groupes »), aucun groupe (Créer / Rejoindre), API injoignable (« Le service est momentanément indisponible. » + « Réessayer », idem `/groupes`), hors ligne (bandeau visible), connexion Léa -> `/a-faire`.
- Observation : le serveur web est tombé une fois pendant mon évaluation ; cause probable : un test web (« build de test ») réécrit `web/build` ; non reproduit en coupant l'API. Non imputé à la tranche.

## Priorité 3 : coquille
- Colonne de groupes : absente à 1023 px, présente à 1024 px (groupe courant marqué, pastilles) ; menus sans JS OK ; Échap ferme et rend le focus au résumé ; un seul menu ouvert ; clic extérieur ferme ; lien d'évitement premier au Tab ; déconnexion OK ; `/` -> `/a-faire` connecté, `/connexion` connecté -> `/a-faire`, `/` anonyme -> `/connexion` ; `/groupes` fonctionne. 21 pages échantillonnées à 375 et 320 px : HTTP 200, un seul `h1`, aucun défilement horizontal, repères header/nav/main/footer, titres explicites.
- Barre haute : 57 px à 375 px (93 px à 320 px) ; barre + fil d'Ariane : 117 px (<= 120) sur 17 pages à 375 px (153 px à 320 px). Fil d'Ariane : 2 éléments partout.
- Menu « Mes groupes » avec 11 groupes : liste défilante (512 px de haut), « Tous mes groupes / Créer / Rejoindre » présents.

## Priorité 4 : mesures faites à la main (navigateur, 375 px, Paul, 5 cartes)
- Mots rendus dans `<main>` : 119 totaux ; mots d'interface 58 sans le contenu de membres et sans symboles ; 64 avec les « ? » et « ! ». Maquette 48 / 119.
- Actions visibles : 9 (maquette 8, plafond 12).
- Hauteur du document : 1 359 px (plafond 1 700 ; première action visible sans défiler). Marie 6 cartes : 1 578 px.
- Barre haute : 57 px ; avec fil d'Ariane : 117 px.
- Cibles < 44 px : 1 (pied de page « Aide »).

## Priorité 5 : accessibilité
- Contrastes calculés dans le navigateur (couleur calculée, fond effectif, 4,5 ou 3 pour grand texte) sur `/a-faire` et `/groupes`, 10 combinaisons (clair, sombre, protanopie, deutéranopie, tritanopie clair et sombre, contraste élevé clair et sombre, automatique + `prefers-contrast: more` clair et sombre) : 0 échec sur 93 et 40 textes.
- Arbre d'accessibilité : `banner`, `navigation "Navigation principale"`, `link "À faire 6 actions attendues"`, `heading level=1`, `list "À faire maintenant"`, `article` nommé, boutons « Je viens : {titre} », « Voter : {titre} » ; aide « ? » : `aria-expanded`, `aria-controls`, `aria-describedby`, nom « Aide : comment lire cette liste ». Défauts : 3 et 4.
- 640 px (200 %) : pas de débordement sur `/a-faire`. Zoom réel, `prefers-reduced-motion`, lecteur d'écran réel : non vérifiés.

## Priorité 6 : fidélité et ton
Structure fidèle (« Bonjour {prénom} », « N choses vous attendent. » avec accords, « ? » fermé, cartes miel arrondies, bouton vert plein, « Du nouveau » replié, colonne de groupes). Vouvoiement partout ; aucun « Bravo » ni tutoiement dans le diff web. Écarts : défaut 6.

## Priorité 7 : non-régression
- API : 2 055 tests (baseline 2 026) : exécutions 1 / 2 / 3 = 2 054 + 1 échec fragile hérité (défaut 9), 2 055, 2 055. Web : 404 (baseline 373). Composants : 341 (320). Mobile : `flutter test` 1 514 (1 514), tous verts.
- Mutation volontaire sur `api/src/domain/todoList.ts` (restauré à l'identique, `git status` propre) : tri inversé -> 5 tests en échec ; `total = actions.length` -> 2 ; périmètre élargi à tous les statuts -> 4. Tests réels, non tautologiques.
- Tests existants modifiés : seulement destinations (`/groupes` -> `/a-faire`), `nav` dans les données, fil d'Ariane à 2 éléments, contraste étendu aux 3 palettes (non affaibli).
- Non rejoués : `scripts/ci.sh` complet, `svelte-check`, `flutter analyze`.
- Pages anciennes avec les nouveaux jetons : groupe, projet, sujet, vote final, paramètres du groupe, compte, événement, sondage, annonces chargent sans chevauchement ni débordement (4 captures consultées).

## Non vérifié
Tâches 5 à 8 (nombre de clics), vote complet (3 interactions : seul « Voter -> page de vote » vérifié), « Voir et accepter » (RESPONSABLE) et événement à valider dans le navigateur, `next` après connexion dans le navigateur, hover/focus de chaque contrôle, `ci.sh`, zoom 200 % réel, lecteur d'écran réel.

## Actions pour passer
1. Largeur du lien « Aide » du pied de page >= 44 px.
2. Réduire le texte d'échéance (plafond de 60 mots d'interface à 6 cartes).
3. Corriger le `<p>` imbriqué dans `HelpButton`.
4. Fermer les menus au `focusout`, nommer le menu « Mes groupes ».
5. Rapprocher la carte de la maquette (bordure, « ! » par carte, « Du nouveau »).

## Hygiène
Processus arrêtés par PID (miens : web 3250, API 3251, proxy de comptage) ; bases `laccord_copy_ev18` et `laccord_ev18_test` supprimées ; `laccord_dev` non modifiée ; `api/.env` non lu (chargé seulement par les outils du dépôt) ; aucune requête de production. Réserve : le dossier temporaire de session était partagé avec d'anciens évaluateurs ; j'y ai écrasé `api.log`, `web.log` et `seed.json` (anciens journaux/données de test, hors dépôt) ; mes fichiers sont préfixés `ev-`. Captures : dossier `evshots/` du scratchpad de la session (hors dépôt).
