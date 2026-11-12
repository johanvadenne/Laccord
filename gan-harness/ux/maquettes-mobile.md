# Écrans mobiles proposés (Flutter), phase 1

Proposition du 2026-11-04, à valider avant tout code. Référence visuelle : les **cadres de 375 px** des maquettes HTML (`maquettes/*.html`, vue mobile). Ce document décrit ce qui change par rapport aux écrans actuels de `mobile/lib/presentation`. Aucun fichier de l'application n'est modifié par cette phase. Les principes (barème de texte, composants) sont dans `design-system.md`, le plan de navigation dans `architecture.md`.

## 1. Navigation

### Aujourd'hui
`router.dart` (53 routes `go_router`, pas de `ShellRoute`) : l'accueil est `HomeScreen` (liste de groupes), puis une pile d'écrans ; chaque écran a sa propre `AppBar` avec la cloche `BellButton` (`widgets/bell_button.dart`). Il n'y a ni barre d'onglets inférieure ni navigation par domaine.

### Proposé
Une **barre d'onglets inférieure à 4 entrées** (Material `NavigationBar`, libellés toujours visibles, cibles 48 dp), implémentée avec un `StatefulShellRoute.indexedStack` de `go_router` (chaque onglet garde sa pile). Elle reste visible dans les écrans de niveau 1 et 2 (liste, groupe, projet) ; elle est masquée dans les écrans de saisie et de vote (plein écran) pour libérer l'écran.

| Onglet | Écran racine | Remplace |
|---|---|---|
| **À faire** | `TodoScreen` (nouveau) | La liste de groupes de `HomeScreen` comme point d'entrée |
| **Groupes** | `HomeScreen` allégé (liste des groupes, épingle, ordre), puis `GroupScreen` | `HomeScreen` actuel |
| **Alertes** | `NotificationsScreen` (inchangé) | La cloche de chaque `AppBar` (`BellButton` supprimé des écrans de niveau 1 et 2 ; une pastille sur l'onglet) |
| **Plus** | `MoreScreen` (nouveau) : Mon compte, Aide, À propos, Rejoindre un groupe, Créer un groupe, Se déconnecter | Le bouton de déconnexion de l'accueil et des paramètres du groupe (doublon relevé par l'audit) |

Le bouton **Ajouter** est un `FloatingActionButton.extended` (étiquette « Ajouter », jamais « + » seul) dans `GroupsScreen`, `GroupScreen`, `ProjectScreen` et `SujetScreen` ; il ouvre une feuille (section 3). `SujetScreen` utilise déjà un FAB « Participer » : il est conservé comme base et renommé.

## 2. Écrans, un par un

### 2.1 À faire (nouveau) : `maquettes/01-accueil.html`, cadre mobile

- **Contenu** : en-tête « Bonjour {prénom} » avec une ligne (« 5 choses vous attendent. ») et un « ? » ; liste de cartes miel triées par urgence (vote final, événement à répondre, avis, sondage, annonce à confirmer) ; section repliable « Du nouveau ».
- **Carte** : type en une ligne avec icône, titre, contexte (projet et groupe), échéance en clair, **un** `FilledButton` ; pour un événement, un `TextButton` « Je ne viens pas » en plus.
- **Données** : `HomeController` (`home_controller.dart`) calcule déjà des indicateurs par groupe (action attendue la plus urgente, nombre). La liste transversale demande soit d'agréger les groupes côté mobile (un appel par groupe), soit un point d'accès d'API dédié ; à trancher en phase 2.
- **Accessibilité** : chaque carte est un `Semantics(container: true, label: …)` lu en une phrase (« Vote final, fermer la rue de l'Église, se termine demain à 18 h, bouton Voter ») ; le « ? » est un `IconButton` avec `tooltip` et déplie un `Text` (état annoncé).
- **Supprimé de l'écran actuel** : lignes d'explication, boutons de menu par groupe (déplacés dans Groupes).

### 2.2 Groupes et page du groupe : `maquettes/02-groupe.html`

- **Liste** (`HomeScreen`) : inchangée dans son principe, sans cloche ni déconnexion ; la création de groupe passe par « Ajouter ».
- **`GroupScreen`** (`group_screens.dart`, ~680 lignes) : l'en-tête garde le nom, ajoute le rôle en un mot et un bouton **Inviter** (administrateurs) ; le menu **⋯** regroupe Paramètres, Modération (courte), Quitter. Le bloc « À la une » (annonces, événement, sondage + trois boutons « Toutes les annonces / Agenda / Sondages ») devient la carte **« À faire ici »** de 2 lignes ; les trois boutons disparaissent au profit d'onglets.
- **Onglets** : `TabBar` à 4 entrées (**Projets, Annonces, Agenda, Membres**), qui reprend les trois onglets actuels (`?onglet=`) et y ajoute Annonces et Agenda. « Projets clos » devient un filtre à deux pastilles dans l'onglet Projets ; les sondages sont une bascule « Événements / Sondages » dans l'onglet Agenda.
- **Réutilisation** : `AnnouncementsScreen`, `AgendaScreen`, `PollsScreen` deviennent des **contenus d'onglet** (corps sans `Scaffold`), `_ProjectCard` et `_ParticipantRow` sont conservés.

### 2.3 Projet : pas de maquette dédiée

`ProjectScreen` (`browse_screens.dart`, 17 mots) reste proche de l'existant : en-tête, une carte d'action, sujets groupés par état (À décider, En débat, Terminés repliés). Le bouton **Ajouter** y propose « Un sujet ».

### 2.4 Sujet : `maquettes/03-sujet-debat.html`

C'est le plus gros changement. `SujetScreen` (1 047 mots, 30 boutons, 12 tuiles) passe d'une colonne de sections à :

1. **En-tête fixe** : titre, ligne d'étape (« Étape 3 sur 5 · Débat · encore 5 jours ») avec « ? », frise.
2. **Un bloc d'action unique** selon l'étape (`stage_sections.dart` fournit déjà un bloc par étape ; on n'en garde qu'un en tête, les autres vont dans l'onglet **Résumé**). En débat : l'avis Pour / Contre / Sans avis (`interest_sections.dart`).
3. **`TabBar`** : Résumé, Débat, Questions, Problèmes, Choix (défilante, `isScrollable: true`, compteurs lus dans l'étiquette sémantique). `balance_section.dart` et `argument_card.dart` vont dans l'onglet Débat ; `discussion_sections.dart` se découpe en Questions, Problèmes, Choix.
4. **Plus de formulaires intégrés** : `inline_text_form.dart`, `title_detail_form.dart` et `reply_form.dart` ne sont plus déployés dans la page ; les réponses restent dans l'écran de détail de l'élément.
5. **Bouton Ajouter** (FAB « Ajouter », ex « Participer ») : ouvre la feuille de la section 3.
6. Le menu **⋯** (`admin_actions.dart` : valider, clore le débat, valider un point d'accord...) remplace les boutons d'administration visibles dans la page.

### 2.5 Vote final : `maquettes/04-vote-final.html`

`VoteFinalScreen` (`vote_final_screen.dart`, 163 mots) garde sa mécanique (vote secret, dépouillement, aucune valeur conservée). Changements : ligne d'état (« Se termine demain à 18 h », puce « Vote secret ») à la place de trois paragraphes ; explications dans un « ? » ; choix en trois `RadioListTile` larges (48 dp) ; commentaire replié (« Ajouter un commentaire (facultatif) ») ; un seul `FilledButton` « Voter » ; jauge de participation avec son texte. L'écran est accessible directement depuis une carte « À faire » (`context.push('/sujets/:id/vote-final')`), sans passer par `SujetScreen`.

### 2.6 Ajout d'une raison d'être : `maquettes/05-ajout-raison.html`

`ArgumentFormScreen` (`argument_form_screen.dart`, route `/sujets/:id/raison/:camp`) est **remplacé par une page de la feuille d'ajout** (section 3) : bascule Pour / Contre (`SegmentedButton`), un champ (200 caractères), suggestion de contribution proche (prévue par `doc/interface-page-sujet.md` §5.7 ; sa présence dans le code mobile actuel n'a pas été vérifiée), détail replié, case « Publier sans mon nom » si le groupe est en mode mixte, un `FilledButton` « Publier ». Le champ est le seul obligatoire.

### 2.7 Annonce, événement, sondage : `maquettes/06-annonce-evenement.html`

**Nouveaux écrans** (absents aujourd'hui, tâches 7 et 10) : un écran de création court à bascule Annonce / Événement avec 4 champs visibles, « Plus d'options » avec valeurs par défaut écrites ; les options avancées de la version web (programmation, récurrence, invités extérieurs, mode de réponse d'un sondage) restent **sur le web**, dit en une ligne (« Autres réglages sur le site »).

## 3. Feuille « Ajouter » (composant partagé)

- Implémentation : `showModalBottomSheet` (déjà utilisé dans `admin_actions.dart` et `argument_sheets.dart`), `isScrollControlled: true`, poignée, titre « Que voulez-vous ajouter ? », fermeture par bouton et geste.
- Contenu selon le contexte et le rôle :

| Contexte | Lignes proposées |
|---|---|
| Sujet, étape Débat | Une raison pour, Une raison contre, Une question, Un problème, Un choix |
| Onglet Questions / Problèmes / Choix | Direct : le formulaire du type, sans choix intermédiaire |
| Groupe ou projet, administrateur / modérateur | Un sujet, Une annonce, Un événement, Un sondage, Un projet |
| Groupe ou projet, membre | Un sujet (et, pour les événements, « Proposer un événement ») |
| Liste de groupes | Un groupe, Rejoindre un groupe |

- Les formulaires s'ouvrent **en page plein écran** au-dessus de la feuille (clavier ouvert, meilleure lisibilité), avec `AppBar` à croix « Fermer sans publier ». Le texte saisi est conservé le temps de l'écran (règle de `doc/interface-page-sujet.md` §14 : pas de mode hors ligne) ; une création n'est jamais renvoyée sans vérification préalable (même règle ; le flux de soumission actuel est dans `debate/submit_flow.dart`).
- Les écrans actuels `ChoixFormScreen`, `QuestionFormScreen`, `ProblemeFormScreen`, `ArgumentFormScreen` sont fusionnés en un `ComposerScreen` à type paramétré (réutilise `debate_fields.dart` et `title_detail_form.dart`).

## 4. Écrans conservés avec cure de texte

`LoginScreen`, `ProfileScreen`, `JoinGroupScreen` (128 mots), `NotificationsScreen`, `PreferencesScreen`, `EventDetailScreen` (196 mots, 7 boutons : réponse en un `SegmentedButton` Je viens / Peut-être / Non), `PollDetailScreen`, `AnnouncementDetailScreen`, `ChoixScreen` (233 mots), `QuestionScreen`, `ProblemeScreen`, `CompteRenduScreen`, `PointsAccordScreen` : même rôle, mêmes routes ; application du barème (4 mots par libellé, 1 aide de 15 mots, le reste derrière « ? »).

## 5. Ce que le mobile délègue au web (dit honnêtement)

Affiché dans « Plus » et dans les écrans concernés comme « À faire sur le site », avec un lien qui ouvre le navigateur : paramètres avancés du groupe (anonymat, seuils, noms), rôles et transfert d'administration, journal de modération et sanctions, désignation des responsables d'une réalisation, export et suppression de compte, e-mail, appareils, liens publics et invités extérieurs. Détail et phasage proposé : `architecture.md`, section 5 et question Q6.

**Nouveau sur le mobile** (parité visée) : création de groupe, invitation par la feuille de partage du système, demandes d'adhésion (2 boutons), création courte d'annonce, d'événement, de sondage, prise de tâche (« Je peux aider »), traitement court d'un signalement, aide courte.

## 6. Accessibilité (inchangée)

Cibles 48 dp ; `Semantics` sur chaque carte, onglet et feuille (la feuille est `scopesRoute`, le focus va au premier champ puis revient sur « Ajouter ») ; taille de texte du système sans plafond (les cartes s'agrandissent, la bande d'onglets défile) ; contrastes des jetons du design system ; `MediaQuery.disableAnimations` respecté ; toute action à geste a un bouton ; l'onglet actif est signalé par plusieurs indices (gras, trait, état sémantique), jamais par la couleur seule ; l'aide « ? » masquée reste lisible par `Semantics(hint:)`.

## 7. Estimation du travail (indicative, pour décider du phasage)

| Lot | Contenu | Poids |
|---|---|---|
| A. Socle | Jetons et thème, barre d'onglets, feuille Ajouter, composants (carte, « ? », état vide) | moyen |
| B. Suivre et voter | À faire, Groupes, Alertes, Plus, vote final allégé | moyen |
| C. Débattre | Sujet à onglets, `ComposerScreen`, détails inchangés | gros |
| D. Animer | Création annonce, événement, sondage, groupe ; invitation ; demandes | moyen à gros |
| E. Réalisation et modération courte | Tâches « Je peux aider », signalements | moyen |

Ordre conseillé : A, B, C, puis D et E (question Q6).
