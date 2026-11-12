# Generator State — Tranche 20 (fusion des tranches 20 et 21 du plan UX : sujet à onglets, boîte d'ajout, vote final allégé et secret, relecture, points d'accord, onglet Tâches)

**Boucle ALLÉGÉE** : aucun changement dans `api/` (routes, services, dépôts, schéma, migrations, variables d'environnement), `mobile/` intact, `openapi.json` identique. Un evaluator plus une revue d'accessibilité suffisent.

## Passe de corrections consolidée (après évaluation 75/100 et revue d'accessibilité)

Zéro changement dans `api/`, `mobile/`, `openapi/`. Copie jetable `laccord_copy_s20f`, API 3320, web 3321 (`vite dev`), seulement mes PID ; copie supprimée à la fin.

**Corrigé**
- **B1** (500 du vote final sans JavaScript) : `setHeaders` était appelé dans le `load` ET dans les actions. `Cache-Control: private, no-store` + `Vary: Cookie` est désormais posé UNE fois, par le hook `handle` (`web/src/lib/server/noStorePaths.ts`), sur la page, son `__data.json` et les réponses d'action. Test d'intégration `web/tests/integration/vote-final-html.integration.test.ts` : vrai serveur SvelteKit (Vite) devant une fausse API, POST de formulaire HTML (lecture de l'attribut `action` du formulaire rendu) : vote valide, aucun choix (400 + « Choisissez Pour, Contre ou Abstention. »), `x-sveltekit-action`, `__data.json`, masquage valide et sans motif ; ni valeur ni marque dans l'adresse, les en-têtes ni la page. Vérifié que 3 de ces 4 tests ÉCHOUENT sans le correctif (500). Test statique : aucun `+page.server.ts` n'appelle `setHeaders` à la fois dans `load` et dans une action. Chrome réel sans JavaScript (compte Paul) : aucun choix -> alerte, vote valide -> « Votre vote est enregistré », adresse `…/vote-final?/voter` sans valeur, aucune page 500.
- **B2** (focus sur `<body>`) : approbation -> message `role="status"` « Le compte rendu est approuvé et publié. Le vote final est ouvert. » focalisé ; clôture du débat -> redirection vers `/compte-rendu?publie=cloture`, message « Le débat est clos. Relisez le compte rendu avant sa publication. » focalisé APRÈS la navigation (`focusNoticeAfterNavigation`). Chrome réel : `activeElement` = `#cr-notice` (DIV role=status) dans les deux cas.
- **Plafonds** (tous mesurés, voir tableau) : compte rendu replié (résultats établis en un bloc `<details>`, un « Signaler » par section sur la ligne du titre, « En bref » retiré, décompte sans zéro, pluriels « raison(s) » accordés, titre « À soumettre au vote ») ; points d'accord : chip « En cours » masquée (texte pour lecteur d'écran) et compte condensé ; Résumé : ligne « Vote d'intérêt : 0 Oui… » omise sans votant, « Valider un point » replié. Jeu `ux-seed.mjs --lilas` : groupe « Hameau des Lilas » (limite de 10 demandes de code par heure et par connexion : second passage, API relancée pendant l'attente du 429) avec 2 sujets à 8 et 6 raisons et 7 et 4 points d'accord. Les points d'accord exigent 5 « D'accord » par camp : ils sont dans un groupe à part (Montclair garde ses effectifs).
- **Français** : « jusqu'au 16 novembre à … » (`deadlinePhrase().upTo`), test sur le texte exact (unitaire et composant) + balayage des contractions « à le / de le / à les / de les » dans les textes des pages du sujet.
- **Modérateur et tâches** : l'API et le spec (E-3) l'autorisent ; l'interface est alignée (Ajouter et formulaire de tâche pour responsable accepté, administrateur et modérateur ; « Désigner un responsable » reste réservé à l'administrateur). Le test `allowedKinds` qui figeait « modérateur : aucune tâche » a été corrigé (c'était l'ancien comportement).
- **Accessibilité** : G1 (erreur et succès du masquage dans la branche « résultat révélé », champ relié par `aria-describedby`, `aria-invalid` seulement si le champ est fautif) ; G2 (panneau de signalement ouvert après erreur, plus d'`aria-invalid` sur le select, `focusFirstError` ne revendique le focus que s'il a eu lieu) ; M1 (`data-sveltekit-keepfocus` sur les onglets, `<title>` = « Onglet · Sujet · Laccord » ; Chrome : le focus reste sur le lien d'onglet) ; M2 (D'accord, avis, vote d'intérêt : message annoncé sans focus ; SvelteKit remettait le focus sur `<body>` après l'action, donc `guard.wrap(..., { keepFocus: true })` le rend au bouton ; Chrome : `activeElement` = le bouton) ; M3 (`role="group"` nommé par le titre) ; M4 (retour à la liste : focus sur le titre de la boîte) ; M5 (noms accessibles qui commencent par le texte visible : « D'accord 24, avec : … », « Tout voir et répondre, raisons pour », « Masquer ce commentaire, numéro 1 du camp Pour », onglets « Débat 9 contributions », lien des points d'accord sans `aria-label`) ; M6 (= B2) ; M7 (champ de tâche relié à son message) ; mineurs : h1 sous 22 rem = 1,125 rem (le titre passe sous la rangée retour / menu pour ne couper aucun mot), avertissement de clôture 0,875 rem, h3 Pour / Contre (+ « raisons » masqué), `role="radiogroup"` retiré, barres lues une fois, `role="status"` retiré des raisons masquées. Thème sombre x palettes de daltonisme : `themeContrast.test.ts` couvre les 3 combinaisons (pour / contre 9,99 et 8,92 sur fond et carte, 7,34 et 6,55 ; pour contre contre 1,36 ; blanc sur action 6,01 à 7,31, sur nouveauté 5,47 à 10,36) : aucun défaut, rien à corriger.

**Écarts assumés, non faits**
- Garde de saisie sur Échap dans la boîte : non faite (le fond respecte déjà `touched` ; Échap ferme comme toute boîte).
- Résumé : les boutons « Valider » des points d'accord ne sont plus tous visibles : une entrée repliée « Valider un point » les contient (ligne par ligne, nom complet). Sans cela l'administrateur à 3 points mesure 16 actions pour un plafond de 14. Fonction conservée (aussi sur la page des points d'accord et `?/validerPointAccord`). Écart au spec B-8 (« ligne par ligne » visible), à confirmer par le propriétaire.
- `aria-invalid` du choix du vote final : retiré (ni le rôle de groupe du fieldset ni celui de bouton radio ne le prennent en charge, `svelte-check` avertit) ; l'alerte décrit le groupe (`aria-describedby`) et le focus va sur le premier choix.
- Le masquage d'un commentaire n'a pas pu être rejoué dans Chrome : le jeu n'a aucun camp de 5 votants au moins (commentaires masqués sous ce seuil, R-83). Couvert par le test d'intégration (HTML) et les tests de composants.
- Tâches 2, 4, 5, 11 : interactions non recomptées dans cette passe (aucun changement de leur parcours).

**Non vérifié** : lecteur d'écran réel ; erreur de signalement d'une raison en Chrome réel (composant et logique seulement) ; contrastes de non-texte hors tests statiques.

### Mesures de la passe (375 px ; administrateur Camille ; script `.devdata/s20f/mes.sh` = la commande de la section « Mesures » avec les ports 3320 / 3321 et le journal de l'API)

| Écran | Mots UI / totaux | Actions | Hauteur | Plafond | Verdict |
|---|---|---|---|---|---|
| Compte rendu, pire cas (6 raisons, 4 points d'accord) | 51 / 126 | 17 | 1327 | 60 / 140 / 18 / 1500 | tenu |
| Compte rendu, jeu de base (2 raisons) | 48 / 80 | 13 | 1060 | idem | tenu (était 79 / 189 / 17 / 2179) |
| Points d'accord, 4 autres points | 28 / 52 | 9 | 800 | 30 / 70 / 10 / 900 | tenu (était 55 / 84 / 9 / 944) |
| Résumé avec 3 points d'accord (7 existants) | 40 / 75 | 14 | 1006 | 45 / 90 / 14 / 1200 | tenu (était 54 / 97 / 16 / 1250) |
| Débat (5 pour / 4 contre) | 52 / 117 | 20 | 1571 | 60 / 130 / 20 / 1700 | tenu |
| Vote final avant clôture | 36 / 44 | 7 | 889 | 45 / 80 / 10 / 900 | tenu |
| Questions / Problèmes / Choix | 34 / 27 / 28 ; 53 / 41 / 39 | 14 / 13 / 13 | 832 / 800 / 800 | 45 / 90 / 14 / 1200 | tenus |
| Vue d'un camp | 41 / 91 | 14 | 1277 | 50 / 120 / 15 / 1700 | tenu |
| Vote clos, Tâches, réalisation, boîte, formulaires, clôture, page de raison, pages de statut | inchangés | | 800 à 904 | plafonds précédents | tenus |

Mesures complètes : 31 routes de sujet x 375 et 1280 px (compte Camille) : 0 cible < 44 px, 0 défilement horizontal, un seul `h1`, barre + fil 57 px.

## Livré

- **Page du sujet** (`/sujets/[sujetId]`) : en-tête (retour 44 px nommé « Retour au projet … », `h1`, menu ⋯ « Clore le débat » pour l'administrateur au statut Débat), ligne d'étape + frise décorative + « ? », bloc d'action unique par étape, onglets Résumé / Débat / Questions / Problèmes / Choix / Tâches par liens `?onglet=` (liste blanche côté serveur, `?voir=pour|contre` et `#argument-<id>` conservés), balance Pour / Contre (3 raisons par camp, un seul contrôle « D'accord N »), listes de 5 lignes, onglet Tâches, Résumé (description « Lire la suite », 3 points d'accord, confidentialité en « Plus d'options · Mode : … »).
- **Boîte « Que voulez-vous ajouter ? »** (`ContribDialog`, `ContribForm`, `ContribList`, sur `Dialog`) et page de repli `/sujets/[id]/ajouter` (+ réponse JSON sur la même adresse) : raison pour / contre, question, problème, choix (3 champs visibles, options 3 et 4 repliées), tâche et responsable (P2, actions de `/realisation`). Logique de création partagée dans `web/src/lib/server/sujetContrib.ts` (actions historiques `?/raisonPour`… toujours appelables).
- **Page de raison** `/sujets/[id]/raisons/[argumentId]` (répondre, signaler, modifier, préciser, retirer ; mêmes actions que le sujet) ; **confirmation** `/sujets/[id]/cloturer-debat` (texte d'action grave conservé, ancienne action `?/clotureDebat` appelable).
- **Vote final** allégé : retour, petit titre, `h1` = titre du sujet, puce « Vote secret », échéance seulement si connue, « ? », résumé du débat replié, trois grands choix (64 px, aucun présélectionné au premier vote, choix actuel présélectionné ensuite), commentaire replié, un bouton, erreur « Choisissez Pour, Contre ou Abstention. », message de succès sans la valeur, accord « Personne n'a encore voté / 1 personne a voté / N personnes ont voté », résultat clos (verdict, barres avec nombre et %, blocs repliés, « Masquer le commentaire N du camp X » distincts).
- **Relecture** (`compte-rendu`) : « Approuver le compte rendu » en action principale, note repliée, « Retirer » / « Signaler » aux noms distincts (`<details>`, plus aucun état JavaScript seul), sections vides omises. **Points d'accord** : cure. **Réalisation** : cure (formulaires repliés, aucune phrase d'interdiction), liens de retour de `realisation/[tacheId]` vers l'onglet Tâches.
- **Outils** : `scripts/ux-seed.mjs` (débat riche 5 pour / 4 contre dont une anonyme, 2 réponses, 2 questions, problème, choix ; vote final avec 4 votes ; relecture ; clos au vote avec 5 votants et commentaires ; validé avec responsable proposé et 2 tâches ; réalisation ; terminé ; refusé au vote ; sortie : seulement le nombre de votes créés) ; `scripts/ux-mesure.mjs` compte maintenant les noms accessibles dupliqués (`noms dupliqués :`).

## Vérifications demandées par le spec

- **(a)** `gan-harness/slice-20-captures/routes-web-avant|apres.txt`, `routes-api-avant|apres.txt`. Ajouts web : `ajouter` (page, serveur, JSON), `raisons/[argumentId]`, `cloturer-debat`. API : identique (aucun diff dans `api/` ni `openapi/`).
- **(b)** Droits actuels conservés : valider / refuser = administrateur ou modérateur ; ouvrir débat / vote d'intérêt, clore le débat, confidentialité = administrateur ; valider un point d'accord = administrateur ou modérateur ; créer une tâche = responsable accepté ou administrateur (pas le modérateur, comme la page actuelle) ; désigner = administrateur. Correspondance des 24 formulaires : avis, vote d'intérêt, validate, refuse, openDebat, openVoteInteret, changerAnonymatSujet, validerPointAccord, clotureDebat -> bloc d'action, Résumé ou menu ⋯ ; raisonPour / Contre, poserQuestion, signalerProbleme, poserChoix -> boîte et `/ajouter` ; reagir -> balance ; repondre, signaler, modifier, préciser, retirer -> page de raison (et toujours appelables sur le sujet) ; repondreResponsable ajouté au sujet. Test `slice20Sujet.test.ts` vérifie que chaque action existe.
- **(c)** La frise existante (`projectSections.ts`) compte **6** étapes (pas 5) : sa correspondance fait foi, donc « Étape 3 sur 6 ». Dates de fin présentes : intérêt, débat, relecture, vote final ; écrites seulement si connues.
- **(d)** Constaté par requêtes réelles : balance, questions, problèmes, choix, points d'accord répondent 200 à **tous** les statuts -> onglet Débat en lecture seule aux étapes suivantes (H11 vrai) ; Questions / Problèmes / Choix seulement au statut Débat.
- **(e)** Création : raison renvoie l'argument complet (`id`), question et problème un DTO (`id`), choix `{choix, options}`. Longueurs : raison 200 (compteur « n / 200 » affiché), question 300, problème 200, choix 200, option 100.
- **(f)** « Publier sans mon nom » : mode effectif Mixte seulement, inchangé ; en mode Anonyme une phrase.
- **(g)** Liens entrants : notifications `/sujets/<id>#argument-<id>` (script client : sans cible, ouvre la page de la raison) ; vote final `/sujets/<id>/vote-final` ; `todo.ts` : VOTE_FINAL -> `/vote-final` (Voter + choix + Voter = 3), VOTE_INTERET -> `/sujets/<id>` (Oui / Non visibles : 2), RESPONSABLE -> `/realisation` (inchangé).
- **(h)** Ni « Quelqu'un a déjà dit… », ni « Règles du débat », ni pièces jointes n'existent : non créés (H3).
- **(i)** `VoteFinalResults` : aucun votant, aucun horodatage par personne. Le web minimise le `load` (`voteFinalView.ts`), `ownVote` seulement avant clôture et pour soi, identifiants de commentaires pour l'administrateur seul. Aucun `console.*` n'écrit un corps de formulaire.
- **(j)** 403 constatés (requêtes réelles, base jetable) : hors groupe, en attente et suspendue -> 403 sur lecture et toutes les actions ; membre actif -> 403 sur valider et clore ; 409 hors statut (`NOT_IN_DEBAT`) ; projet clos -> 403 `PROJECT_CLOSED`.
- **(k)** Seul le sujet utilisait `?voir=` ; `?onglet=`, `?type=`, `?tout=` sans collision.

## Hypothèses H1 à H17

Confirmées sauf : **H1** frise à 6 étapes (existante) ; **H6** confirmée (avis au-dessus des onglets) ; **H9** confirmée (résumé replié partout) ; **H14** modifiée : la page va sur l'onglet qui **montre** la contribution (une question publiée depuis Débat ouvre Questions), message `role=status` focalisé après la navigation, mise en évidence seulement si la raison fait partie des 3 affichées ; H16 hors périmètre (jeton d'invitation dans le journal d'accès de l'API, toujours ouvert).

## Mesures (copie jetable `laccord_copy_s20`, API 3300, web 3301 en `vite dev`)

Commande exacte (depuis la racine, `MSYS_NO_PATHCONV=1` sous Git Bash) :
`node scripts/ux-mesure.mjs --web http://localhost:3301 --api http://localhost:3300 --api-log <api.log> --as camille.roux@example.test --sessions <sessions.json> --routes "<routes>" --widths 375,1280` (mêmes options avec `--as paul.martin@example.test` pour un membre, `--fontsize 150|200 --widths 320|375`, et `--click "a[data-contrib]" --click-text Ajouter --scope "dialog[open]" --trap 12 --esc` pour la boîte).

| Écran (375 px, administrateur) | Mots UI / totaux | Actions | Hauteur | Cibles < 44 | Plafond | Verdict |
|---|---|---|---|---|---|---|
| Débat (5 pour / 4 contre, avis non donné) | 52 / 117 | 20 | 1567 px (1071 à 1280 px) | 0 | 60 / 130 / 20 / 1700 | tenu (membre : 52 / 115 / 19 / 1541) |
| Résumé | 41 / 64 | 12 | 806 | 0 | 45 / 90 / 14 / 1200 | tenu |
| Questions / Problèmes / Choix | 34 / 27 / 28 mots UI ; 53 / 41 / 39 | 14 / 13 / 13 | 828 / 800 / 800 | 0 | 45 / 90 / 14 / 1200 | tenu |
| Vue complète d'un camp (6 raisons) | 41 / 91 | 14 | 1277 | 0 | 50 / 120 / 15 / 1700 | tenu |
| Autres étapes (validation… terminé) | 14 à 36 / 24 à 51 | 4 à 10 | 800 à 901 | 0 | 45 / 90 / 14 / 1200 | tenu |
| Onglet Tâches | 36 / 51 | 10 | 885 | 0 | 45 / 90 / 14 / 1200 | tenu |
| Vote final avant clôture | 36 / 44 | 7 | 889 | 0 | 45 / 80 / 10 / 900 | tenu |
| Vote final clos | 41 / 49 | 4 | 800 | 0 | 50 / 100 / 12 / 1300 | tenu |
| Compte rendu (relecture, jeu : 2 raisons) | **79 / 189** | 17 | **2179** | 0 | 60 / 140 / 18 / 1500 | **DÉPASSÉ** (mots et hauteur) |
| Points d'accord (jeu : 0 autre point) | 17 / 17 | 1 | 800 | 0 | 30 / 70 / 10 / 900 | tenu, non mesuré avec 4 points |
| Réalisation (repli) | 37 / 48 | 6 | 904 | 0 | 60 / 120 / 16 / 1300 | tenu |
| Boîte « Que voulez-vous ajouter ? » | 15 / 15 | 6 | – | 0 | 25 / 30 / 8 | tenu |
| Formulaire raison / choix (page) | 22 / 22 ; 19 / 19 | 7 ; 8 | < 1100 | 0 | 40 / 60 / 10 / 850 | tenu |
| Confirmation « Clore le débat » | 36 / 36 | 3 | 800 | 0 | 40 / – / 6 / 700 | tenu |

Écart honnête : le compte rendu dépasse le plafond car ses lignes sont générées par l'API (comptées comme interface) ; la cure a supprimé les sections vides et les phrases d'aide, pas le contenu généré. Pas de ligne 1280 px différente de 375 px sauf la hauteur (aucun défilement horizontal, 0 cible < 44 px, un seul `h1` partout). 150 % (375 px) : aucun mot coupé, aucun défilement horizontal ; 200 % (320 px) : aucun mot coupé après correction des titres (`PageHead` à 1 rem sous 22 rem, bloc d'action serré) sur les 16 routes de sujet et 9 pages mesurées.

## Chrome réel (profil temporaire, vrais clics et touches)

Boîte : 24 appuis Tab / Maj+Tab, 0 sortie, à 375 et 1280 px ; Échap ferme et rend le focus au déclencheur. Ajouter -> type -> Publier avec **triple clic réel : 1 seule raison créée** (comptée via l'API) ; succès : adresse `?onglet=debat&publie=pour&nouvelle=…`, boîte fermée, focus sur le message « Votre raison est publiée. ». Depuis l'onglet Questions : formulaire direct (« Une question »), envoi vide -> alerte, focus sur le champ, 1 seul `aria-invalid`, même erreur répétée -> focus revenu ; question créée ; focus sur le message. Vote final : choix actuel présélectionné, triple clic sur « Modifier mon vote » (participants inchangés à 4), adresse sans valeur, message focalisé sans la valeur, texte « Votre vote actuel » absent ; `Cache-Control: private, no-store` sur la page et sur son `__data.json` ; la marque `MARQUE-SECRET-xyz` et les valeurs ne figurent dans aucun journal (API, web).

## Tests ajoutés (aucun supprimé ni affaibli)

Web : `sujetTabs.test.ts` (15), `slice20Vote.test.ts` (5), `slice20Sujet.test.ts` (14) ; composants : `slice20.test.ts` (9 : boîte, triple envoi, boîte occupée, réponse tardive, erreur et focus, succès après navigation, onglets, noms distincts) ; `voteFinalForm.test.ts` adapté à la lecture minimisée. **Mutations** (toutes détectées, puis annulées) : (a) garde de double soumission retirée -> 5 tests échouent ; (b) `ownVote` ajouté à la lecture close -> 1 échec ; (c) liste blanche d'`onglet` retirée -> 1 échec ; (d) droit « tâche » ouvert à tous -> 1 échec.

## Limites et non vérifié

- Aucun lecteur d'écran réel ; 150 % / 200 % simulés par `html{font-size}` ; contrastes : aucun jeton ajouté (jetons existants, non recalculés sur les quatre palettes) ; thème sombre et palette non recapturés.
- Pas de maquette comparée cadre à cadre (captures dans le dossier temporaire de la session, non commitées).
- Questions / Problèmes / Choix : pas de compteur de réponses (l'API n'en renvoie pas ; seul « N personnes intéressées » pour les questions). Options 3 et 4 du choix : `<details>` sans ajout dynamique. Tâche et responsable : en cas d'erreur sans JavaScript, l'erreur s'affiche sur `/realisation`. « Répondre » / « Signaler » en boîte non faits (page de raison seulement). Vue complète d'un camp : page recentrée sans bloc d'action ni onglets. Point d'accord « Valider » du Résumé : `?/validerPointAccord` sur le sujet. Compte rendu : plafond dépassé (voir ci-dessus). Pastille d'échéance de la maquette 1280 px (colonne d'avis) non reprise (H6).
- `DiscoveryTip` n'est plus utilisé sur ces pages ; non supprimé (autres pages).

## Plan de déploiement

Aucune migration, aucune route d'API, aucune variable d'environnement : déployer le web seul (`scripts/deploy.sh`). Anciens liens (`/sujets/<id>`, `?voir=`, `#argument-…`, `/vote-final`) continuent de fonctionner. Mobile non affecté.

## Environnement de test

Mes serveurs : API 3300 et web 3301 sur la copie jetable `laccord_copy_s20` (`MAIL_DRIVER=console`), arrêtés et copie supprimée à la fin. PostgreSQL de dev (port 5433) était arrêté à la reprise : relancé avec la commande du README (`pg_ctl … start`), laissé en marche.

## Résultat de `scripts/ci.sh`

Voir la section ajoutée à la fin de la tâche.

### Résultat de `scripts/ci.sh` (2026-11-09)

`bash scripts/ci.sh` **sort en échec à la 4e étape (tests API) pour une raison qui n'est pas de cette tranche** : API **2062 / 2063**, le seul échec est `prismaSessions.integration.test.ts` « la grace demarre au DEPLOIEMENT… » : `LEGACY_COOKIE_GRACE_END = 2026-11-15` (`api/src/domain/sessionService.ts`) est une date fixe, et le test place « dans la grâce » l'instant début + 6 jours, qui atteint 15 novembre dès le 9 novembre (le test passait le 8). Corriger demande de toucher `api/` (interdit ici, boucle complète) : à traiter par une tranche API (test indépendant de la date, ou fin de grâce repoussée). Les étapes suivantes de `ci.sh`, lancées à la main avec les mêmes commandes : `openapi.json` identique à `openapi:print` ; web **538** (baseline 504) ; composants **443** (baseline 434) ; `svelte-check` 0 erreur 0 avertissement ; `vite build` OK ; rejeu des migrations OK ; audit : 5 alertes high/critical, 0 non consignée (api et web) ; `flutter analyze` : « No issues found » ; `flutter test` **1514** (baseline 1514). `api/` et `mobile/` : aucun diff.

### Résultat de `scripts/ci.sh` après la passe de corrections

`bash scripts/ci.sh` sort **0** (« CI complete OK ») : API **2063** (le test dépendant de la date a été corrigé par 848e519), web **557** (baseline 538), composants **464** (443), mobile **1514**, `svelte-check` 0 erreur 0 avertissement, `flutter analyze` sans problème, `openapi.json` identique, `vite build`, rejeu des migrations, audit. Aucun diff dans `api/`, `mobile/`, `openapi/`.
Mesures de la fin de passe : 31 routes de sujet à 200 % sur 320 px, à 150 % sur 375 px (administrateur) et à 375 / 1280 px (membre Paul, 62 lignes) : 0 mot coupé, 0 défilement horizontal, 0 cible < 44 px, un seul `h1`. Mutations rejouées après la passe : (a) garde de double soumission retirée -> 1 échec ; (b) `ownVote`/`...results` dans la lecture avant clôture -> 2 échecs ; (c) et (d) : code et tests inchangés, non rejoués dans cette passe. Copie `laccord_copy_s20f` supprimée, serveurs 3320 / 3321 arrêtés par PID.
