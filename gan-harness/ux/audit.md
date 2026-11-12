# Audit UX de Laccord (phase 0, état des lieux)

Lecture seule, 2026-11-03/04. Aucune solution détaillée ici : constats, chiffres, preuves. Les chiffres viennent de scripts Node décrits dans `inventaire.md` (méthode et limites : ce sont des **bornes hautes**, toutes les branches conditionnelles d'une page étant additionnées). Les mesures sur écran réel (mots et actions effectivement visibles) sont dans la section 9 si les captures ont pu être faites.

## 1. Chiffres clés

| Mesure | Valeur |
|---|---|
| Pages web (`+page.svelte`) | 67 (+ 12 routes serveur sans interface) |
| Écrans mobile (routes `go_router`) | 28 (+ démarrage, 404) |
| Mots d'interface web, toutes pages (borne haute) | 9 249 ; moyenne 138 mots par page ; 13 pages à 200 mots ou plus |
| Mots d'interface mobile (borne haute) | 3 569 ; moyenne 127 mots par écran |
| Part des mots situés dans des éléments d'aide/explication (classes `hint`, `lead`, `note`, `muted`...) web | 3 368 sur 9 249, soit 36 % |
| Occurrences de la classe `hint` dans le code web | 157 (286 si on compte `hint-inline`, `required-hint`, `optional-hint`, `choice-hint`) |
| Mentions « obligatoire » / « facultatif » dans les gabarits web | 92 / 34 |
| Boutons / liens / champs, web (toutes branches) | 198 / 235 / 209 |
| Fonctions web sans équivalent mobile | 8 familles (voir `inventaire.md`) |

## 2. Écrans les plus chargés (top 15)

### 2.1 Par mots (web, borne haute)

| # | Route | Mots | dont aide | Actions (boutons + liens + champs) |
|---|---|---|---|---|
| 1 | `/sujets/[sujetId]` | 733 | 208 | 74 |
| 2 | `/groupes/[id]/parametres` | 452 | 245 | 24 |
| 3 | `/groupes/[id]/sondages/[pollId]` | 385 | 121 | 18 |
| 4 | `/groupes/[id]/evenements/[eventId]` | 336 | 185 | 22 |
| 5 | `/groupes/[id]/evenements/[eventId]/invites` | 294 | 172 | 11 |
| 6 | `/groupes/[id]/sondages/nouveau` | 293 | 234 | 19 |
| 7 | `/sujets/[sujetId]/vote-final` | 264 | 154 | 13 |
| 8 | `/parametres/donnees/suppression` | 262 | 21 | 6 |
| 9 | `/i/[token]` (accès extérieur) | 250 | 43 | 7 |
| 10 | `/groupes/[id]/evenements/nouveau` | 249 | 197 | 17 |
| 11 | `/groupes/[id]/evenements/[eventId]/modifier` | 246 | 191 | 17 |
| 12 | `/sujets/[sujetId]/choix/[choixId]` | 207 | 75 | 21 |
| 13 | `/parametres/donnees` | 205 | 62 | 4 |
| 14 | `/groupes/[id]/moderation` | 197 | 44 | 19 |
| 15 | `/groupes/[id]` (tableau du groupe) | 178 | 32 | 25 |

### 2.2 Par actions visibles (web, borne haute)

| # | Route | Boutons | Liens | Champs | Total |
|---|---|---|---|---|---|
| 1 | `/sujets/[sujetId]` | 30 | 21 | 23 | 74 |
| 2 | `/projets/[projectId]` | 4 | 22 | 1 | 27 |
| 3 | `/groupes/[id]` | 5 | 19 | 1 | 25 |
| 4 | `/groupes/[id]/parametres` | 5 | 8 | 11 | 24 |
| 5 | `/sujets/[sujetId]/realisation/[tacheId]` | 12 | 2 | 9 | 23 |
| 6 | `/groupes/[id]/evenements/[eventId]` | 8 | 11 | 3 | 22 |
| 7 | `/sujets/[sujetId]/compte-rendu` | 9 | 6 | 7 | 22 |
| 8 | `/sujets/[sujetId]/problemes/[problemeId]` | 8 | 6 | 8 | 22 |
| 9 | `/sujets/[sujetId]/choix/[choixId]` | 9 | 4 | 8 | 21 |
| 10 | `/groupes/[id]/agenda` | 1 | 16 | 2 | 19 |
| 11 | `/groupes/[id]/moderation` | 6 | 4 | 9 | 19 |
| 12 | `/groupes/[id]/sondages/nouveau` | 5 | 1 | 13 | 19 |
| 13 | `/groupes/[id]/sondages/[pollId]` | 5 | 9 | 4 | 18 |
| 14 | `/groupes/[id]/evenements/[eventId]/modifier` | 1 | 1 | 15 | 17 |
| 15 | `/groupes/[id]/evenements/nouveau` | 1 | 1 | 15 | 17 |

### 2.3 Mobile (mots par écran, borne haute, avec fichiers partagés du débat)

`SujetScreen` 1 047 mots (30 boutons, 12 tuiles, 1 champ), `ChoixScreen` 233, `EventDetailScreen` 196, `ProblemeScreen` 188, `QuestionScreen` 164, `VoteFinalScreen` 163, `PollDetailScreen` 136, `ArgumentFormScreen` 136, `JoinGroupScreen` 128, `GroupScreen` 120. Par fichier, hors partage : `choix_screens` 339, `event_screens` 261, `group_screens` 250, `probleme_screens` 248, `question_screens` 221, `stage_sections` 219.

Constat : la même page (`/sujets/[sujetId]`, `SujetScreen`) est la plus chargée sur les deux plateformes, d'un facteur 3 à 5 sur le deuxième écran.

## 3. Répétitions de texte

- **Quasi pas de phrases identiques** (7 phrases de 6 mots ou plus partagées par 2 fichiers web ou plus, 4 côté mobile : « Ce sujet est introuvable, ou vous n'y avez pas accès » x4, « Donnez votre avis pour voir la répartition des avis du groupe », etc.). Le problème n'est donc pas la copie littérale, c'est la **répétition de motifs d'explication** : chaque action reçoit sa phrase d'aide propre (157 `hint`).
- Motif « qui peut faire quoi » dit en toutes lettres : « administrateur » apparaît 93 fois et « modérateur » 29 fois dans les gabarits web (messages de rôle, états vides, 403).
- Motif « anonymat » : 104 occurrences du radical « anonym » (paramètres de groupe, sujet, sondage, vote final, argument).
- Motif « obligatoire / facultatif » : 126 mentions sur les formulaires, en plus de `required-hint` (55) et `optional-hint` (26).
- Motif « Retour / Revenir » : 53 ; « Aucun / Aucune » (états vides explicatifs) : 96 ; texte réservé aux lecteurs d'écran (`sr-only`, `visually-hidden`) : 42 (bon point, mais il double parfois l'étiquette visible).
- Les formulaires de création portent surtout de l'aide : nouveau sondage 234 mots d'aide sur 293 (80 %), nouvel événement 197/249 (79 %), modification d'événement 191/246 (78 %), publier une annonce 95/161 (59 %).
- La page « Paramètres du groupe » (admin) contient 245 mots d'aide sur 452, soit 54 %, répartis sur 9 sections empilées.

## 4. Patterns d'empilement (sections superposées)

1. **Page de sujet web** : 19 `<section>` dans un seul fichier de 974 lignes ; chaque état du sujet (proposé, vote d'intérêt, débat, relecture, vote final, validé, réalisation, terminé...) active un bloc différent, mais le **débat** empile à lui seul avis, balance pour/contre (deux colonnes d'arguments avec réponses, réactions, précisions, signalement), questions, points d'accord, problèmes, choix, clôture de débat. 74 actions statiques, 24 formulaires, 19 titres h2.
2. **Page de groupe web** : étapes du créateur, « À la une » (annonces, prochain événement, sondage), raccourcis, puis onglets (projets / clos / participants). L'onglet réduit déjà l'empilement ; il reste 25 actions et jusqu'à 6 h2.
3. **Page de projet** (`/projets/[id]`) : bilan, à faire pour vous, annonces du projet, événements du projet, sondages du projet, sujets répartis par état : 22 liens, 6 h2, 3 `<details>`. Chaque rubrique répète son propre « tout voir » et son propre « créer ».
4. **Paramètres du groupe (admin)** : 9 h2 (notifications, sanctions, journal, confidentialité, noms, modération, annonces, sondages, zone sensible, quitter) sur une seule page, 5 formulaires distincts, 5 boutons « Enregistrer ... » différents.
5. **Fiche événement** : 5 h2 et 6 formulaires (réponse, retrait, décision, gestion, annulation) ; 336 mots, dont 185 d'aide.
6. **Fiche sondage** : 7 h2 (mode, noms, débat, événement, gestion...), 385 mots.
7. **Mobile** : `GroupScreen` empile à la une, liens (annonces, agenda, sondages), onglets, contenu ; `SujetScreen` 30 boutons. Même architecture « une longue liste défilante » ; pas de barre d'onglets inférieure ni de navigation par domaine.
8. **Absence de navigation par domaine** : sur le web, la barre haute ne porte que « Mes groupes », cloche, avatar, déconnexion (le pied de page répète Mes groupes et Notifications). Annonces, agenda et sondages ne sont accessibles qu'à l'intérieur d'un groupe via des liens de la page de groupe, puis redescendent dans chaque projet sous forme de rubriques « du projet ».

## 5. Incohérences web et mobile

| Sujet | Web | Mobile |
|---|---|---|
| Navigation | Barre haute + fil d'Ariane (4 fichiers) | Pile `go_router`, barre d'application avec cloche, pas de fil d'Ariane |
| Création annonce / événement / sondage | Oui (formulaires de 11, 15 et 13 champs) | Non : lecture et réponse seulement |
| Invitations, adhésions, rôles, modération, paramètres de groupe | Oui | Non (paramètres de groupe : notifications + quitter) |
| Réalisation (responsables, tâches, créneaux) | 2 pages | Aucun écran |
| Compte : affichage, appareils, données, e-mail, suppression | 8 sections de paramètres | Une seule page de préférences de notification |
| Aide, découverte guidée, À propos | Page Aide (FAQ, contact), `DiscoveryTip` x5 pages | Aucun |
| Étapes du créateur (« Prochaines étapes ») | Oui | Non |
| Déconnexion | Bouton texte dans la barre haute | Icône avec infobulle dans l'accueil et dans les paramètres de groupe (« Déconnexion » deux fois) |
| Vocabulaire des raisons | « Donner une raison d'être pour/contre » (2 fichiers) | « raison » 15 fichiers : la formulation est plus courante sur mobile |
| Actions « Épingler / monter / descendre » | Menu d'actions par groupe | 1 fichier ; fonctions à vérifier |

Le mobile n'est donc pas une version réduite cohérente : il couvre « suivre et participer » mais pas « construire et administrer » ; les animateurs doivent passer par le web.

## 6. Parcours : nombre d'interactions pour les 8 tâches clés

Méthode : lecture du code des pages et des liens (aucune hypothèse de raccourci non codé). Point de départ : arrivée sur la liste « Mes groupes » (`/groupes`). « Interactions » = clics/appuis + validations de formulaire, saisies exclues ; « pages » = pages chargées. Le chemin court par notification est donné quand il existe.

| Tâche | Web : chemin | Interactions / pages | Mobile |
|---|---|---|---|
| 1. Voir ce qui demande ma décision | `/groupes` (pastille numérique par groupe) -> groupe -> carte du projet (ligne d'action) -> « À faire pour vous » (bouton principal + `<details>` « + N autres actions ») | 3 clics / 4 pages pour atteindre la première action ; **aucune vue transversale « à décider »** : la pastille donne un nombre par groupe, pas la liste | Même chemin (accueil -> groupe -> projet -> sujet) |
| 2. Voter à un vote final | `/groupes` -> groupe -> projet -> « À faire » -> `/sujets/[id]` (section « Vote final en cours ») -> lien « Voter / consulter la participation » -> `/vote-final` : bouton radio Pour/Contre/Abstention (+ commentaire facultatif) -> « Voter » | **6 interactions / 5 pages** ; par notification : cloche -> notification -> (sujet ->) vote-final : 4 à 5 | Même profondeur ; l'écran de vote compte 163 mots |
| 3. Donner un avis / un argument | Jusqu'au sujet : 3 clics. Avis : bouton Pour/Contre/Sans avis sur la page du sujet (1). Argument : formulaire « Donner une raison d'être pour/contre » dans la balance, texte + détail + case anonyme + envoi | Avis 4 interactions / 4 pages ; argument 5 à 6 | Avis sur la page du sujet ; argument via `/sujets/:id/raison/:camp` (écran dédié de 136 mots), soit une page de plus |
| 4. Proposer un sujet | Groupe -> projet -> « Proposer un sujet » -> titre + description -> « Proposer ce sujet » | 4 interactions / 4 pages | Idem (`SujetProposalScreen`) |
| 5. Créer un groupe | `/groupes` -> bouton « + » (CreateMenu) -> « Créer un groupe » -> nom -> « Créer le groupe » | 3 interactions / 2 pages (+ carte « Prochaines étapes » ensuite) | **Impossible sur mobile** |
| 6. Inviter | Groupe -> onglet Participants -> « Inviter des membres » -> « Générer un nouveau lien d'invitation » -> copier le lien (ou : groupe -> carte « Prochaines étapes » -> lien -> générer) | 4 interactions / 3 pages (3 par la carte) | **Impossible sur mobile** |
| 7. Publier une annonce | Groupe -> « Annonces » (ou « + ») -> « Publier » -> formulaire de 11 champs (titre, texte, niveau, projet, programmation, fin, confirmation de lecture...) -> envoi | 4 interactions / 3 pages ; 161 mots dont 95 d'aide | **Impossible sur mobile** |
| 8. S'inscrire à un événement | Groupe -> carte « prochain événement » de « À la une » (ou Agenda) -> fiche -> « Je viens » (EventResponseButtons) | 3 interactions / 3 pages ; la fiche compte 336 mots (borne haute) autour d'un seul bouton | Accueil -> groupe -> événement -> réponse (7 boutons dans l'écran de 196 mots) |

Constats sur les parcours : (a) la tâche la plus fréquente (voter, suivre) coûte 4 à 6 interactions parce que la décision est enfouie sous groupe -> projet -> sujet -> sous-page ; (b) la page intermédiaire du sujet ne sert que de relais vers `/vote-final` ; (c) trois tâches d'animation sont impossibles sur mobile.

## 7. Évaluation selon les 10 heuristiques de Nielsen (note sur 5)

| # | Heuristique | Note | Preuves |
|---|---|---|---|
| 1 | Visibilité de l'état du système | 4 | Pastilles d'actions attendues (`IndicatorBubble`), régions `role="status"` sur les actions, bandeau hors ligne, squelettes de chargement, badges d'état de sujet. Limite : l'état « à faire » n'est visible que par nombre sur la liste des groupes. |
| 2 | Correspondance avec le monde réel | 3 | Français courant, rôles dits en texte. Mais vocabulaire de méthode : « vote d'intérêt (Faut-il en discuter ?) », « points d'accord », « relecture », « raison d'être pour », « réalisation », « balance ». Il faut apprendre le processus. |
| 3 | Contrôle et liberté de l'utilisateur | 4 | Liens Annuler/Retour présents (28 « Annuler », 53 « Retour/Revenir »), retrait de contribution, annulation de demande, suppression de compte différée de 30 jours, pages de confirmation. Limite : confirmations par pages complètes. |
| 4 | Cohérence et standards | 3 | Composants récurrents (breadcrumb, CreateMenu, ActionMenu, badges) ; formulaires à structure stable. Écarts : libellés de validation variés (Valider / Accepter / Confirmer / Enregistrer ... ), écarts web/mobile (section 5), « Participants » vs `/membres`. |
| 5 | Prévention des erreurs | 4 | Pages de confirmation pour actions graves (rôle, transfert, clôture, suppression), boutons désactivés avec raison (`aria-describedby`), bannière lecture seule, gestion de course (message du perdant). |
| 6 | Reconnaissance plutôt que rappel | 3 | Fil d'Ariane et titres de section. Mais pour savoir ce qui attend une décision il faut se souvenir dans quel groupe puis quel projet chercher ; l'état du sujet n'est lisible qu'en ouvrant la page. |
| 7 | Flexibilité et efficacité | 2 | Pas de vue transversale « à décider », pas de recherche globale (seulement projets clos), pas de raccourcis ; épinglage et ordre des groupes présents ; la même profondeur pour l'usager occasionnel et le régulier. |
| 8 | Design esthétique et minimaliste | 2 | 36 % des mots d'interface sont de l'aide permanente ; 13 pages à 200 mots ou plus ; 74 actions sur la page de sujet ; 157+ textes `hint` ; empilement de sections (section 4). |
| 9 | Aide à reconnaître, diagnostiquer et corriger les erreurs | 4 | `field-error` (81) avec `role="alert"`, `FormErrorFocus` qui déplace le focus vers l'erreur, messages explicites (403 par rôle, message clair pour le perdant d'une course, 503 BUSY). |
| 10 | Aide et documentation | 3 | Page Aide (FAQ, contact), découverte guidée (`DiscoveryTip`, 5 pages), mais l'aide est surtout **intégrée en permanence** aux écrans au lieu d'être à la demande ; absente du mobile. |

Moyenne : 3,2 / 5. Les points faibles convergent vers le diagnostic de l'utilisateur : heuristiques 7 et 8.

## 8. Points à GARDER (ce qui marche)

- **Accessibilité structurelle** : lien d'évitement, fil d'Ariane, `aria-labelledby` sur chaque section, titres hiérarchisés, `aria-pressed` sur les boutons de réaction, contexte `sr-only` dans les boutons répétés (« Accepter la demande de X »), régions de statut persistantes, focus déplacé sur l'erreur, cibles de 44 px (`min-height: 44px` dans les composants), `Semantics` côté Flutter. À préserver tel quel (RGAA/WCAG AA).
- **Modèle d'information** : groupe -> projet -> sujet, rôles lisibles en texte, états de sujet explicites ; le cadre « Pour / Contre / Questions / Problèmes / Choix » structure bien le débat.
- **Onglets du groupe** (projets / clos / participants) : déjà un pas vers un affichage par vue.
- **Projet : action principale** (`bouton big` + `<details>` « + N autres actions ») : bon patron « une action d'abord ».
- **Pastille d'actions attendues** sur la liste des groupes : bon point d'entrée, à prolonger.
- **Messages d'erreur et de course** soignés ; confirmations sur les actions graves ; suppression différée de compte.
- **Mode de lecture seule / suspension** expliqué clairement ; états vides qui disent quoi faire.
- **Cohérence des pages publiques** (accès extérieur) : chrome minimal, peu d'actions (6 boutons sur 8 pages).
- **Palette par préférence, thème, taille du texte** (page Affichage) : réponse concrète aux 200 %.

## 9. Mesures sur écran réel (Chrome headless, 24 captures)

Environnement : copie jetable de la base de dev (`laccord_copy_ux0`, migrations en retard appliquées sur la copie seulement), API 3231, web 3230, MAIL_DRIVER=console, secrets bidons, utilisateurs `@example.test`. Jeu de données créé par l'API : groupe « Amis de Montclair » (1 administrateur, 3 membres), 3 projets, 6 sujets à divers états (débat avec 3 raisons, 1 question, 1 problème, 1 choix ; vote d'intérêt ; vote final ouvert ; en attente), 2 annonces, 2 événements, 2 sondages. Captures dans `captures/NN-nom-375.png` et `-1280.png`. Mesure faite dans le navigateur sur la zone `<main>` : mots du texte réellement rendu (le jeu de données compte), éléments cliquables visibles.

| Capture | Mots visibles (zone principale) | Actions visibles | boutons / liens / champs | h2 | Cibles < 44 px (375) | Hauteur de page à 375 px |
|---|---|---|---|---|---|---|
| 01-connexion | 44 | 2 | 1 / 0 / 1 | 0 | 0 | 800 px |
| 02-mes-groupes | 29 | 4 | 1 / 3 / 0 | 0 | 0 | 800 px |
| 03-groupe | 96 | 17 | 1 / 16 / 0 | 2 | 0 | 1531 px |
| 04-projet | 132 | 13 | 2 / 10 / 0 | 5 | 1 | 1815 px |
| 05-sujet-debat | 304 | 52 | 21 / 9 / 19 | 5 | 8 | 4191 px |
| 06-sujet-vote-final-relais | 96 | 8 | 2 / 6 / 0 | 1 | 0 | 1239 px |
| 07-vote-final | 93 | 12 | 3 / 5 / 4 | 1 | 3 | 1373 px |
| 08-annonces | 98 | 10 | 1 / 6 / 3 | 1 | 0 | 1298 px |
| 09-evenement | 106 | 12 | 3 / 8 / 1 | 2 | 2 | 1515 px |
| 10-sondage | 229 | 9 | 1 / 5 / 3 | 3 | 4 | 1796 px |
| 11-parametres-groupe-admin | 404 | 25 | 5 / 9 / 11 | 9 | 5 | 4105 px |
| 12-annonce-nouvelle-admin | 162 | 18 | 1 / 4 / 13 | 0 | 8 | 2027 px |

Lecture :
- **Le contenu visible est nettement inférieur aux bornes hautes du code** (sujet : 304 mots visibles contre 733 ; paramètres du groupe : 404 contre 452). Le sujet en débat reste néanmoins la page la plus lourde : **52 actions visibles (21 boutons, 19 champs, 9 liens)** et **4 191 px de haut à 375 px**, soit plus de cinq écrans de téléphone.
- **Empilement observé sur le sujet en débat** : avis, balance pour/contre, puis quatre formulaires de création ouverts en permanence (raison pour ou contre, question, problème, choix à 4 champs d'option), chacun avec libellés « (obligatoire) / (facultatif) » et exemple en placeholder. « Débattre » et « construire » sont au même niveau visuel que la lecture.
- **Encarts d'aide permanents** (`DiscoveryTip`, pastille « ? » et bouton « Compris ») : deux au-dessus du sujet et de l'avis ; sur le vote final, un encart « Votre vote est secret » double le paragraphe suivant, puis un avertissement de représentativité : trois blocs de texte avant les trois boutons radio.
- **Surface utile à 375 px** : sur le vote final, la barre haute (marque, « Mes groupes », cloche, avatar, « Se déconnecter » sur une ligne séparée) et le fil d'Ariane sur 3 lignes occupent environ 350 px sur 800 avant le titre ; même tête sur toutes les pages.
- **À 1280 px la mise en page reste une colonne d'environ 720 px** (marges latérales vides) : pas d'usage du grand écran (liste et détail côte à côte) alors que les pages sont longues (3 454 px pour le sujet).
- **Cibles de moins de 44 px** (hauteur ou largeur) : 8 sur le sujet, 8 sur le formulaire d'annonce, 5 sur les paramètres du groupe, 4 sur le sondage, 3 sur le vote final, 2 sur la fiche événement, 1 sur le projet. Ce compte inclut des liens en ligne dans du texte (exemptés par WCAG 2.2 SC 2.5.8) et des cases ou radios dont l'étiquette est plus grande : les vrais écarts restent à qualifier. Aucun défilement horizontal à 375 px.
- **Coquille relevée** : « 1 personne ont déjà voté » (accord) sur le vote final.
- **Liste des groupes** (29 mots, 4 actions) : très épurée ; la ligne d'info d'un groupe ne cite qu'une seule échéance (« Sondage : répondez... ») avec une pastille « ! 3 ».

## 10. Limites de ce que ce rapport mesure

- Les mots et actions sont des **bornes hautes** (toutes les branches conditionnelles comptées) ; ce qui est visible varie avec le rôle et l'état.
- Les textes construits en TypeScript (`sujetLabels.ts`, `roles.ts`, `events.ts`...) ne sont pas dans les comptes de mots de gabarit, hormis la colonne « script » de l'inventaire (estimation).
- Le contenu produit par les utilisateurs n'est pas compté.
- Aucun test avec des personnes réelles ni mesure de temps : les nombres d'étapes sont lus dans le code, pas observés.
- Les contrastes, tailles de cibles et comportement à 200 % n'ont pas été remesurés (les documents `doc/accessibilite-rgaa.md` et `doc/charte-graphique.md` les fixent ; la présente phase ne les a pas rejoués).
- Les captures ne couvrent que le web (12 écrans) ; le rendu mobile Flutter n'a pas été exécuté (aucun émulateur) : l'analyse du mobile est faite sur le code.
