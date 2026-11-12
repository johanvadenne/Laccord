# Architecture d'information proposée (phase 1, à valider avant tout code)

Document de PROPOSITION, rédigé le 2026-11-04 à partir de `audit.md` et `inventaire.md`. Rien n'est décidé : les points qui demandent l'avis de l'utilisateur sont regroupés en section 7. Les maquettes navigables sont dans `maquettes/index.html` ; le détail visuel est dans `design-system.md` ; l'application mobile est décrite dans `maquettes-mobile.md`.

Diagnostic de départ (confirmé par l'audit) : trop de texte descriptif par action (36 % des mots sont de l'aide permanente), tout est empilé sur la même page (sujet : 52 actions visibles, 4 191 px à 375 px), la décision est enfouie (6 interactions pour voter), il n'existe aucune vue transversale « à décider », la navigation n'a pas de domaines, le mobile est incomplet.

Choix de fond, en une phrase : **l'application s'ouvre sur ce qu'on doit faire maintenant, chaque page n'a qu'une action principale, ce qui sert à construire (ajouter) est derrière un bouton « Ajouter », et l'explication est à la demande.**

---

## 1. Tâches clés, classées

Classement par fréquence puis importance, pour le public visé (villages et associations, beaucoup de seniors). « Étapes » = interactions (appuis, clics, validations ; saisies exclues) depuis l'**ouverture de l'application**. Le point de départ du tableau de l'audit (liste « Mes groupes ») est remplacé par l'accueil « À faire », qui est le nouveau point d'entrée.

| Rang | Tâche | Fréquence attendue | Étapes aujourd'hui (web) | Étapes cibles | Page ou écran cible |
|---|---|---|---|---|---|
| 1 | Voir ce qui demande ma décision | À chaque ouverture | 3 clics, 4 pages, pas de vue transversale | **0** (c'est l'accueil) | Accueil « À faire » |
| 2 | Voter à un vote final | Plusieurs fois par mois | 6 interactions, 5 pages | **3** (Voter, choisir, valider), 2 écrans | Accueil, puis Vote final |
| 3 | S'inscrire à un événement | Plusieurs fois par mois | 3 interactions, 3 pages | **1** (bouton « Je viens » dans la carte de l'accueil) | Accueil (carte), Fiche événement |
| 4 | Donner un avis (Pour / Contre / Sans avis) | Plusieurs fois par mois | 4 interactions | **2** (carte, bouton d'avis) | Accueil, Sujet |
| 5 | Donner une raison d'être, poser une question, signaler un problème | Chaque semaine pour les actifs | 5 à 6 interactions | **4** (sujet, Ajouter, type, Publier) | Sujet, onglet Débat, feuille « Ajouter » |
| 6 | Proposer un sujet | Chaque mois | 4 interactions, 4 pages | **3** (Ajouter, Sujet, Proposer), 1 écran | Bouton « Ajouter » (accueil ou groupe) |
| 7 | Publier une annonce (animateur) | Chaque semaine | 4 interactions, 11 champs | **3** (Ajouter, Annonce, Publier), 3 champs visibles | Bouton « Ajouter » |
| 8 | Inviter des personnes | Au lancement du groupe, puis rare | 4 interactions, impossible sur mobile | **3** (groupe, Inviter, Copier ou Partager), possible sur mobile | En-tête du groupe |
| 9 | Créer un groupe | Une fois | 3 interactions, impossible sur mobile | **3** (Ajouter, Groupe, Créer), possible sur mobile | Bouton « Ajouter » |
| 10 | Créer un événement ou un sondage (animateur) | Chaque semaine | 4 interactions, 13 à 15 champs | **3**, 4 champs visibles | Bouton « Ajouter » |
| 11 | Suivre une décision en réalisation (« Je peux aider ») | Occasionnel | Web seulement | **3**, web et mobile | Sujet, onglet Tâches |
| 12 | Administrer (rôles, modération, règles du groupe) | Rare, réservé | Web seulement | Inchangé (menu « Plus » du groupe) | Groupe, menu « Plus » |

Les tâches 1 à 8 sont les **8 tâches mesurées** de la grille d'évaluation (section 6). Les tâches 9 à 12 sont suivies mais n'entrent pas dans les plafonds de clics.

---

## 2. Plan de navigation proposé

### 2.1 Les quatre niveaux

```
Niveau 0   ACCUEIL « À faire maintenant »        (tous groupes confondus)
             |
Niveau 1   GROUPE   Projets | Annonces | Agenda | Membres        [+ menu « Plus » du groupe]
             |
Niveau 2   PROJET   liste de sujets par état + action principale
             |
Niveau 3   SUJET    en-tête + étape + UNE action principale
                    onglets : Résumé | Débat | Questions | Problèmes | Choix
                    (sous-pages : vote final, compte rendu, question, problème, choix, tâche)
```

Principes :

1. **Le niveau 0 est transversal.** Il liste, tous groupes confondus, ce qui attend la personne, du plus urgent au moins urgent (actions attendues : vote final, vote d'intérêt, avis, réponse à un événement, sondage, annonce à confirmer, tâche à accepter). Il reprend la règle existante « l'action attendue la plus urgente d'abord » (spécification de l'écran d'accueil, R-211) mais en liste, pas en une seule ligne par groupe. Une carte = un titre, un contexte court (groupe et projet), une échéance, **un** bouton.
2. **Une page = un but.** Une page ne mélange pas lecture, création et administration.
3. **Création = bouton « Ajouter »** : feuille (mobile) ou boîte de dialogue (web) à un seul champ obligatoire quand c'est possible, options sous « Plus d'options ».
4. **Rôles** : les éléments réservés disparaissent (ils ne sont pas grisés avec une phrase d'explication), sauf quand l'absence serait déroutante (alors une ligne courte, une seule, derrière « ? »).

### 2.2 Barre de navigation

#### Web

| Zone | Contenu | Visible |
|---|---|---|
| Barre haute, toujours | Logo (retour à « À faire »), **À faire** (pastille du nombre d'actions), **Mes groupes** (menu déroulant avec la liste des groupes, « Créer un groupe », « Rejoindre »), **Ajouter**, cloche (notifications), avatar (menu : Mon compte, Aide, Se déconnecter) | Toujours : 3 liens, 1 bouton, 2 icônes |
| Colonne de gauche, écran large (1024 px et plus) | Les groupes de la personne (épinglés d'abord), chacun avec sa pastille ; le groupe courant est mis en évidence | Écran large seulement ; sur écran étroit, remplacée par le menu « Mes groupes » |
| En-tête de groupe | Nom, rôle de la personne en un mot, bouton **Inviter** (admin) et menu **⋯ Plus** | Dans le groupe |
| Onglets de groupe | **Projets · Annonces · Agenda · Membres** | Dans le groupe |
| Fil d'Ariane | Conservé au niveau projet et sujet, **sur une seule ligne** (au plus 2 éléments : « Fête du village 2027 ›  » puis le titre) ; masqué quand le bouton retour suffit | Niveaux 2 et 3 |
| Pied de page | Une ligne : À propos, Accessibilité, Aide | Toujours |

#### Mobile (barre d'onglets inférieure, 4 onglets, maximum autorisé 5)

| Onglet | Contenu | Pourquoi |
|---|---|---|
| **À faire** | Accueil transversal | Tâches 1 à 4 |
| **Groupes** | Liste des groupes, puis page du groupe (onglets en haut : Projets, Annonces, Agenda, Membres) | Tâches 5 à 10 |
| **Alertes** | Notifications (nouveautés, historique), pastille | Remplace la cloche de chaque barre d'application |
| **Plus** | Mon compte, Aide, À propos, Se déconnecter ; « Rejoindre un groupe » ; « Créer un groupe » | Tout ce qui est rare |

Le bouton **Ajouter** n'est pas un onglet : c'est un bouton flottant ou un bouton de l'en-tête, présent là où l'on peut ajouter quelque chose (Groupes, groupe, projet, sujet). Raison : un onglet qui ouvre une feuille au lieu d'un écran est mal annoncé par TalkBack et VoiceOver. L'onglet actif garde toujours son libellé visible (jamais d'icône seule).

### 2.3 Ce qui est toujours visible, dans un onglet, dans « Plus », réservé à un rôle

| Élément | Toujours visible | Onglet ou section | Menu « Plus » / « ⋯ » | Réservé |
|---|---|---|---|---|
| À faire (actions attendues) | oui (accueil, pastille) | | | |
| Cloche / Alertes | oui | | | |
| Ajouter | oui (selon rôle : un membre voit « Sujet » seulement, et « Groupe ») | | | |
| Projets, sujets | | onglet Projets | | |
| Projets clos | | filtre « En cours / Clos » de l'onglet Projets | | |
| Annonces | | onglet Annonces | | publier : admin, modérateur |
| Événements et sondages | | onglet Agenda (bascule « Événements / Sondages ») | | créer : admin, modérateur (les membres proposent un événement) |
| Participants | | onglet Membres | | demandes d'adhésion, Inviter : admin |
| Paramètres du groupe, anonymat, seuils, noms | | | ⋯ Plus du groupe | admin |
| Modération, sanctions, journal | | | ⋯ Plus du groupe | admin, modérateur |
| Mes sanctions | | | ⋯ Plus du groupe | visible seulement si une sanction existe |
| Transfert d'administration, quitter le groupe | | | ⋯ Plus du groupe, en bas | quitter : tous ; transfert : admin |
| Clore / rouvrir un projet | | | ⋯ du projet | admin, modérateur |
| Suivre un sujet, historique, signaler | | | ⋯ du sujet | tous |
| Prolonger, clore le débat, étape suivante, fusionner | | | ⋯ du sujet | admin (fusion : + modérateur) |
| Mon compte (profil, affichage, notifications, appareils, e-mail, données, suppression) | | | avatar (web), « Plus » (mobile) | |
| Aide, découverte guidée, À propos | | | avatar (web), « Plus » (mobile) | |

### 2.4 Correspondance avec les routes et écrans existants

Règle : **chaque page de l'inventaire a une destination**. « Garde » = la route existe toujours, même rôle de page ; « Fusion » = son contenu devient une section ou un onglet d'une autre page ; « Feuille » = devient un formulaire en feuille ou boîte de dialogue (la route peut subsister comme repli sans JavaScript) ; « Supprime » = disparaît (aucun cas, voir fin de section).

#### Accueil et groupes (web)

| Route actuelle | Destination | Décision |
|---|---|---|
| `/` | Redirection vers l'accueil « À faire » | Garde |
| `/groupes` | « Mes groupes » : menu de la barre haute (écran étroit) et colonne de gauche (écran large) ; sur mobile, onglet Groupes. Garde la route pour la liste complète (épingler, monter, descendre, marquer lu) | Garde |
| (nouveau) `/a-faire` | Accueil « À faire maintenant », transversal | **Nouveau** |
| `/groupes/[id]` | Page du groupe, onglet Projets ; « À la une » devient la carte « À faire dans ce groupe » (3 éléments au plus) ; « Prochaines étapes » du créateur devient une carte repliable ; Annonces, Agenda, Sondages deviennent des onglets (plus de boutons « Toutes les annonces ») | Garde, simplifiée |
| `/groupes/[id]/inviter` | Feuille « Inviter » depuis le bouton de l'en-tête (lien existant affiché, bouton « Copier » ; « Nouveau lien » en second plan) | Feuille |
| `/groupes/[id]/membres` (demandes) | Onglet Membres, bandeau « 2 demandes » en tête avec Accepter / Refuser | Fusion |
| `/groupes/[id]/parametres` | Reste une page, mais découpée en 4 sections repliables (Notifications, Règles du groupe, Noms et anonymat, Zone sensible) ; chaque section n'a qu'un bouton Enregistrer ; accessible par ⋯ Plus | Garde, restructurée |
| `/groupes/[id]/parametres/transfert` et `/confirmer` | Inchangées, liées depuis « Zone sensible » | Garde |
| `/groupes/[id]/projets/nouveau` | Feuille « Ajouter > Projet » (nom obligatoire ; pourquoi, quoi, qui, quand sous « Plus d'options ») | Feuille |
| `/groupes/[id]/quitter` | Inchangée, liée depuis « Zone sensible » | Garde |
| `/groupes/nouveau` | Feuille « Ajouter > Groupe » (un champ : nom) | Feuille |
| `/projets/[projectId]` | Page du projet : tête, une action principale, sujets groupés (À décider, En débat, Terminés repliés) ; annonces, événements, sondages « du projet » deviennent un filtre « Projet » dans les onglets du groupe, avec un seul lien « Annonces et événements du projet (3) » | Garde, allégée |
| `/projets/[projectId]/cloturer`, `/rouvrir` | Inchangées, liées depuis ⋯ du projet | Garde |
| `/rejoindre`, `/rejoindre/[token]` | Inchangées (page courte) ; liées depuis « Mes groupes » et « Plus » | Garde |

#### Sujet et débat (web)

| Route actuelle | Destination | Décision |
|---|---|---|
| `/projets/[projectId]/sujets/nouveau` | Feuille « Ajouter > Sujet » : titre (obligatoire), projet (liste), description sous « Plus d'options » | Feuille |
| `/sujets/[sujetId]` | Page du sujet refondue (section 3) | Garde, refondue |
| `/sujets/[sujetId]/vote-final` | Page « Vote final » gardée (tâche 2 : on y arrive directement depuis l'accueil, sans passer par la page du sujet) ; la page relais du sujet n'a plus qu'un bouton « Voter » | Garde, simplifiée |
| `/sujets/[sujetId]/compte-rendu` | Page gardée (relecture : tâche d'animation distincte, longue), liée depuis l'onglet Résumé quand l'étape l'exige | Garde |
| `/sujets/[sujetId]/points-accord` | Section de l'onglet Débat (3 points au plus, « Voir tous » déroule la liste) ; la route reste le repli sans JavaScript | Fusion |
| `/sujets/[sujetId]/questions/[questionId]` | Page de détail gardée (fil de réponses) ; création par la feuille « Ajouter » | Garde |
| `/sujets/[sujetId]/problemes/[problemeId]` | Idem | Garde |
| `/sujets/[sujetId]/choix/[choixId]` | Idem (avantages et inconvénients, avis, vote) | Garde |
| `/sujets/[sujetId]/realisation` | Onglet « Tâches » du sujet à l'étape Réalisation (au lieu d'une page séparée) ; la route reste le repli | Fusion |
| `/sujets/[sujetId]/realisation/[tacheId]` | Page de détail gardée | Garde |

#### Annonces, événements, sondages (web)

| Route actuelle | Destination | Décision |
|---|---|---|
| `/groupes/[id]/annonces` | Onglet Annonces du groupe (En cours / Archives / Retirées en filtre, une ligne) | Fusion |
| `/groupes/[id]/annonces/[announcementId]` | Page gardée ; « Partager », « Modifier », « Retirer » dans ⋯ | Garde |
| `/groupes/[id]/annonces/nouvelle` | Feuille « Ajouter > Annonce » : titre, texte, bouton Publier ; niveau, projet, programmation, fin, confirmation de lecture sous « Plus d'options » avec valeurs par défaut écrites | Feuille |
| `/groupes/[id]/annonces/[id]/modifier` | Même formulaire que la création, rouvert depuis ⋯ | Feuille |
| `/groupes/[id]/annonces/[id]/partage` | Feuille « Partager » depuis ⋯ de l'annonce | Feuille |
| `/groupes/[id]/agenda` | Onglet Agenda du groupe (liste par mois en priorité ; calendrier en second) | Fusion |
| `/groupes/[id]/evenements/[eventId]` | Page gardée : tête, réponse (un bouton, trois choix), infos ; gestion et annulation dans ⋯ | Garde, allégée |
| `/groupes/[id]/evenements/nouveau` | Feuille « Ajouter > Événement » : titre, date, heure, lieu ; le reste sous « Plus d'options » | Feuille |
| `/groupes/[id]/evenements/[id]/modifier` | Même formulaire, rouvert depuis ⋯ | Feuille |
| `/groupes/[id]/evenements/[id]/invites` | Page gardée (gestion des invités extérieurs), liée depuis ⋯ de l'événement | Garde |
| `/groupes/[id]/sondages` | Onglet Agenda, bascule « Sondages » | Fusion |
| `/groupes/[id]/sondages/[pollId]` | Page gardée : question et réponses en premier ; résultats, transformer en sujet ou événement, gestion dans ⋯ | Garde, allégée |
| `/groupes/[id]/sondages/nouveau` | Feuille « Ajouter > Sondage » : question, 2 réponses (ajouter d'autres) ; mode, noms, échéance sous « Plus d'options » | Feuille |
| `/groupes/[id]/sondages/[pollId]/invites` | Page gardée, liée depuis ⋯ | Garde |

#### Accès extérieur, compte, modération, aide (web)

| Route actuelle | Destination | Décision |
|---|---|---|
| `/i/[token]`, `/i/[token]/supprime`, `/i/[token]/supprimer`, `/ne-plus-ecrire/[token]` (+ `/fait`), `/p/[token]` (+ `/rejoindre`), `/donnees/telechargement/[token]` | Inchangées dans leur rôle (pages publiques à chrome minimal). Seul le régime de texte s'applique (section 4). `/i/[token]` (250 mots) : le choix de réponse d'abord, l'information sur les données derrière « Vos données » | Garde |
| `/connexion`, `/connexion/code`, `/connexion/confirmer`, `/bienvenue`, `/compte-en-suppression` | Inchangées ; texte réduit (41 % d'aide sur `/connexion`) | Garde |
| `/notifications` | Onglet Alertes (mobile) ; cloche (web) ; la page garde ses filtres | Garde |
| `/parametres` (et ses 7 sous-pages : `affichage`, `appareils`, `connexion`, `donnees`, `donnees/suppression`, `notifications`, `aide`, `a-propos`) | « Mon compte » : une page d'index à 8 lignes (une ligne = un libellé de 2 à 3 mots), chaque sous-page reste une page distincte ; l'aide longue (64 % de `/parametres`) passe derrière « ? » | Garde, index ajouté |
| `/groupes/[id]/moderation` | ⋯ Plus du groupe > « Modération » ; trois onglets (Signalements, Sanctions, Journal) au lieu de trois sections empilées | Garde, onglets |
| `/groupes/[id]/mes-sanctions` | ⋯ Plus du groupe, visible seulement si une sanction existe | Garde |
| `/groupes/[id]/membres/[userId]` et `/role` | Fiche du membre depuis l'onglet Membres ; la section « Rôle » reste, repliée pour un non-administrateur | Garde |
| `/parametres/aide`, `/parametres/a-propos` | « Aide » et « À propos » dans l'avatar (web) et « Plus » (mobile) | Garde |

**Routes serveur sans interface** (`/accueil/donnees`, `/deconnexion`, `/decouverte/[key]`, `/notifications/sse`, `/groupes/[id]/demandes|lu|projets|sanctions`, `.../vue`, `.../calendrier.ics`, `/donnees/telechargement/[token]/[fichier]`) : inchangées, hors périmètre de l'information.

**Suppressions** : aucune page n'est supprimée. Les fusions et feuilles gardent la route comme repli sans JavaScript (le web actuel fonctionne par formulaires ; le principe « la page marche sans script » est préservé, la feuille en est une amélioration).

#### Mobile (28 écrans)

| Route Flutter | Destination | Décision |
|---|---|---|
| `/connexion`, `/profil` | Inchangés, texte réduit | Garde |
| `/` (HomeScreen) | Devient l'onglet **À faire** ; la liste des groupes passe dans l'onglet **Groupes** | Refondu |
| `/notifications` | Onglet **Alertes** | Garde |
| `/preferences-notifications` | « Plus > Mon compte > Notifications » | Garde |
| `/rejoindre` | « Plus » et « Groupes > Rejoindre » | Garde |
| `/groupes/:id` | Page du groupe avec 4 onglets en haut | Refondu |
| `/groupes/:id/parametres` | ⋯ Plus du groupe (notifications, quitter, + sections admin si la parité est retenue, voir 5) | Garde, étendu |
| `/groupes/:id/projet/nouveau` | Feuille « Ajouter > Projet » | Feuille |
| `/groupes/:id/annonces`, `/groupes/:id/annonces/:id` | Onglet Annonces ; détail gardé | Fusion, garde |
| `/groupes/:id/agenda`, `/groupes/:id/evenements/:id` | Onglet Agenda ; détail gardé | Fusion, garde |
| `/groupes/:id/sondages`, `/groupes/:id/sondages/:id` | Onglet Agenda, bascule ; détail gardé | Fusion, garde |
| `/projets/:id`, `/projets/:id/sujet-nouveau` | Projet gardé ; feuille « Ajouter > Sujet » | Garde, feuille |
| `/sujets/:id` | Refondu comme le web (onglets) | Refondu |
| `/sujets/:id/choix-nouveau`, `/question-nouvelle`, `/probleme-nouveau`, `/raison/:camp` | Une seule feuille « Ajouter » dans le sujet (cinq types, un formulaire commun) | **Fusion de 4 écrans en 1 feuille** |
| `/sujets/:id/choix/:id`, `/questions/:id`, `/problemes/:id` | Détails gardés | Garde |
| `/sujets/:id/compte-rendu`, `/points-accord` | Gardés ; points d'accord aussi en tête de l'onglet Débat | Garde |
| `/sujets/:id/vote-final` | Gardé, texte réduit ; accessible directement depuis À faire | Garde |
| Démarrage, 404, erreur de configuration | Inchangés | Garde |

---

## 3. Refonte de la page d'un sujet

### 3.1 Structure (même ordre sur web et mobile)

```
(←) Fête du village 2027                    (⋯)      <- retour + menu du sujet
Déplacer le bal sur la place de l'église    <- titre du sujet (membre : contenu)
Étape 3 sur 5 · Débat · encore 5 jours      <- étape en une ligne (la frise reste visuelle)
┌─ À vous : donnez votre avis ────────────┐ <- UNE action principale (selon l'étape)
│ [Pour] [Contre] [Sans avis]               │
└────────────────────────────────────────┘
Résumé | Débat 9 | Questions 2 | Problèmes 1 | Choix 1     <- onglets
  ... contenu de l'onglet ...
                                  [+ Ajouter]
```

Ce qui disparaît du haut de page : l'encart « Découverte » permanent, la phrase « Comment ça marche » (devient « ? » à côté de l'étape), la ligne « Règles du débat » (devient un lien « Règles » dans l'onglet Résumé), les pièces jointes (onglet Résumé).

### 3.2 Action principale selon l'étape

| Étape | Action principale (une seule) | Onglets présents |
|---|---|---|
| En attente de validation | Valider / Refuser (admin, modérateur) ; sinon bandeau d'une ligne « En attente de validation » | Résumé |
| Faut-il en discuter ? | Oui / Non | Résumé |
| Débat | Avis : Pour / Contre / Sans avis (puis, une fois donné : « Ajouter ») | Résumé, Débat, Questions, Problèmes, Choix |
| Relecture du compte rendu | Relire le compte rendu | Résumé, Débat (lecture) |
| Vote final | **Voter** (bouton vers la page de vote, ou vote direct si la page est assez courte) | Résumé, Débat (lecture) |
| Réalisation | Je peux aider | Résumé, **Tâches**, Débat (lecture) |
| Terminé / Pas retenu / Refusé | Aucune ; le bilan | Résumé, Débat (lecture) |

### 3.3 Contenu des onglets (étape Débat)

| Onglet | Contenu | Plafond de lignes avant « Voir les autres » |
|---|---|---|
| **Résumé** | Description (3 lignes puis « Lire la suite »), points d'accord (3 au plus), répartition des avis (après avoir donné le sien), pièces jointes, lien « Règles du débat », « Compte rendu » si disponible | 3 points d'accord |
| **Débat** | Balance Pour / Contre : 3 raisons par camp, « Voir les 3 autres », bouton Ajouter | 3 par camp (règle existante R-651) |
| **Questions** | Liste (titre, statut en un mot, nombre de réponses) ; celles qui attendent une réponse d'abord (R-660) | 5 |
| **Problèmes** | Idem | 5 |
| **Choix** | Idem | 5 |

Les onglets vides n'apparaissent que comme « 0 », avec l'état vide chaleureux (« Rien ici pour l'instant. Une question, peut-être ? ») : on ne cache pas un onglet, pour que la structure reste stable.

**Mobile** : cinq onglets ne tiennent pas dans 343 px avec des libellés lisibles. Proposition : bande d'onglets défilante, l'onglet actif est toujours ramené en vue, des compteurs courts. Variante à trancher (question Q4) : trois onglets seulement, « Résumé · Débat · À éclaircir » (questions, problèmes et choix en trois sections repliables).

### 3.4 Création : un bouton « Ajouter »

1. Le bouton **Ajouter** (flottant sur mobile, en haut à droite de l'onglet sur écran large) ouvre une feuille « Que voulez-vous ajouter ? » avec **5 lignes** (Une raison pour, Une raison contre, Une question, Un problème, Un choix). Les libellés techniques (Argument, Dilemme) n'apparaissent pas (règle R-670 conservée).
2. Une fois le type choisi, la feuille affiche **un seul formulaire** : une phrase (champ obligatoire, 200 caractères), « Ajouter un détail » (repliée), « Publier sans mon nom » seulement si le groupe est en mode mixte. Pour « Un choix » : deux options visibles, « Ajouter une option » jusqu'à quatre.
3. Si le contexte l'impose (on est dans l'onglet Questions), le type est présélectionné et l'étape 1 est sautée : **Ajouter dans « Questions » = 1 formulaire direct**.
4. Contributions voisines : l'encart « Quelqu'un a déjà dit quelque chose de proche » (règle existante) s'affiche sous le champ, en une ligne et un bouton « Soutenir ».
5. Après publication, retour sur l'onglet avec la contribution mise en évidence (règle existante).

Mobile : feuille plein écran (clavier ouvert, meilleure lisibilité) ; web : boîte de dialogue modale avec focus piégé, Échap pour fermer, retour du focus sur « Ajouter ». Sans JavaScript, le lien « Ajouter » mène à la route de formulaire existante.

---

## 4. Divulgation progressive : règle « texte court par défaut, aide à la demande »

### 4.1 Barème (règle de conception, contrôlable)

| Élément | Plafond |
|---|---|
| Libellé de bouton, d'onglet, de champ, de lien | **4 mots** |
| Titre de page ou de section | 8 mots |
| Texte d'aide visible par défaut | **1 seul par écran, 15 mots au plus** |
| Aide longue | Derrière un « ? » (bouton qui déplie), 40 mots au plus, jamais ouverte par défaut |
| Message d'erreur | 20 mots, dit ce qui ne va pas et comment corriger |
| Mention « obligatoire / facultatif » | Un champ est obligatoire par défaut sans mention ; seuls les champs **facultatifs** portent « (facultatif) » |
| État vide | 1 phrase et au plus 1 bouton |
| Texte « qui peut faire quoi » | Aucun en clair : l'action réservée est masquée ; sinon ligne d'une phrase derrière « ? » |
| Valeur par défaut d'une option avancée | Écrite en une ligne dans le bouton qui déplie (« Plus d'options · visible par tout le groupe ») |

### 4.2 Où va l'aide supprimée

| Aide actuelle | Devient |
|---|---|
| Phrase sous chaque champ (157 `hint`) | Une seule phrase d'aide par écran, le reste dans « ? » à côté du titre de l'écran, ou exemple dans le champ (placeholder non essentiel) |
| Encart de découverte permanent (`DiscoveryTip`) | Bouton « ? » ; la découverte guidée reste dans Aide |
| Rappel d'anonymat, de secret du vote | Une ligne : « Vote secret » (icône cadenas + mot) ; le détail derrière « ? » |
| Explication de chaque étape | « ? » à côté de l'étape |
| Paragraphe de conséquences (suppression de compte, quitter) | Conservé sur la page de confirmation (le texte y est essentiel) ; il est la seule exception explicite : **les pages de confirmation d'une action grave gardent leur texte** |

### 4.3 L'accessibilité est préservée par des attributs invisibles

Réduire le texte visible ne retire aucune information aux technologies d'assistance :

- Le texte long reste dans la page, associé au champ ou au bouton par `aria-describedby` (web) ou `Semantics(hint:)` (Flutter), au repos.
- Le « ? » est un vrai bouton (`aria-expanded`, `aria-controls`), 44 px, au clavier ; il a un nom complet (« Aide : comment fonctionne le vote final »).
- Les champs obligatoires portent `aria-required` / `required` et le message d'erreur est annoncé (`role="alert"`) ; la disparition de « (obligatoire) » du visuel est compensée par la règle « obligatoire par défaut » et l'étiquette « (facultatif) ».
- Les icônes seules ont un nom ; les badges d'état gardent un mot (jamais la couleur seule) ; le contexte `sr-only` des boutons répétés est conservé (« Voter pour : déplacer le bal »).
- Les compteurs d'onglets sont lus dans le nom de l'onglet (« Débat, 9 contributions »).

Point de vigilance : un lecteur d'écran lit *plus* de texte que ce qui est vu. La règle de longueur vaut donc aussi pour le texte masqué : un texte `sr-only` n'est pas une décharge pour du bavardage (plafond 20 mots par élément).

---

## 5. Parité web et mobile (dit honnêtement)

État actuel : le mobile couvre « suivre et participer », pas « construire et administrer ». La refonte ne prétend pas tout mettre sur le téléphone.

| Domaine | Web | Mobile cible | Raison / reste sur le web |
|---|---|---|---|
| À faire, alertes, groupes, projets, sujets | oui | **oui** | Cœur de l'usage |
| Voter (intérêt, final), avis, raisons, questions, problèmes, choix | oui | **oui** | Cœur de l'usage |
| Répondre à un événement, un sondage, confirmer une annonce | oui | **oui** | Cœur de l'usage |
| Proposer un sujet, créer un projet | oui | **oui** | Déjà présent |
| Créer une annonce, un événement simplifié, un sondage simple | oui | **oui (formulaire court, options avancées déléguées au web)** | Tâches 7 et 10 : 3 champs visibles, valeurs par défaut |
| Créer un groupe | oui | **oui** | Tâche 9 : un seul champ |
| Inviter (lien) | oui | **oui via la feuille de partage du système** | Tâche 8 |
| Demandes d'adhésion (accepter, refuser) | oui | **oui** | 2 boutons |
| Tâches de réalisation : voir, « Je peux aider » | oui | **oui (lecture et prise de tâche)** | Désigner les responsables, créneaux détaillés : web |
| Modération : traiter un signalement | oui | **oui, version courte** (masquer, ignorer) | Sanctions, journal, contestations : **web** |
| Paramètres avancés du groupe (anonymat, seuils, noms, annonces, sondages) | oui | **non : web** | Rare, longs, peu adaptés au pouce |
| Rôles, transfert d'administration | oui | **non : web** | Rare, risqué sur petit écran |
| Compte : affichage, appareils, e-mail, export, suppression | oui | **affichage et notifications seulement ; le reste : web** | Rare ; la suppression de compte demande lecture attentive |
| Accès extérieur (liens publics, invités, opposition) | oui | **non : web par nature** | Pages à jeton, ouvertes dans un navigateur |
| Aide et découverte guidée | oui | **oui (Aide courte)** | Absent aujourd'hui |

Honnêteté : cette parité représente un travail mobile important (création, partage, demandes, tâches, modération courte, aide). Une phase mobile « suivre, voter, débattre, ajouter » (priorité) et une phase « animer » (créer, inviter, demandes, modération courte) sont proposées en question Q6. L'écran « Plus » du mobile dit, pour chaque fonction déléguée, « À faire sur le site » avec un lien ouvrant le navigateur.

---

## 6. Plafonds mesurables pour la grille d'évaluation

Mesure : sur la zone principale (`<main>` sur le web, corps de l'écran sur mobile), hors barre de navigation, avec un jeu de données identique à celui de l'audit (groupe « Amis de Montclair »). État initial = ce qui est visible sans interaction. **Mots d'interface** = mots rendus hors contenu produit par les membres (titres de sujets, textes de raisons, noms). **Mots totaux** = tous les mots rendus. Colonne « Audit » = valeur mesurée en phase 0 (mots totaux).

| Écran | Audit : mots totaux | **Plafond mots d'interface** | Plafond mots totaux | Plafond actions visibles | Plafond hauteur à 375 px | **Mesuré sur la maquette** (mots d'interface / totaux / actions / hauteur) | Cibles < 44 px |
|---|---|---|---|---|---|---|---|
| Accueil À faire | 29 (liste des groupes) | 60 | 150 | 12 | 1 700 px, première action visible sans défiler | 48 / 119 / 8 / 1 584 px | 0 |
| Page du groupe (onglet Projets) | 96 | 45 | 90 | 14 | 1 000 px | 34 / 51 / 13 / 889 px | 0 |
| Page du projet (non maquettée) | 132 | 45 | 90 | 14 | 1 000 px | | 0 |
| **Page du sujet, étape Débat (onglet par défaut)** | **304** | **60** | **130** | **20** (audit : 52) | **1 700 px** (audit : 4 191) | **44 / 98 / 18 / 1 586 px** | 0 |
| Page du sujet, autres onglets | | 45 | 90 | 14 | 1 200 px | 25 à 32 / 36 à 64 / 11 à 13 / 630 à 973 px | 0 |
| Vote final | 93 | 45 | 80 | 10 | 900 px | 34 / 56 / 9 / 822 px | 0 |
| Formulaire d'ajout (raison, question, problème) | 100 environ | 40 | 60 | 10 | 850 px | 31 / 46 / 9 / 754 px | 0 |
| Création d'annonce / événement | 162 | 55 | 60 | 14 (champs visibles : 4 au plus) | 850 px | 49 / 49 / 13 / 704 px | 0 |
| Liste (annonces, agenda, sondages, membres) | 98 | 40 | 90 | 14 | 1 000 px | 19 à 25 / 36 à 42 / 10 à 12 / 746 à 849 px | 0 |
| Paramètres du groupe (non maquettés) | 404 | 110 | 140 | 16 par section ouverte | 1 500 px | | 0 |
| Barre haute et en-tête de page à 375 px | environ 350 px | | | | **120 px** | 56 px (barre d'application) | 0 |

Les mesures de la colonne « Mesuré » viennent de Chrome sans interface sur les maquettes (mêmes définitions que l'audit : texte rendu et éléments cliquables visibles, zone principale ; la hauteur inclut la barre d'application et la barre d'onglets). Le contenu produit par les membres est celui du jeu « Montclair » des maquettes : un vrai groupe aura des titres plus longs, d'où la marge. Les maquettes sont donc **sous** les plafonds, et surtout très en dessous de l'audit (sujet : 98 mots au lieu de 304, 18 actions au lieu de 52, 1 586 px au lieu de 4 191).

**Hauteur de l'accueil selon le nombre de cartes (règle complétée en tranche 18)** : 1 700 px à 375 px jusqu'à 6 cartes « À faire » ; au-delà, compter environ 190 px par carte supplémentaire (7 cartes : environ 1 900 px). Les cartes ne sont jamais tronquées pour tenir dans la hauteur.

**Autres plafonds**

- **Aide visible** : au plus 1 texte d'aide par écran, 15 mots (section 4) ; part d'aide permanente sur l'ensemble des pages web inférieure à 12 % (aujourd'hui 36 %).
- **Libellés** : 95 % des boutons et onglets ont 4 mots ou moins.
- **Clics des 8 tâches** (depuis l'ouverture de l'application) : voter 3, s'inscrire à un événement 1, donner un avis 2, raison d'être 4, proposer un sujet 3, annonce 3, inviter 3, voir ce qui demande ma décision 0. Aucun parcours à plus de 4 interactions parmi les 8 tâches mesurées.
- **Accessibilité inchangée** : contraste 4,5:1 (texte) et 3:1 (composants), cibles 44 px web et 48 dp mobile, usage au clavier complet, aucun défilement horizontal de la page à 375 px et à 200 %, aide « ? » et feuilles utilisables au lecteur d'écran.
- **Statut** : les plafonds sont mesurables par le script de l'audit (mots, actions, hauteurs) ; ils sont proposés, à valider avec les questions de la section 7. Les maquettes respectent ces plafonds (tableau ci-dessus et `maquettes/index.html`).

---

## 7. Questions ouvertes pour l'utilisateur (courtes)

1. **Q1. Accueil** : l'application s'ouvre-t-elle sur « À faire » (proposé) ou sur « Mes groupes » comme aujourd'hui ?
2. **Q2. Ton** : vouvoiement (proposé : public senior, charte actuelle) ou tutoiement (plus « village / association entre amis »), ou réglable par groupe ?
3. **Q3. Mobile, barre du bas** : 4 onglets (À faire, Groupes, Alertes, Plus) proposés ; préférez-vous « Ajouter » comme bouton central de la barre ?
4. **Q4. Sujet, onglets** : cinq onglets (Résumé, Débat, Questions, Problèmes, Choix) avec bande défilante sur mobile, ou trois (Résumé, Débat, À éclaircir) ?
5. **Q5. Annonces et sondages dans le groupe** : l'onglet « Agenda » regroupe événements et sondages ; êtes-vous d'accord, ou faut-il un onglet « Sondages » séparé (5 onglets de groupe) ?
6. **Q6. Mobile** : faut-il viser la parité de la section 5 en deux temps (suivre-voter-débattre-ajouter d'abord, animer ensuite), ou tout d'un coup ?
7. **Q7. Vote final** : voter directement dans la carte de l'accueil (1 interaction de moins mais moins de contexte) ou toujours passer par la page de vote (proposé, 3 interactions) ?
8. **Q8. Police** : garder la police système (proposé, aucun téléchargement) ou embarquer Atkinson Hyperlegible dans l'application (fichier local, libre) ?
9. **Q9. Nom** : le nom « Laccord » est-il définitif dans l'interface ? (La charte parle encore de nom provisoire.)
10. **Q10. Réalisation** : onglet « Tâches » dans le sujet (proposé) ou page séparée comme aujourd'hui ?

---

## 8. Dépendances techniques à confirmer en phase 2 (non vérifiées dans le code)

Cette phase ne modifie ni ne lit le code applicatif en profondeur ; les points suivants sont des **hypothèses à vérifier** avant de s'engager :

1. **Vue « À faire » transversale** : l'API expose déjà des indicateurs par groupe ; une liste détaillée tous groupes confondus demande peut-être un point d'accès nouveau (ou des appels par groupe).
2. **Réponse à un événement depuis une carte** : réutiliser l'action existante de réponse ; vérifier qu'elle n'a pas besoin du contexte de la fiche.
3. **Lien d'invitation affiché à l'ouverture** : aujourd'hui « Générer un nouveau lien » est une étape explicite ; afficher le lien actif ou le créer au premier besoin change un peu le comportement (à décider avec la sécurité).
4. **Ajout sans JavaScript** : les formulaires en feuille gardent leur route de repli ; vérifier le comportement des actions de formulaire (SvelteKit) quand la même action sert la feuille et la page.
5. **Textes en script** (`sujetLabels.ts`, `roles.ts`, `events.ts`) : le barème s'applique aussi à eux, ils ne sont pas dans les comptes de mots de gabarit.
6. **Tests existants** : des tests vérifient des libellés et des contrastes (par exemple `tests/themeContrast.test.ts`) ; ils devront suivre les nouveaux jetons et libellés.
