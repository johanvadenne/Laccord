# Plan de tranches de la refonte UX (tranches 18 à 26)

Rédigé le 2026-11-04, après validation par l'utilisateur de `architecture.md`, `design-system.md`, `maquettes/` (6 pages), `maquettes-mobile.md`, `audit.md`, `inventaire.md`. Ce document ne contient **aucune décision produit nouvelle** : les dix questions ouvertes (section 7 d'`architecture.md`) prennent leurs valeurs par défaut, rappelées ci-dessous. Ce qui n'est pas tranché est listé en section 6, avec une valeur par défaut prudente.

## 1. Décisions validées (rappel)

| Question | Décision |
|---|---|
| Q1 Accueil | « À faire maintenant » (route `/a-faire`), la liste des groupes reste sur `/groupes` |
| Q2 Ton | Vouvoiement |
| Q3 Barre mobile | 4 onglets : À faire, Groupes, Alertes, Plus ; « Ajouter » est un bouton, pas un onglet |
| Q4 Sujet | 5 onglets : Résumé, Débat, Questions, Problèmes, Choix (bande défilante sur mobile) ; plus « Tâches » à l'étape Réalisation (Q10) |
| Q5 Groupe | 4 onglets : Projets, Annonces, Agenda (événements et sondages en bascule), Membres |
| Q6 Mobile | En deux temps : (1) suivre, voter, débattre, ajouter ; (2) animer |
| Q7 Vote final | Toujours par la page de vote (3 interactions depuis l'accueil) |
| Q8 Police | Police système, aucun téléchargement |
| Q9 Nom | « Laccord » conservé |
| Q10 Réalisation | Onglet « Tâches » dans le sujet ; la route `/sujets/[id]/realisation` reste le repli |

## 2. Ce que le code existant permet (vérifié dans `api/src`, `web/src`, `mobile/lib`)

1. **Liste transversale « À faire maintenant » : l'API existante ne suffit pas, un endpoint additif suffit, sans migration.**
   - `GET /accueil` (`api/src/routes/home.ts`, `homeService.getHome` -> `computeHome`) ne renvoie par groupe que des **compteurs** (`actionsAttendues`, `nouveautes`, `indicateur`) et **une seule** ligne d'information (`ligneInfo`, l'action la plus urgente). Il n'y a donc pas la liste détaillée.
   - `GET /projets/{id}/actions` (`getProjectActions`) donne la liste détaillée mais **par projet**, et seulement pour trois types (VOTE_FINAL, VOTE_INTERET, RESPONSABLE). L'agréger côté client coûterait un appel par projet (N+1) : refusé.
   - Mais `homeLifecycle.deriveActions` calcule déjà, pour toute l'application, **toutes** les actions attendues de la personne (VOTE_FINAL, VOTE_INTERET, RESPONSABLE, ADHESION, ANNONCE_LECTURE, EVENEMENT_REPONSE, EVENEMENT_VALIDATION, SONDAGE_REPONSE) avec `groupId`, `projectId`, `sujetId` / `announcementId` / `eventId` / `pollId`, `title`, `deadline`, tri par urgence (`compareActionsByUrgency`) et libellé (`describeAction`), à partir de `homeRepo.loadHomeFacts`. Le nouvel endpoint **réutilise ces fonctions** : même source que la pastille du nombre d'actions, donc impossible que la pastille et la liste se contredisent.
   - Seul manque : le **nom du projet** (contexte « Fête du village 2027 · Amis de Montclair »). Lecture supplémentaire (requête de lecture seule sur les identifiants de projet de la liste), aucune colonne ni table nouvelle.
   - Conclusion : **tranche 18 = un endpoint `GET /accueil/a-faire` additif, sans migration**, OpenAPI régénéré, tests de contrat mobile inchangés (aucun chemin existant modifié).
2. **Aucun autre changement d'API n'est prévu pour le web** (tranches 19 à 23) : les formulaires de création (annonce, événement, sondage, projet, groupe, sujet), les réponses, les rôles, l'invitation existent. À vérifier au début de chaque tranche (liste de vérifications dans chaque spec), pas supposé.
3. **Mobile** : `HomeController` agrège déjà `GET /accueil`. L'écran « À faire » consommera `GET /accueil/a-faire` (tranche 24, aucune nouvelle API). La création d'annonce, d'événement, de sondage, de groupe, l'invitation, les demandes d'adhésion, la prise de tâche existent côté API (utilisées par le web) : à confirmer en tranche 26 ; si un contrat manque, il est additif.
4. **Redirections et routes** : `/` redirige vers `/groupes`, et la connexion, `bienvenue`, `compte-en-suppression`, `postAuthRedirect` y renvoient aussi. Ces cibles passent à `/a-faire` en tranche 18 (les tests de redirection suivent). **Aucune route n'est supprimée dans tout le plan** : les routes fusionnées ou devenues feuilles restent comme repli sans JavaScript, ou redirigent (303) vers l'onglet équivalent en conservant les paramètres utiles.
5. **Fragilités à connaître** : `web/src/routes/sujets/[sujetId]/+page.svelte` (974 lignes, 19 sections, 24 formulaires) est le plus gros morceau ; les formulaires de contribution n'existent aujourd'hui qu'**intégrés à cette page** (pas de route propre) : leur passage en feuille exige des routes de repli **nouvelles** (additives). `tests/themeContrast.test.ts` et `contrastTokens.test.ts` suivront les nouveaux jetons.

## 3. Découpage retenu

Une tranche = 3 à 6 heures de génération, `scripts/ci.sh` vert, déployable seule (l'ancien et le nouveau coexistent sans lien cassé), baselines jamais en baisse. L'ordre respecte les dépendances : les jetons et composants d'abord, la navigation ensuite, les pages dans l'ordre de la fréquence d'usage (tâches 1 à 8), l'administration en dernier, le mobile après le web (il réutilise le vocabulaire, les libellés et l'endpoint `a-faire`).

| N° | Titre | Dépend de | API | Mobile | Poids |
|---|---|---|---|---|---|
| **18** | Socle web : jetons, composants de base, coquille de navigation, accueil « À faire maintenant » | - | **Oui, additive : `GET /accueil/a-faire`, sans migration** | non | gros |
| 19 | Groupe, projet, boîte « Ajouter » (groupe, projet, sujet), invitation, membres et demandes | 18 | Non (à vérifier) | non | gros |
| 20 | Sujet à onglets, action principale par étape, menu ⋯, ajout de contributions en boîte | 18, 19 (boîte de dialogue) | Non (à vérifier) | non | très gros |
| 21 | Vote final, relecture, points d'accord, pages de détail (question, problème, choix), réalisation et tâches | 20 | Non | non | moyen |
| 22 | Annonces, agenda (événements et sondages), création en boîte, fiches allégées | 19 | Non (à vérifier) | non | gros |
| 23 | Administration et restes : paramètres du groupe, modération, rôles, mon compte, connexion, accès extérieur, aide ; bilan global du barème | 18 à 22 | Non | non | gros |
| 24 | Mobile, temps 1 (a) : socle, barre à 4 onglets, À faire, Groupes, Alertes, Plus, page du groupe à onglets | 18 (endpoint), 19 à 23 pour le vocabulaire | Non (consomme `a-faire`) | **Oui** | gros |
| 25 | Mobile, temps 1 (b) : sujet à onglets, `ComposerScreen`, vote final allégé, cure de texte des écrans de débat | 24 | Non | **Oui** | gros |
| 26 | Mobile, temps 2 : animer (créer un groupe, inviter, demandes, annonce, événement, sondage courts, « Je peux aider », modération courte, aide) | 25 | À vérifier, additive si besoin | **Oui** | gros |

Pourquoi trois tranches mobiles plutôt que deux : le lot « débattre » (`SujetScreen`, 1 047 mots) est à lui seul « gros » (`maquettes-mobile.md` section 7) et n'est pas compatible avec le socle dans 3 à 6 heures. Les « deux temps » décidés par l'utilisateur sont respectés : temps 1 = tranches 24 et 25, temps 2 = tranche 26.

### Tranche 18 - Socle web et accueil « À faire »

- **Statut (2026-11-05)** : réalisée par le générateur, en attente d'évaluation (voir `gan-harness/generator-state.md`). Baselines à la fin : API 2055, web 404, composants 341, mobile 1514.

- **Périmètre** : (a) jetons de `design-system.md` dans `web/src/app.css` (couleurs, `--color-ok-ink`, `--color-pour`, `--color-contre`, `--color-sunken`, rayons, ombres, échelle typographique, largeur de lecture) avec les valeurs sombres et les cinq palettes, tests de contraste mis à jour ; (b) composants de base réutilisables : Onglets (`role="tablist"`), Carte, Carte « À faire », bouton d'aide « ? » (déplie, `aria-expanded`), État vide chaleureux, Puce d'état, Message d'état ; (c) coquille de navigation : barre haute (logo, **À faire** avec pastille, **Mes groupes** en menu, **Ajouter**, cloche, avatar avec menu Mon compte / Aide / Se déconnecter), colonne de gauche des groupes à partir de 1024 px, pied de page d'une ligne, fil d'Ariane réduit à une ligne de 2 éléments au plus ; tout fonctionne **sans JavaScript** (menus en `<details>`) ; (d) accueil `/a-faire` et endpoint additif `GET /accueil/a-faire` ; `/`, la connexion et `postAuthRedirect` renvoient vers `/a-faire` ; (e) la page `/groupes` garde sa route et son contenu (liste complète, épingler, monter, descendre) avec la nouvelle mise en forme ; (f) outils de mesure réutilisables par toutes les tranches suivantes (`scripts/ux-mesure.mjs`, `scripts/ux-seed.mjs`).
- **« Ajouter » en tranche 18** : menu `<details>` à deux entrées, « Un groupe » (route `/groupes/nouveau`) et « Rejoindre un groupe » (`/rejoindre`). Les entrées contextuelles (sujet, projet, annonce...) et la boîte de dialogue arrivent avec les pages concernées (tranches 19 à 22).
- **Tâches clés concernées** : 1, 2 (premier tiers), 3, 4 (premier tiers). Les tâches 5 à 8 ne changent pas encore ; la grille vérifie qu'elles ne régressent pas.
- **Détail** : `gan-harness/spec.md` (tranche 18).

### Tranche 19 - Groupe, projet, boîte « Ajouter », invitation, membres

- **Statut (2026-11-05)** : réalisée par le générateur, en attente d'évaluation (voir `gan-harness/generator-state.md`). API : une seule route ajoutée, `GET /groups/{groupId}/invitations` (lecture, administrateur actif, sans migration). Baselines à la fin : voir `generator-state.md` (API, web, composants, mobile inchangé).

- **Périmètre** : page du groupe (onglets Projets, Annonces, Agenda, Membres ; carte « À faire ici » de 3 éléments au plus ; en-tête avec rôle en un mot, bouton Inviter, menu ⋯ Plus) ; les onglets Annonces et Agenda **affichent d'abord un lien vers les pages existantes** (leur contenu devient onglet en tranche 22) ; page du projet allégée (action principale, sujets groupés par état, annonces/événements/sondages « du projet » en un seul lien) ; **composant boîte de dialogue / feuille** (focus piégé, Échap, retour du focus, repli par route) ; boîte « Ajouter » avec Groupe, Projet, Sujet ; invitation en boîte (lien actif + Copier, repli `/groupes/[id]/inviter`) ; onglet Membres avec bandeau des demandes (Accepter / Refuser, repli `/groupes/[id]/membres`) ; « Projets clos » en filtre ; formulaire de projet et de sujet à un champ obligatoire.
- **Tâches** : 6 (proposer un sujet : 3), 8 (inviter : 3), 9 (créer un groupe : 3).
- **API** : aucune attendue. Point à vérifier (`architecture.md` §8.3) : afficher le lien d'invitation actif plutôt que « Générer un nouveau lien » ; si cela exige un changement de comportement, **ne pas le faire** sans l'accord de l'utilisateur (garder « Générer » en action explicite, afficher le lien actif quand il existe).

### Tranche 20 - Sujet à onglets (fusionnée avec la tranche 21)

- **Statut (2026-11-09)** : tranches 20 et 21 **réalisées ensemble** par le générateur (web uniquement : aucun changement dans api/, aucune migration, mobile intact), en attente de l’évaluateur et de la revue d’accessibilité (boucle allégée). Livré : sujet à onglets, bloc d’action unique, boîte « Que voulez-vous ajouter ? », pages de repli /ajouter, /raisons/[argumentId], /cloturer-debat, vote final allégé et secret, relecture, points d’accord, onglet Tâches, cure de /realisation. Baselines de fin et écarts : voir generator-state.md. Les tranches 22 à 26 ne changent pas de contenu ni de numéro.

- **Périmètre** : refonte de `/sujets/[sujetId]` : en-tête, ligne d'étape (« Étape 3 sur 5 · Débat · encore 5 jours »), **une seule action principale** par étape (tableau §3.2 d'`architecture.md`), onglets Résumé / Débat / Questions / Problèmes / Choix (+ Tâches à l'étape Réalisation), menu ⋯ (suivre, historique, signaler ; prolonger, clore le débat, étape suivante, fusionner), suppression de l'encart de découverte permanent, boîte « Ajouter » de contributions (raison pour / contre, question, problème, choix) avec présélection du type dans l'onglet, suggestion « quelqu'un a déjà dit... » conservée, mode anonyme conservé. **Routes de repli nouvelles et additives** pour les contributions sans JavaScript.
- **Tâches** : 4 (avis : 2), 5 (raison d'être : 4).
- **Risque** : le plus élevé du plan (24 formulaires et 19 sections à redistribuer). Si le temps manque, sacrifier dans l'ordre : l'onglet Tâches (reste sur la page `realisation`), le menu ⋯ (les actions d'administration restent dans une section repliée), jamais l'accès à une fonction existante.

### Tranche 21 - Vote final, relecture, détails du débat (réalisée avec la tranche 20)

- **Statut** : fusionnée dans la tranche 20 (voir ci-dessus). Hors périmètre resté tel quel : cure de questions/[id], problemes/[id], choix/[id] et realisation/[tacheId] (seul leur lien de retour change).

- **Périmètre** : `/vote-final` (ligne d'état + « Vote secret », choix en trois boutons larges, commentaire replié, un seul bouton ; correction de l'accord « 1 personne a voté »), `/compte-rendu`, `/points-accord` (aussi en tête de l'onglet Débat), pages `questions/[id]`, `problemes/[id]`, `choix/[id]`, `realisation` et `realisation/[tacheId]` (cure de texte, un « ? », actions principales), onglet Tâches complet (Je peux aider).
- **Tâches** : 2 (vote : plafonds de la page de vote), 11 (suivre une décision en réalisation).

### Tranche 22 - Annonces, agenda, sondages

- **Périmètre** : onglets Annonces (En cours / Archives / Retirées en filtre) et Agenda (liste par mois, bascule Événements / Sondages, calendrier en second) dans le groupe ; boîtes « Ajouter > Annonce / Événement / Sondage » (titre + texte ou date + lieu ou question + 2 réponses, « Plus d'options » avec valeurs par défaut écrites) avec repli sur les routes `nouvelle` / `nouveau` existantes ; fiches d'annonce, d'événement et de sondage allégées (réponse en un bouton à trois choix, gestion dans ⋯) ; `modifier`, `partage`, `invites` conservées avec cure de texte.
- **Tâches** : 3 (événement : 1 depuis l'accueil, 2 depuis l'agenda), 7 (annonce : 3), 10 (événement ou sondage : 3).

### Tranche 23 - Administration, compte, restes et bilan

- **Périmètre** : paramètres du groupe en 4 sections repliables (Notifications, Règles, Noms et anonymat, Zone sensible) avec un bouton Enregistrer par section ; modération en 3 onglets (Signalements, Sanctions, Journal) ; fiche membre et rôles, transfert et quitter (texte des confirmations graves **conservé**) ; mon compte avec page d'index à 8 lignes, sous-pages cure de texte, aide « ? » ; connexion, bienvenue, rejoindre ; accès extérieur (`/i`, `/p`, `/ne-plus-ecrire`, téléchargement) cure de texte ; pages d'erreur ; **bilan global** : part d'aide permanente sur l'ensemble des pages web < 12 %, 95 % des libellés à 4 mots ou moins, comparaison avec `audit.md`, suppression du code et des styles devenus inutiles.
- **Tâches** : 12 (administrer).

### Tranche 24 - Mobile, socle et « suivre »

- **Périmètre** : thème Flutter aux jetons ; composants (carte, « ? », état vide, onglets, feuille) ; `StatefulShellRoute.indexedStack` avec la barre à 4 onglets ; `TodoScreen` (consomme `GET /accueil/a-faire`), `GroupsScreen` allégé, Alertes, `MoreScreen` (Mon compte, Aide, À propos, Rejoindre, Se déconnecter ; « À faire sur le site » pour le délégué) ; `GroupScreen` à 4 onglets ; bouton Ajouter (sujet, projet, groupe pour l'instant : le formulaire de groupe est en tranche 26).
- **Point à trancher** : l'ouverture du navigateur pour « À faire sur le site » demande l'adresse du site côté mobile et une dépendance (`url_launcher`). Voir section 6.

### Tranche 25 - Mobile, « débattre »

- **Périmètre** : `SujetScreen` à onglets (défilants), un bloc d'action unique, menu ⋯, `ComposerScreen` (fusion de `ChoixFormScreen`, `QuestionFormScreen`, `ProblemeFormScreen`, `ArgumentFormScreen`, **routes conservées** et redirigées), `VoteFinalScreen` allégé, écrans de détail avec cure de texte (barème de 4 mots, un « ? »).

### Tranche 26 - Mobile, « animer »

- **Périmètre** : création de groupe, invitation par la feuille de partage du système, demandes d'adhésion, création courte d'annonce, d'événement et de sondage (options avancées : « Autres réglages sur le site »), « Je peux aider » (tâches), traitement court d'un signalement (masquer, ignorer), Aide courte.

## 4. Règles communes à toutes les tranches

1. **Gabarit** : chaque tranche reçoit un `gan-harness/spec.md` et un `gan-harness/eval-rubric.md` de même structure que la tranche 17 (100 points, seuil 85, sections bloquantes), archivés dans `gan-harness/slice-NN-*/` à la fin. Le générateur remplit `generator-state.md`.
2. **Plafonds** : ceux d'`architecture.md` §6, **mesurés** sur l'application réelle (script `scripts/ux-mesure.mjs`, créé en tranche 18, définitions identiques à l'audit) ; une page n'est « faite » que lorsqu'elle est sous ses plafonds. Le tableau des plafonds par écran est celui de §6 ; les pages non maquettées (projet, paramètres du groupe) ont les plafonds de ce tableau.
3. **Accessibilité inchangée** : contrastes 4,5:1 et 3:1 (calculés), cibles 44 px (web) / 48 dp (mobile), clavier, 200 %, un `h1`, aucun débordement à 375 px, repli sans JavaScript.
4. **Non-régression** : aucune route supprimée (liste de référence prise au début de chaque tranche et comparée à la fin), baselines API / web / composants / mobile jamais en baisse (au début du plan : **API 2026, web 373, composants 320, mobile 1514**, à relever à la fin de chaque tranche), `ci.sh` vert, migrations additives (le plan n'en prévoit aucune).
5. **Texte** : vouvoiement, barème de `architecture.md` §4 (libellé 4 mots, titre 8, un seul texte d'aide visible de 15 mots, aide longue derrière « ? » de 40 mots, erreur 20 mots), texte masqué 20 mots au plus. Les pages de confirmation d'une action grave gardent leur texte. Les textes des scripts (`sujetLabels.ts`, `roles.ts`, `events.ts`...) suivent le même barème.
6. **Comparaison visuelle** : capture de la page réelle à 375 px et 1280 px (Chrome sans interface) comparée à la maquette correspondante ; les écarts sont listés, justifiés ou corrigés.
7. **Tests** : tout libellé ou jeton modifié met à jour les tests qui le vérifient ; aucun test supprimé pour passer.
8. **Interdits d'environnement** (reproduits dans chaque grille) : bases jetables via `scripts/copy-dev-db.mjs`, jamais `laccord_dev`, jamais `api/.env`, jamais `taskkill`, aucune requête vers la production, aucun envoi d'e-mail réel, ports 3201 / 3200 ou autres libres, Chrome sans interface avec profil temporaire propre.
9. **Déploiement** : chaque tranche est déployable avec `scripts/deploy.sh` ; le déploiement lui-même relève de l'utilisateur (le générateur et l'évaluateur n'y touchent pas).

## 5. Chemin critique et sacrifices possibles

Ordre minimal pour que l'utilisateur sente la différence : 18 (accueil + navigation), 20 (sujet), 21 (vote), puis 19, 22, 23. Si le calendrier presse, **l'ordre 18, 19, 20, 21 est recommandé** (il couvre les tâches 1 à 6, 8 et 9 ; il reste 7 et 10 en 22). Les tranches 24 à 26 peuvent commencer après la 21 sans attendre la 23 (le vocabulaire est stable), mais l'API doit rester gelée pendant ce temps.

## 6. Points à trancher (valeur par défaut prudente, rien d'inventé)

| Point | Valeur par défaut retenue | Où |
|---|---|---|
| Colonne « Cette semaine » (prochains rendez-vous) de la maquette large de l'accueil : absente d'`architecture.md` | **Non implémentée** en 18 (aucune donnée correspondante dans l'API) ; écart déclaré dans la comparaison visuelle | 18 |
| Section « Du nouveau » de l'accueil | Repliée par défaut, alimentée par les compteurs `nouveautes` déjà fournis par `GET /accueil` (un lien par groupe), pas par un nouveau flux | 18 |
| Actions d'administration dans la liste « À faire » (demandes d'adhésion, événements à valider) | **Incluses** (elles sont comptées dans la pastille actuelle ; liste et pastille doivent concorder) | 18 |
| Réponse à un événement depuis la carte (« Je viens ») : l'action existante peut exiger plus (places, accompagnants, inscription fermée) | Si l'action exige autre chose que le simple choix, la carte porte un lien « Répondre » vers la fiche à la place du bouton (jamais de réponse à moitié valide) | 18 |
| Boîte de dialogue (focus piégé) | Créée en tranche 19 ; en 18, « Ajouter » est un menu `<details>` | 18, 19 |
| Lien d'invitation affiché dès l'ouverture | Afficher le lien **actif** s'il existe ; ne jamais en créer un sans action explicite (décision de sécurité, `architecture.md` §8.3) | 19 |
| Mobile : adresse du site pour « À faire sur le site » et dépendance `url_launcher` | À décider avant la tranche 24 ; défaut : texte sans lien (« à faire sur le site ») si l'adresse n'est pas déjà configurée dans l'application, jamais de lien factice | 24 |
| Atkinson Hyperlegible | Non (police système, Q8) | - |
| Tutoiement par groupe | Non (vouvoiement partout, Q2) | - |
| Suppression d'anciens styles / composants devenus inutiles | Seulement en tranche 23, après vérification qu'aucune page ne les utilise | 23 |

## Statut tranche 22 (fusion 22+23) : PARTIELLE
Onglets Annonces et Agenda reels et reliquat G-1 livres ; boites de creation, parametres, moderation, compte, acces exterieur et bilan-web.md restent a faire (voir gan-harness/generator-state.md).
