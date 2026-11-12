# Évaluation 2 — Tranche 20 fusionnée, après la passe de corrections (HEAD 0baa06d)

## Mode d'évaluation atteint : `playwright`-équivalent
Vrai Chrome sans interface (classe `Browser` de `scripts/ux-mesure.mjs`, vraies souris et vraies touches par CDP), requêtes HTTP réelles (soumissions de formulaire HTML sans JavaScript, 9 comptes), lecture des journaux de MES serveurs. Le MCP Playwright n'a pas été utilisé.
Environnement : copie jetable `laccord_copy_s20g` (migrations rejouées, `ux-seed.mjs --confirm-disposable`, puis `--lilas`), API 3330 (PID 31912 pour la dernière instance ; l'API a dû être relancée 4 fois pour la limite de 10 demandes de code par heure, mémoire du processus) et web 3331 (`vite dev`, PID 23872), arrêtés par PID. Copie supprimée par `copy-dev-db.mjs drop` (la commande n'a pas échoué ; je n'ai pas pu relister `pg_database`, voir « non vérifié »). `api/.env` jamais lu ni affiché par moi, `laccord_dev` non modifié, aucune requête vers la production, code du dépôt non modifié. Les suites de tests du dépôt ouvrent leurs propres ports éphémères (port 0) : c'est le comportement du dépôt, pas un serveur que j'ai lancé.
Une commande de nettoyage groupée (arrêt par port + liste des bases) a été refusée par le classificateur de permissions : je ne l'ai pas contournée, j'ai arrêté mes deux PID connus et lancé le script de suppression de la copie séparément.

## Score : 86 / 100 (seuil 85) — Verdict : PASS, avec réserves (liste plus bas)

| Section | Points | R1 (75) | R2 |
|---|---|---|---|
| 1. Parcours fonctionnel | 30 | 22 | 28 |
| 2. Plafonds mesurables et parcours | 20 | 13 | 17 |
| 3. Accessibilité | 20 | 15 | 15 |
| 4. Design, ton, maquettes | 10 | 8 | 9 |
| 5. Secret du vote, permissions, API | 10 | 10 | 10 |
| 6. Technique, non-régression | 10 | 7 | 7 |
| **Total** | 100 | 75 | **86** |

Défauts BLOQUANTS au sens des critères d'arrêt : **aucun** (B1 et B2 sont corrigés, vérifiés par moi). Deux défauts majeurs restent (test d'intégration instable une fois sur deux ; mots coupés / doublons de noms sur 3 pages de détail de sujet non touchées par la tranche) et deux cases de la grille ne peuvent pas être cochées en toute rigueur (contrastes hors texte, écart B-8 à confirmer). Le score passe le seuil de peu : la marge vient du travail réellement vérifié, pas de la confiance dans le compte rendu du générateur.

## Ce qui est corrigé, vérifié par moi

**B1 — vote final sans JavaScript : corrigé.** Vraies soumissions HTML (`accept: text/html`, `application/x-www-form-urlencoded`, même origine) sur `/sujets/<id>/vote-final?/voter` :
- vote valide (hugo, premier vote, CONTRE + commentaire marqué) : 200, « Votre vote est enregistré. Vous pouvez le modifier jusqu'au 16 novembre à 11 h 46. » ; participants 4 → 5 ; même POST rejoué : 200, participants restent 5 (un seul vote par personne). Modification (paul) : participants inchangés, `ownVote` change seulement pour lui ;
- aucun choix : 400, « Choisissez Pour, Contre ou Abstention. » ; valeur invalide `PEUTETRE` : 400, même message ; retour `x-sveltekit-action` : 200 avec le message d'erreur ;
- Chrome réel avec `Emulation.setScriptExecutionDisabled` (paul) : clic réel sur « Contre » puis sur le bouton : page « Votre vote est enregistré. », adresse `…/vote-final?/voter` (aucune valeur), choix coché CONTRE, aucune page 500 ;
- suspendue, en attente, hors groupe : 404 neutre ; 
- `?/masquerCommentaire` : un camp de 5 votants a été construit dans la copie (5 votes POUR avec commentaires marqués, échéance avancée par `dev-expire-vote-final.mjs`). Sans motif : 400 « Indiquez le motif du masquage. » (aussi avec « espaces » seuls) ; valide : 200 « Le commentaire est masqué. », commentaires affichés 5 → 4 ; rejeu : 409 sans 500 ; membre et modérateur : 403 ; identifiant inconnu ou malformé : 404 « Vote introuvable. » ; retour JSON `x-sveltekit-action` : 200. Jamais 500.

**En-têtes.** `Cache-Control: private, no-store` + `Vary: Cookie` posés par le hook `handle` (`noStorePaths.ts`) sur : la page, son `__data.json`, la page d'un vote clos, la page d'un vote clos `__data.json`, la page de `?x=1`, et toutes les réponses d'action (200, 400, 403, 404, 409 constatés), y compris pour les comptes refusés et la redirection anonyme. Non posé (constaté) sur `/sujets/<id>`, `/compte-rendu`, `/realisation`, `/groupes/<id>`, `/a-faire`, `/vote-finalx`. L'expression régulière `^/sujets/[^/]+/vote-final(/__data.json)?/?$` ne couvre que cette route ; je n'ai trouvé aucune autre route web du vote secret qui l'oublie (le vote d'intérêt n'est pas secret). Le `__data.json` du sujet porte `private, no-store` par défaut de SvelteKit, sans `Vary`.

**Secret du vote : aucun défaut.** Marques `MARQUE-G-HUGO-k9x` (CONTRE), `MARQUE-G-PAUL-k9x` (ABSTENTION), puis `COMMENTAIRE-CAMP-<nom>-zz1` (5 POUR). Pour 5 comptes (camille, marie, nadia, paul, hugo) et 5 pages chacun (vote final, son `__data.json`, sujet, `__data.json` du sujet, compte rendu) : la marque d'un autre n'apparaît nulle part ; seul le compte lui-même voit son choix coché. Journaux : API (`api.log`, ~4 000 lignes) 0 occurrence des marques, aucun `POUR/CONTRE/ABSTENTION` relié à un identifiant (les lignes d'accès n'écrivent que méthode, chemin, statut, durée) ; web 0 occurrence. Réponses d'action : aucun `Location`, aucun `Set-Cookie`, aucune valeur dans l'adresse. Les identifiants de commentaires (`voteId`) ne sont dans le HTML que pour l'administrateur (paul : absents), ils n'identifient pas de personne. Après clôture : commentaires anonymes mélangés ; aucune liste de votants.

**B2 — focus : corrigé (Chrome réel, 375 px).**
- « Approuver le compte rendu » (clic réel, administrateur) : `document.activeElement` = `DIV#cr-notice[role=status]` « Le compte rendu est approuvé et publié. Le vote final est ouvert. ».
- Clôture du débat (page `/cloturer-debat`, clic réel) : arrivée sur `/compte-rendu?publie=cloture`, `activeElement` = `DIV#cr-notice[role=status]` « Le débat est clos. Relisez le compte rendu avant sa publication. ».
- Avis Contre puis Pour : le focus reste sur le bouton cliqué, message « Votre avis est enregistré. » ; D'accord : reste sur « D'accord 2 », message « Votre réaction est enregistrée. » ; vote d'intérêt Oui : reste sur « Oui », « Votre réponse est enregistrée. » ; changement d'onglet (Questions, Choix) : le focus reste sur le lien d'onglet, titre de page « Questions · Installer des bancs… · Laccord », adresse `?onglet=questions`.
- Boîte « Ajouter » : focus sur le `h2` à l'ouverture ; raison vide : alerte « Il manque votre raison. Écrivez une phrase. », focus sur le champ, 1 `aria-invalid` ; triple clic réel sur « Publier » : 1 seule raison créée (5 → 6 par l'API), boîte fermée, focus sur `#sujet-notice[role=status]`. Piège de focus mesuré (`--trap 14`, 28 appuis réels) : 0 sortie à 375, 320 et 1280 px, sur « Ajouter » depuis Débat et depuis Questions ; Échap ferme et rend le focus au déclencheur. (Un premier essai à froid sur le serveur de dev venait d'une page non hydratée : faux positif de l'outil, rejoué correctement.)

**Français.** « jusqu'au 16 novembre à 11 h 46 » constaté dans le message de succès. Balayage du texte rendu des 39 routes × 2 comptes : aucun « à le / de le / à les / de les », aucun « raison(s) / point(s) / participant(s) », aucun « Bravo ». Seul reste « Responsable(s) » sur la page `realisation/<tâche>` (page non touchée par la tranche).

**Modérateur et tâches : aligné sur le spec E-3.** Hugo promu MODERATEUR par l'API : « Ajouter » dans l'onglet Tâches, formulaire « Une tâche » sur `/realisation`, `POST …/realisation?/creerTache` : 200 et tâche visible dans l'onglet ; « Désigner un responsable » absent pour lui (réservé à l'administrateur) ; membre : 403 « Seul un responsable du sujet, un administrateur ou un modérateur peut créer une tâche. ».

**Droits par requêtes réelles (administrateur camille, modérateur hugo, membres paul / marie / nadia, suspendue sophie, en attente jean, non-membre olivier).** HTML : « Clore le débat » (lien `cloturer-debat`) seulement pour l'administrateur ; « Approuver », « Retirer », « Ajouter une note » seulement pour l'administrateur ; « Valider un point » et « Valider le point d'accord » pour l'administrateur et le modérateur (vérifié en promouvant hugo dans le second groupe) ; `Ajouter` (`data-contrib`) absent pour le membre sur l'onglet Tâches ; suspendue, en attente, non-membre : 404 neutre sur le sujet du groupe où ils n'ont pas accès. Actions directes refusées (403/409, sans effet) : valider, refuser, ouvrir le débat / le vote d'intérêt, clore le débat (membre et modérateur), changer la confidentialité (membre : 403 ; administrateur : 409 hors statut), valider un point d'accord (membre), retirer ou modifier la raison d'un tiers, approuver (membre : 403), masquer (membre, modérateur : 403).

**Fonctions conservées, sans JavaScript (POST HTML, aucun 500).** `raisonPour`, `raisonContre`, `poserQuestion`, `signalerProbleme`, `poserChoix` (ancienne adresse et `/ajouter?/…` : 303 vers le bon onglet avec `publie` et `nouvelle`, 400 « Il manque votre question. » pour un champ vide, 400 pour un choix à une option), `modifierArgument` (409 raison verrouillée par des réactions : règle métier), `preciserArgument`, `retirerArgument` (auteur 200, tiers 403), `reagir`, `repondreArgument` (vide 400), `signalerArgument` (sans motif 400), `avis` (invalide 400), `voteInteret`, `validate` / `refuse` / `openDebat` / `openVoteInteret` / `changerAnonymatSujet` / `validerPointAccord` / `clotureDebat` (403 ou 409 hors droit ou statut), `creerTache`, `ajouterNote` (vide 400, valide 200 « La note est ajoutée. »), `retirerLigne` (membre 403, administrateur 200), `approuver` (membre 403, administrateur 200, rejeu 409). Sur chaque page de repli (`ajouter`, `cloturer-debat`, `points-accord`, `compte-rendu`, `vote-final`, `realisation`) le formulaire est un vrai `<form method="post">` avec son action.

## Plafonds mesurés par moi (`scripts/ux-mesure.mjs`, Chrome, 375 px, administrateur Camille ; commande du générateur rejouée)

| Écran | Mes mesures (mots UI / totaux / actions / hauteur) | Plafond | Générateur | Écart |
|---|---|---|---|---|
| Compte rendu, pire cas (6 raisons, 4 points d'accord) | 51 / 126 / 17 / 1327 | 60 / 140 / 18 / 1500 | 51 / 126 / 17 / 1327 | 0 % |
| Compte rendu, jeu de base (2 raisons) | 48 / 80 / 13 / 1060 | idem | 48 / 80 / 13 / 1060 | 0 % |
| Points d'accord, 4 points | 28 / 52 / 9 / 800 | 30 / 70 / 10 / 900 | 28 / 52 / 9 / 800 | 0 % |
| Résumé avec 3 points d'accord | 40 / 75 / 14 / 1006 | 45 / 90 / 14 / 1200 | 40 / 75 / 14 / 1006 | 0 % |
| Débat | 52 / 117 / 20 / 1567 | 60 / 130 / 20 / 1700 | 52 / 117 / 20 / 1571 | < 1 % |
| Questions / Problèmes / Choix | 34 / 53 / 14 ; 27 / 41 / 13 ; 28 / 39 / 13 (828 / 800 / 800 px) | 45 / 90 / 14 / 1200 | identiques | 0 |
| Vue d'un camp | 41 / 91 / 14 / 1277 | 50 / 120 / 15 / 1700 | idem | 0 |
| Vote avant clôture (5 votants) | 36 / 44 / 7 / 889 | 45 / 80 / 10 / 900 | idem | 0 |
| Vote clos | 41 / 49 / 4 / 800 | 50 / 100 / 12 / 1300 | idem | 0 |
| Tâches | 36 / 51 / 10 / 885 | 45 / 90 / 14 / 1200 | idem | 0 |
| Réalisation (repli) | 37 / 48 / 6 / 904 | 60 / 120 / 16 / 1300 | idem | 0 |
| Autres étapes (relecture, vote d'intérêt, proposé, validé, réalisation, terminé, refusé, débat 2) | 14 à 42 / 24 à 66 / 4 à 16 / 800 à 1040 | 45 / 90 / 14 / 1200 | — | — |
| Boîte « Ajouter » / formulaires / clôture | 15 / 15 / 6 ; 15–19 / 15–19 / 6–8 ; 36 / 36 / 3 | 25 / 30 / 8 ; 40 / 60 / 10 ; 40 / – / 6 | idem | 0 |

**Aucun plafond dépassé, aucune sous-déclaration** (les chiffres du générateur sont reproduits à ± 4 px). Le dépassement du compte rendu (79 / 189 / 17 / 2179 en R1) est ramené à 48–51 mots UI et 1060–1327 px. Barre + en-tête 57 px, 0 cible < 44 px, 0 défilement horizontal, un seul `h1` sur les 54 lignes administrateur, les 78 lignes membre (paul) et à 320 / 360 px. Membre (paul) : Débat 52 / 115 / 19 / 1541, vote 36 / 44 / 7 / 889.
Réserve de méthode (inchangée) : la mesure compte « mots UI » avec `data-ugc`; le compte rendu pire cas a 75 mots de membres, tous marqués.

**Écart B-8 (« Valider un point » replié) — jugement.** Sur le Résumé, un administrateur ou modérateur doit maintenant ouvrir « Valider un point » (1 interaction) puis cliquer le « Valider » de la ligne voulue (2 interactions) ; avant : 1. La fonction n'est pas perdue : la page « Autres points d'accord » (bouton « Valider » visible sur chaque ligne, noms distincts) est à 2 interactions depuis le Résumé (« Voir tous », « Valider ») et l'action `?/validerPointAccord` reste appelable. Sans ce repli le Résumé à 3 points dépassait son plafond d'actions (16 pour 14). Je juge l'écart acceptable (action rare, +1 interaction, repli natif `<details>` sans JavaScript), mais il contredit la lettre du spec B-8 (« ligne par ligne » visible) : le propriétaire doit le confirmer. Une pénalité de 1 point en section 2.

## Défauts restants

### Majeurs

**M1. Test d'intégration instable : échec environ une fois sur deux en suite complète, indépendant de mon serveur.**
Preuve : `npx vitest run` (web, suite complète, 557 tests) : 4 échecs sur 8 exécutions complètes observées, avec 2 à 4 tests en échec (`vote-final-html.integration.test.ts` : 4 tests ; ou `connexion-code.integration.test.ts` : 2 tests), les autres vertes (557 / 557). Après avoir arrêté mon serveur de dev : 2 échecs sur 3. En lançant seulement `tests/integration` : 3 échecs sur 6 en parallèle, **0 échec sur 5 avec `--no-file-parallelism`**. Chaque échec est un HTTP 500 dont la trace est `ENOENT: no such file or directory, stat '…/web/.svelte-kit/types/src/routes/proxy+layout.server.ts'`.
Cause : les deux fichiers d'intégration démarrent chacun un `createServer` Vite avec le plugin SvelteKit sur la MÊME racine `web/`, dans des workers parallèles ; chaque démarrage exécute `svelte-kit sync` qui supprime et régénère `web/.svelte-kit/types`. L'un lit un fichier de types pendant que l'autre le recrée. Le `cacheDir` temporaire ajouté par la passe (`vote-final-html`) règle un autre conflit (cache d'optimisation de dépendances) mais pas celui de `.svelte-kit`, et `connexion-code` garde le `cacheDir` par défaut. Ni les ports (port 0, aléatoires) ni mon serveur de dev ne sont en cause.
Conséquence : `scripts/ci.sh` est vert environ une fois sur deux ; le « vert » du générateur est un tirage. Correctif : sérialiser ces deux fichiers (`poolOptions`/`sequence`/projet vitest dédié avec `fileParallelism: false`, ou `describe.sequential` dans un seul fichier), ou lancer `svelte-kit sync` une fois en `globalSetup` et démarrer Vite sans resynchroniser.

**M2. Trois pages de détail de sujet (hors cure, non touchées par la tranche) échouent aux critères d'accessibilité à 200 %.** Mesuré avec `ux-mesure.mjs --fontsize 200 --widths 320` (Camille) sur `/sujets/<id>/choix/<choix>`, `/questions/<id>`, `/problemes/<id>`, `/realisation/<tâche>` :
- `choix/<id>` : **mots coupés** « Inconvénients », « inconvénient », « Châtaignier » ; `realisation/<tâche>` : « Responsable(s) » coupé ;
- `choix/<id>` : deux noms accessibles dupliqués (« Ajouter cet avantage » ×2, « Ajouter cet inconvénient » ×2), aussi à 100 % (375 et 1280 px, membre) ;
- cibles < 44 px : liens de membre « Paul Martin(ouvrir la fiche) » 137×41 et « Marie Durand… » 165×41 à 200 %, et 29×24 / 83×24 pour `MemberLink` à 100 % (liens en ligne : exemptés par la règle 2.5.8, mais l'outil les compte).
Ces pages sont explicitement hors périmètre dans le spec (« cure de choix/[id], questions/[id], problemes/[id], realisation/[tacheId] hors périmètre »), elles n'ont pas régressé (seul un lien de retour a changé), et la grille ne les « mesure » pas : je ne les classe donc pas bloquantes. Mais la consigne de cette évaluation exige « aucun mot coupé sur toutes les routes de sujet » : ce n'est pas vrai pour 2 des 31 routes. Correctif : `overflow-wrap: break-word` sur les titres d'avantage / inconvénient et la ligne « Responsable(s) », nommer les boutons « Ajouter » par option (« Ajouter cet avantage à l'option 2 »).

### Mineurs
1. **Bouton « D'accord » à bascule qui ne bascule pas.** `aria-pressed="true"` sur « D'accord 2 » ; un second clic ne le relâche pas (l'API ne retire pas la réaction, l'action renvoie la même valeur), aucun message nouveau n'est annoncé (le texte « Votre réaction est enregistrée. » est identique). Comportement hérité de l'ancienne page, mais le motif `aria-pressed` promet une bascule. Soit retirer `aria-pressed` et écrire « D'accord (vous avez réagi) », soit désactiver le bouton pressé.
2. **`?publie=cloture` reste dans l'adresse** après la clôture du débat : un rechargement ou un lien copié rejoue le message « Le débat est clos. Relisez… » et refocalise. Idem `?publie=…&nouvelle=…` pour les contributions (déclaré). Nettoyer l'adresse avec `replaceState` après le focus.
3. **Après un vote HTML sans JavaScript, l'adresse reste `…/vote-final?/voter`** (aucune valeur dedans, secret intact) : un rafraîchissement redemande le renvoi du formulaire. Comportement standard de SvelteKit sans JavaScript ; un 303 vers la page serait plus propre mais perdrait le message.
4. L'en-tête « Commentaires (5) » reste à 5 après le masquage d'un commentaire (4 visibles) : compteur de l'API (commentaires reçus), à documenter ou à recompter.
5. Le texte « Vous » avec un bouton « D'accord 1 » actif sur sa propre raison (l'API accepte la réaction de l'auteur ?) : à vérifier côté métier.
6. Cartes et boutons « D'accord » : 4 `Retirer` identiques en vue sur le compte rendu (noms accessibles distincts, vérifiés par le script : 0 doublon).

### Non constatés mais à noter
- Le second jeu (`--lilas`) exige de relancer l'API pendant l'attente du 429 : documenté par le générateur, mais fragile (mon premier essai a échoué).

## Comparaison avec la première évaluation (75 → 86)
| R1 | Statut R2 |
|---|---|
| B1 vote final sans JS = 500 | **Corrigé** (hook unique, POST HTML valide / sans choix / masquage, Chrome sans script) |
| B2 focus sur `<body>` (approbation, clôture) | **Corrigé** (activeElement = `#cr-notice[role=status]` dans les deux cas) |
| M1 plafonds compte rendu / points d'accord / Résumé | **Corrigés et mesurés** (voir tableau ; 0 % d'écart avec le générateur) |
| M2 « jusqu'à le » | **Corrigé** + balayage des contractions |
| M3 modérateur sans tâche | **Corrigé** (UI et API alignées, 403 pour le membre) |
| M4 interactions des tâches non recomptées | **Non rejoué** (voir non vérifié) |
| Mineur 1 « raison(s) / point(s) » | **Corrigé** |
| Revue d'accessibilité M1 à M7 (onglets, D'accord, noms, groupes) | Vérifiés en Chrome : focus conservé sur les onglets, D'accord, avis, vote d'intérêt ; h1 1,125 rem à 320 px (4 routes mesurées) ; 0 mot coupé sur les 27 routes du périmètre à 200 % / 320 px et 150 % / 375 px ; 0 doublon de nom sur ces routes |
| Nouveau | Test d'intégration instable (M1), pages hors périmètre (M2) |

## Régressions introduites par la passe de corrections (recherche active)
Aucune fonctionnelle trouvée : pas de focus piégé (28 appuis, 0 sortie), pas de bouton à bascule cassé (le premier clic marche ; voir mineur 1 pour le second), titres : `h1` ≥ 1,125 rem sous 22 rem, sous la rangée retour / menu, aucun mot coupé ; `keepFocus` sur D'accord/avis ne vole pas le focus d'une boîte ; l'approbation et la clôture focalisent leur message. Le test d'intégration instable est une régression de la passe (fichier ajouté par la passe : `vote-final-html.integration.test.ts`, qui double le risque de course avec `connexion-code`).

## Suites (HEAD 0baa06d, mon exécution)
API **2063 / 2063** (173 fichiers, 42 s) ; web **557** (58 fichiers) mais voir M1 : verte 4 fois sur 8 ; composants **464 / 464** (27 fichiers) ; `svelte-check` 980 fichiers, **0 erreur 0 avertissement**. Aucun test supprimé ni affaibli n'a été cherché dans le diff de la passe (le `git diff --stat` montre 5 fichiers de test modifiés, 3 ajoutés, 1 836 lignes ajoutées sur 34 fichiers).

## Ce qui n'a pas pu être vérifié
- Aucun lecteur d'écran réel ; arbre d'accessibilité non inspecté par snapshot (attributs HTML et `activeElement` seulement).
- Interactions des tâches 2, 4, 5, 11 et du vote d'intérêt (« 3 / 2 / 4 / 3 / 2 ») : non recomptées dans Chrome. Pour la tâche 2, plus aucun compte du jeu n'avait un vote final ouvert non voté à ce moment (tous avaient voté dans mes tests secrets) ; je m'en remets à `todo.ts` (inchangé par la passe).
- Contrastes hors texte (bordures, focus, icônes) et palettes de daltonisme : non recalculés par moi ; je me suis appuyé sur `themeContrast.test.ts` (vert) ; seuls le thème sombre (3 pages à 375 px, capturées, lisibles) et le clair ont été vus. La case « contrastes » de la section 3 n'est donc pas cochée en toute rigueur.
- Mutations (a) à (d) de la grille : non rejouées dans cette passe.
- `scripts/ci.sh` complet, `flutter test` / `flutter analyze`, `vite build`, audit de dépendances, rejeu `replay-migrations.mjs` : non rejoués (mobile sans diff ; `git diff 848e519..HEAD -- api mobile openapi` vide).
- Page de raison « 3 réponses » (plafond 40 / 100 / 14 / 1000) : mesurée à 21–24 mots UI sur 2 raisons, pas avec 3 réponses.
- Suppression de la base jetable : la commande de suppression a réussi sans erreur, mais je n'ai pas pu relister `pg_database` (mon script d'inspection a été bloqué par le contrôle de permissions, non contourné).
- Premier journal du serveur web : écrasé quand j'ai relancé le web (grep fait avant : 0 occurrence). Le second journal et le journal de l'API (conservé en entier) : 0 occurrence des marques.
- Tâches (formulaires « Une tâche » / « Un responsable » en boîte) : seule l'action serveur a été exercée (HTTP), pas la boîte dans Chrome.
- Non rejoués dans Chrome : sauvegarde de saisie du fond à la fermeture de la boîte, réponse tardive, débat clos pendant la saisie (tests de composants du générateur, 464 verts).

## Suggestions pour l'itération suivante
1. Sérialiser les deux tests d'intégration (ou synchroniser SvelteKit une fois en `globalSetup`) et rejouer la suite complète 10 fois.
2. Corriger les 3 pages de détail (mots coupés à 200 %, boutons « Ajouter cet avantage » dupliqués) ou les inscrire dans une tranche de cure.
3. Trancher « D'accord » à bascule (retirer `aria-pressed` ou permettre de retirer la réaction).
4. Confirmer par écrit avec le propriétaire l'écart B-8 (« Valider un point » replié).
5. Recompter les interactions des tâches 2, 4, 5 et 11 dans Chrome et le consigner dans `generator-state.md`.

## Résumé
Score 86 / 100, seuil 85 : PASS avec réserves. B1 (500 sans JavaScript) et B2 (focus sur `<body>`) sont réellement corrigés ; le secret du vote, les droits, les plafonds (aucun dépassement, aucune sous-déclaration), le français et le droit du modérateur sont vérifiés par mes propres requêtes et mesures. Reste un test d'intégration qui échoue environ une fois sur deux (course sur `.svelte-kit/types` entre deux serveurs Vite lancés en parallèle), trois pages de détail hors périmètre avec mots coupés à 200 % et noms dupliqués, un bouton « D'accord » à bascule qui ne bascule pas, et un écart B-8 à faire confirmer.
