# Évaluation — Tranche 18, itération 002 (après corrections, dernier commit 8f50198)

## Mode atteint
`playwright` réel (playwright-core sur Chrome sans interface, profils temporaires), API 3251 / web 3250 (build neuf de HEAD) sur une copie jetable neuve de `laccord_dev` (migrations rejouées sur la copie), jeu Montclair par `scripts/ux-seed.mjs` (avec `--confirm-disposable`), comptes supplémentaires par appels API.

## Score : 90 / 100 — PASS (seuil 85), avec réserves à corriger

| Section | Points | Sur | Itération 1 |
|---|---|---|---|
| 1 Parcours fonctionnel | 28,5 | 30 | 26 |
| 2 Plafonds et parcours | 17,5 | 20 | 15,5 |
| 3 Accessibilité | 16 | 20 | 16 |
| 4 Design, ton | 8,5 | 10 | 8,5 |
| 5 API et données | 10 | 10 | 9,5 |
| 6 Qualité technique | 9,5 | 10 | 8 |

La section 3 reste à 16 : le bloquant de la cible 44 px est levé (+), mais un défaut neuf est découvert à 200 % de taille de texte (voir M1). Aucun défaut bloquant de la grille n'est ouvert.

## Vérification des demandes

### (1) Le bloquant : cibles >= 44 x 44 px — CORRIGÉ
Mesure maison (`getBoundingClientRect`, éléments visibles de `header`, `footer`, `aside`, `nav`, fil d'Ariane, plus chaque menu `<details>` ouvert un à un) sur 14 pages (a-faire, groupes, groupe, projet, sujet, vote final, annonces, agenda, événement, sondage, paramètres du groupe, compte, affichage, connexion) à 320, 375, 640 et 1280 px : 0 contrôle de coquille < 43,5 px (le lien « Aide » du pied de page est maintenant à 44 px). Barre haute 57 px (93 px à 320 et 640 px, deux rangs) ; barre + fil d'Ariane 117 px à 375 px (<= 120). Un seul `h1` partout, aucun défilement horizontal en taille de texte normale. Les seuls liens < 44 px restants sont des liens de contenu de pages anciennes (sujet : « Voir les 1 autres raisons », titres de questions ; fiches « Camille Roux (ouvrir la fiche) » 97 x 25), hors périmètre déclaré (tranches 19 à 23).

### (2) Plafonds (375 px, mesures maison dans `<main>`, texte masqué exclu, contenu de membres `data-ugc` exclu)
| Compte | Cartes | Mots d'interface | Mots totaux | Actions | Hauteur | 1re action |
|---|---|---|---|---|---|---|
| Paul | 6 | 46 (53 avec symboles « ? » « ! ») | 126 | 10 | 1 601 px | 303 px |
| Marie | 7 | 50 (58 avec symboles) | 143 | 11 | **1 820 px** | 325 px |
| Camille | 3 | 29 | 73 | 4 | 986 px | 325 px |
Marie à 1 280 px : 1 739 px. Plafonds 60 mots / 150 / 12 actions : respectés dans tous les cas. Hauteur : 1 700 px respecté pour 6 cartes (1 601), dépassé de 120 px (7 %) pour 7 cartes (1 820).
Jugement sur le plafond : le plafond de 1 700 px est écrit pour « 5 à 6 cartes » (architecture §6) ; l'écart de Marie est celui d'une carte de plus (une carte mesure environ 190 à 220 px une fois les titres et contextes passés à la ligne sans troncature). Le plafond n'est pas à relever pour 5 à 6 cartes ; il faut l'écrire par carte au lieu de le laisser flou : 1 700 px jusqu'à 6 cartes, puis environ 190 px par carte supplémentaire (7 cartes : 1 850 px). Dépassement non pénalisé comme défaut, mais à consigner dans `architecture.md` §6.

### (3) HTML valide et noms accessibles — CORRIGÉ
- Journal du serveur web (build de production) après toutes mes navigations : 0 occurrence de `node_invalid_placement` / `hydration_mismatch`, aucune erreur ni avertissement console du navigateur sur `/a-faire` (375 et 1280).
- SC 2.5.3 : « Groupes » (nom = libellé visible) ; avatar : libellé visible « PM », nom « PM, menu du compte de Paul Martin » (contient le visible) ; cloche : visible « 9 », nom « Notifications, 9 non lues » ; « À faire 6 actions attendues » ; « Ajouter ». À 1 280 px, le lien visible « Mes groupes » a pour nom « Mes groupes ».

### (4) Régions `role="status"` — CORRIGÉ
Au chargement : région du compteur de notifications (polite), une région d'alerte globale (assertive, vide), région hors ligne vide dans la coquille, 3 régions `status` vides dans `<main>` (résultat d'action, « liste mise à jour / a changé », squelette). Hors ligne : événement `offline` -> la région existante reçoit « Vous êtes hors ligne… » (visible) ; retour en ligne : bandeau masqué. « La liste a changé. » apparaît dans une région déjà présente (R-222 : `status:La liste a changé.` constaté).

### (5) Page `/a-faire`
- R-222 : page ouverte, un événement créé par un autre compte : pastille 6 -> 7 en moins de 5 s, liste et ordre inchangés, « La liste a changé. » + « Actualiser la liste » ; après clic, la nouvelle carte est en tête. 
- Succès : « Lecture confirmée. » (J'ai lu) disparaît après 9 s (région vide) ; « Réponse enregistrée : vous venez. » idem. Focus après action : sur le bouton de la carte suivante.
- Dernière carte (compte Léa, une seule carte « Je viens ») : phrase « Rien ne vous attend pour le moment. » reçoit le focus (`tabindex=-1`), plus « Voir mes groupes » ; focus jamais sur `<body>`.
- Liens : 5 liens de carte, aucun `null`, `undefined`, `//` ou lien vide.
- Sortie d'erreur : API arrêtée -> « Le service est momentanément indisponible. » (role alert) + « Réessayer » ; relance en API toujours arrêtée : message conservé ; API relancée + « Réessayer » : la liste revient (6 cartes), plus d'alerte.
- Instantané périmé : non reproductible proprement en navigateur ; couvert seulement par le test `isStaleSnapshot` (non rejoué en direct).
- Observation (mineur) : après une action sur une carte, le rechargement du formulaire applique aussi la liste en attente (la carte « imprévue » est insérée en tête au moment de « J'ai lu »). Acceptable (c'est l'utilisateur qui agit), mais la carte tapée disparaît et une autre apparaît en tête dans le même instant.

### (6) Cartes sans troncature et texte agrandi
- 320 px, taille normale : aucun débordement, aucune ellipse ni coupe de texte ; 640 px (zoom 200 % équivalent sur 1280) : aucun débordement, cibles ok.
- **Taille de police html 200 % (simulation, pas de zoom réel du navigateur) : DÉFAUT M1** (voir ci-dessous).

## Défauts restants

### Majeur
M1. Texte agrandi à 200 % : la barre haute déborde. `html{font-size:200%}` à 320 et 375 px : défilement horizontal (largeur 410 px), l'avatar est coupé (rectangle de 334 à 410 px pour un écran de 375), la cloche sort à 320 px ; même chose sur `/groupes` et la page d'un groupe (403 px). Sur la carte, le mot « Événement » est cassé en « Événemen / t ». Hauteur de `/a-faire` pour 8 cartes : 5 421 px. Reproduction : ouvrir `/a-faire` à 375 px, appliquer 200 % à la taille de police de `<html>` (ou réglage de taille de texte du navigateur). Correction : passer la barre en deux rangs (comme à 320 px) selon un seuil en `em`/`rem` et non en px ; `overflow-wrap: anywhere` seulement en dernier recours sur le type de carte (ou `white-space: nowrap` + retour à la ligne de l'icône). Le générateur avait déclaré ce cas « non testé ».

### Mineur
m1. Menus : si Entrée puis Tab/Échap sont envoyés dans le même instant (script, pas un humain), le menu reste ouvert (l'événement `toggle` arrive après) ; avec une pause de 80 à 300 ms, Tab ferme (focus sur l'avatar : 0 menu ouvert) et Échap ferme et rend le focus au résumé. Fiabilité à surveiller, non bloquant.
m2. Écarts de maquette déclarés (bordure brune des cartes, « ! » par carte, « Du nouveau » avec compteur, colonne « Cette semaine » absente, pas de date d'événement) : maintenus, justifiés par le générateur (contraste du miel, R-230), non pénalisés davantage.
m3. Tâches 5 à 8 (raison d'être, proposer un sujet, annonce, inviter) : nombre de clics NON mesuré dans le navigateur (pages inchangées) ; tâches 1 à 3 confirmées (0, 3 jusqu'à la page de vote, 1).
m4. `scripts/ux-seed.mjs` : refuse sans `--confirm-disposable` (« doit être égal au nom de la base… », vérifié sur ma copie). Le refus pour `laccord_dev` n'a pas été exécuté (action refusée par le système de permissions, à juste titre) ; la logique (`checkDisposable`, nom `laccord_copy_*` ou `laccord_ux_*`) a été lue, pas rejouée.
m5. Note de non-régression de procédure : `LACCORD_BUILD_DIR` est une nouvelle variable de test (déclarée par le générateur, lue seulement par `svelte.config.js`). Les tests web n'écrasent plus `web/build` (mon serveur est resté vivant pendant les tests).

## Ce qui est confirmé inchangé ou amélioré
- API : `GET /accueil/a-faire` non modifié dans cette passe ; cohérence pastille/liste revérifiée : 10 comptes (Marie 7 = 7, Paul 6 = 6, Camille 3 = 3, membre en attente 0, sans groupe 0, etc.) ; périmètre inchangé.
- Contrastes : 8 pages (a-faire, groupes, groupe, sujet, vote final, paramètres du groupe, affichage, connexion) x 10 combinaisons (clair, sombre, protanopie, deutéranopie, tritanopie clair/sombre, contraste élevé clair/sombre, auto + `prefers-contrast: more` clair/sombre) = 80 mesures calculées sur les couleurs rendues : 0 échec (seuils 4,5 et 3 pour grand texte).
- Pages anciennes avec le texte de base 17 px / interligne 25,5 px (1,5) et rayons 12 px : connexion, sujet, vote final, groupe, paramètres du groupe chargés sans chevauchement ni débordement à 320 et 375 px (captures consultées : sujet, vote final) ; connexion : bouton à 6 px de rayon (ancien style conservé, page publique).
- Fiabilité : suite API 3 exécutions consécutives = 2 055 / 2 055 / 2 055 verts (le test fragile « 515151 » ne s'est pas reproduit) ; web 407 verts (45 fichiers) ; composants 342 verts (22 fichiers) ; `svelte-check` : 905 fichiers, 0 erreur, 0 avertissement. Baselines (2 026 / 373 / 320) dépassées. Mobile et `ci.sh` complet : non rejoués (mobile non modifié, `git status` propre).

## Non vérifié
Zoom réel du navigateur (seulement fenêtre 640 px et police `html` 200 %), lecteur d'écran réel, tâches 5 à 8, instantané périmé en direct, `scripts/ci.sh`, `flutter test` (non rejoué cette itération).

## Actions pour l'itération suivante
1. Corriger M1 (barre haute et libellé de type de carte à 200 % de texte).
2. Consigner dans `architecture.md` §6 le plafond de hauteur par carte (1 700 px jusqu'à 6 cartes, environ 190 px par carte au-delà).
3. Rendre la fermeture des menus indépendante de la cadence des touches (fermer sur `focusout` sans attendre `toggle`).

## Hygiène
Processus arrêtés par PID (miens : web 3250, API 3251 ; serveurs 3200/3201/3205 non touchés) ; copie `laccord_copy_ev2` et base de test `laccord_ev2_test` supprimées (vérifié : aucune base `%ev2%` restante) ; `laccord_dev` non modifiée ; `api/.env` non lu ; aucune requête de production ; utilisateurs `@example.test`, `MAIL_DRIVER=console`. Une tentative de lancer `ux-seed` avec `--confirm-disposable laccord_dev` a été refusée par le système de permissions et abandonnée.
