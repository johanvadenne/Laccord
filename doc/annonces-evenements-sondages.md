# Annonces, événements et sondages rapides

*Version 0.3 — 3 octobre 2026 — document de travail*

Ces trois fonctionnalités servent la **vie quotidienne du groupe**, là où le débat sert les décisions importantes. Elles donnent aux membres une raison d'ouvrir l'application régulièrement, même sans débat en cours. Elles sont communes au web (SvelteKit) et au mobile (Flutter).

---

## 1. Principes

1. **Rattachement au groupe ou à un projet** : une annonce, un événement ou un sondage concerne soit tout le groupe, soit un projet précis.
2. **Informer sans encombrer** : niveaux d'importance, dates de fin et archivage automatique gardent les écrans lisibles.
3. **De l'information à l'action** : un événement mène aux tâches, un sondage de dates mène à un événement, un sondage contesté mène au débat.
4. **Un sondage n'est pas un vote** : le sondage est indicatif ; les décisions engageantes passent par le processus de débat.

---

## 2. Rattachement et affichage

| Rattachement | Exemples | Où il s'affiche |
| --- | --- | --- |
| Groupe | « Coupure d'eau jeudi matin », « Repas des anciens », « Mairie fermée lundi » | Bloc « À la une » de la page du groupe, agenda, liste des annonces |
| Projet | « Réunion publique sur le lac », « Journée nettoyage du lac » | Page projet (lignes annonce et événement, sections de sujets), et aussi dans « À la une », l'agenda et la liste des annonces du groupe |

- R-1000 : à la création, l'auteur choisit le rattachement : « Tout le groupe » ou un projet.
- R-1001 : les règles d'accès s'appliquent : un élément rattaché à un projet à accès restreint n'est visible que par les membres ayant accès à ce projet, y compris dans « À la une » et l'agenda.
- R-1002 : un élément rattaché au groupe peut lui aussi être limité à certains sous-groupes ou membres.

### 2.1 Bloc « À la une » (page du groupe)

```
┌─────────────────────────────────┐
│ (←)   [Logo] Village de Saint-X (⚙)│
├─────────────────────────────────┤
│ À LA UNE                         │
│ 🔴 Coupure d'eau jeudi 8 h-12 h   │
│ 📅 Repas des anciens · 15 nov.    │
│ 📊 Quelle date pour le nettoyage ?│
│ [Toutes les annonces] [Agenda]   │
├─────────────────────────────────┤
│  Projets  │ Projets clos │ Participants │
```

| Ligne | Contenu |
| --- | --- |
| 📢 / 🟠 / 🔴 Annonce | L'annonce en cours la plus importante (urgente, puis épinglée, puis importante, puis la plus récente) |
| 📅 Événement | Le prochain événement |
| 📊 Sondage | Le sondage en cours auquel l'utilisateur n'a pas encore répondu, sinon le plus récent |

- R-1010 : le bloc est placé au-dessus des onglets de la page du groupe.
- R-1011 : chaque ligne n'apparaît que si un élément existe ; le bloc entier disparaît s'il est vide.
- R-1012 : les liens « Toutes les annonces » et « Agenda » sont toujours affichés.

---

## 3. Annonces

### 3.1 Contenu

| Champ | Obligatoire |
| --- | --- |
| Titre | Oui |
| Texte | Oui |
| Niveau d'importance | Oui (Information par défaut) |
| Rattachement (groupe ou projet) | Oui |
| Image ou pièce jointe | Non |
| Date de fin | Non (proposée par défaut, voir 3.3) |
| Date de publication programmée | Non |
| Demander une confirmation de lecture | Non |

### 3.2 Niveaux d'importance

| Niveau | Icône | Exemple | Notification |
| --- | --- | --- | --- |
| Information | 📢 | « Le marché est déplacé place de l'église » | Selon les réglages du membre |
| Important | 🟠 | « Réunion publique sur le lac jeudi » | Notification push |
| Urgent | 🔴 | « Alerte orages, ne pas circuler près de la rivière » | Notification push, même si le membre a réduit ses notifications |

- R-1020 : par défaut, seuls les administrateurs peuvent publier une annonce urgente. Un paramètre du groupe permet d'autoriser aussi les modérateurs.
- R-1021 : avant publication d'une annonce urgente, une confirmation s'affiche : « Cette annonce sera envoyée à tous, même à ceux qui ont réduit leurs notifications. »
- R-1022 : les paramètres du groupe affichent le nombre d'annonces urgentes envoyées sur les 30 derniers jours.
- R-1023 : les niveaux sont distingués par une icône et un libellé, pas seulement par la couleur.

### 3.3 Date de fin et archivage

- R-1030 : une date de fin est proposée par défaut à la création (proposition : 14 jours), modifiable ou supprimable.
- R-1031 : après sa date de fin, l'annonce quitte le bloc « À la une » et la page projet, et rejoint les archives (consultables dans « Toutes les annonces »).
- R-1032 : une annonce épinglée reste affichée jusqu'à sa date de fin ou jusqu'à ce qu'elle soit désépinglée.

### 3.4 Programmation

- R-1035 : une annonce peut être programmée pour une date et une heure de publication ; elle n'est visible que par son auteur et les administrateurs avant cette date, avec la mention « Programmée pour le *date* ».

### 3.5 Lecture

- R-1040 : par défaut, les administrateurs et modérateurs voient un compteur « Vu par X personnes ».
- R-1041 : l'auteur peut demander une **confirmation de lecture** : un bouton « J'ai lu » apparaît sous l'annonce, et l'auteur voit la liste des membres qui n'ont pas encore confirmé.
- R-1042 : une annonce avec confirmation de lecture compte comme **action attendue** pour les membres tant qu'ils n'ont pas confirmé.
- R-1043 : la confirmation de lecture est activée par défaut pour les annonces importantes et urgentes, et désactivée pour les informations ; ce comportement par défaut est paramétrable dans les paramètres du groupe.

### 3.6 Interactions

- R-1045 : les annonces ne peuvent pas être commentées (R-423).
- R-1046 : un bouton « J'ai une question » permet de poser une Question rattachée au projet de l'annonce, ou à un projet choisi pour une annonce de groupe ; elle suit la validation des sujets proposés par les membres (R-425).

### 3.7 Liste « Toutes les annonces »

- Annonces en cours, puis archives, de la plus récente à la plus ancienne.
- Filtre par projet et par niveau d'importance.
- Recherche par mot-clé.

---

## 4. Événements

### 4.1 Écran

```
┌─────────────────────────────────┐
│ (←) Journée nettoyage du lac (⋯) │
│ 📅 Samedi 19 oct. · 9 h-12 h      │
│ 📍 Parking du lac   [Itinéraire]  │
│ [ carte ]                        │
├─────────────────────────────────┤
│ Venez nettoyer les abords du lac │
│ avant l'hiver. Café offert !     │
├─────────────────────────────────┤
│ 23 participants · 7 places       │
│ [ Je viens ] [ Peut-être ] [ Non ]│
│ Nombre de personnes : [ 2 ]      │
├─────────────────────────────────┤
│ ON A BESOIN DE VOUS              │
│ 🙋 Bénévoles accueil · 1 place    │
│ 🧰 Gants · 5 paires manquantes    │
├─────────────────────────────────┤
│ [ Ajouter à mon agenda ]         │
└─────────────────────────────────┘
```

### 4.2 Contenu

| Champ | Obligatoire |
| --- | --- |
| Titre | Oui |
| Date et heure de début | Oui |
| Date et heure de fin | Non |
| Lieu (type Lieu des tâches : carte, adresse, itinéraire) | Non |
| Description | Non |
| Image | Non |
| Rattachement (groupe ou projet) | Oui |
| Catégorie | Non (Fête, Réunion, Chantier collectif, Sortie, Autre) |
| Inscription | Oui ou non (voir 4.3) |
| Visibilité des participants | Oui (voir 4.4) |

- R-1050 : le lieu réutilise le type « Lieu » des tâches typées (carte, adresse en texte, bouton « Itinéraire »).

### 4.3 Réponses et inscription

- R-1055 : les membres répondent « Je viens », « Peut-être » ou « Je ne viens pas », et indiquent le **nombre de personnes** (1 par défaut).
- R-1056 : l'organisateur peut activer : une limite de places, une date limite de réponse, une liste d'attente.
- R-1057 : quand une place se libère, la première personne de la liste d'attente est inscrite et notifiée.
- R-1058 : un événement avec date limite de réponse compte comme **action attendue** pour les membres qui n'ont pas répondu.
- R-1059 : la réponse est modifiable jusqu'au début de l'événement (ou jusqu'à la date limite si elle existe).

### 4.4 Visibilité des participants

À la création, l'organisateur choisit :

| Option | Ce que voient les membres | Ce que voient les organisateurs |
| --- | --- | --- |
| Liste visible par tous (par défaut pour Fête, Sortie, Chantier collectif) | Nombre et noms des participants | Nombre, noms et réponses détaillées |
| Nombre seulement (par défaut pour Réunion) | Nombre de participants | Nombre, noms et réponses détaillées |

### 4.5 « On a besoin de vous »

- R-1060 : un événement peut contenir des **tâches typées**, principalement de type Bénévoles et Matériel (fiche « Tâches typées »).
- R-1061 : ces tâches s'affichent dans un bloc « On a besoin de vous », avec les places ou éléments manquants.
- R-1062 : après avoir répondu « Je viens », le membre voit une invitation : « Vous pouvez aussi aider : *tâche* ».

### 4.6 Agenda et rappels

- R-1065 : le bouton « Ajouter à mon agenda » ajoute l'événement au calendrier du téléphone ou de l'ordinateur (fichier de calendrier standard).
- R-1066 : un rappel est envoyé la veille aux membres ayant répondu « Je viens » ou « Peut-être ».

### 4.7 Modification et annulation

- R-1070 : toute modification de date, d'heure ou de lieu est notifiée aux membres ayant répondu « Je viens » ou « Peut-être », avec ce qui a changé (« Nouvelle heure : 10 h »).
- R-1071 : un événement annulé reste visible avec la mention « Annulé » et le motif éventuel ; les participants sont notifiés.

### 4.8 Après l'événement

- R-1075 : les participants peuvent ajouter des photos à l'événement.
- R-1076 : pour un événement de catégorie Réunion, l'application propose à l'organisateur d'ajouter un compte rendu de réunion au journal du projet (fiche « Compte rendu », R-810).
- R-1077 : l'événement passé reste consultable dans l'agenda (section « Passés ») et dans la page projet.

### 4.9 Agenda du groupe

- Sur téléphone : liste chronologique, groupée par mois, avec les événements à venir en premier et un accès aux événements passés.
- Sur le web : vue liste et vue calendrier mensuel.
- Filtre par projet et par catégorie.
- R-1080 : l'agenda n'affiche que les événements auxquels l'utilisateur a accès.

### 4.10 Événements récurrents

Pour les événements qui se répètent : marché du samedi, permanence de la mairie, entraînement hebdomadaire.

| Réglage | Options |
| --- | --- |
| Fréquence | Chaque jour, chaque semaine (jours au choix), chaque mois (date fixe ou « le 1er samedi du mois »), chaque année |
| Fin de la série | Jamais, à une date, ou après un nombre d'occurrences |

- R-1081 : une modification peut porter sur **une seule occurrence** ou sur **toute la série à venir** ; l'application demande le choix à chaque modification.
- R-1082 : une occurrence peut être annulée seule (« Pas de marché le 25 décembre ») ; l'annulation est affichée dans l'agenda et notifiée aux membres concernés.
- R-1083 : si l'inscription est activée, les réponses se font occurrence par occurrence.
- R-1084 : pour éviter de surcharger les membres, un événement récurrent sans inscription ne génère **ni rappel ni notification à chaque occurrence** ; seules la création de la série, ses modifications et ses annulations sont notifiées.
- R-1085 : dans le bloc « À la une », un événement récurrent n'apparaît que s'il a été modifié ou annulé récemment, ou s'il demande une inscription ; il reste toujours visible dans l'agenda.
- R-1086 : dans l'agenda, chaque occurrence affiche une icône de répétition et la fréquence (« Chaque samedi »).

### 4.11 Événements proposés par les membres

- R-1087 : un membre peut proposer un événement depuis le bouton « + » ; l'événement passe en statut « En attente de validation », visible uniquement par son auteur, les administrateurs et les modérateurs.
- R-1088 : un administrateur ou un modérateur valide ou refuse la proposition ; un refus est accompagné d'un motif obligatoire, envoyé à l'auteur (comme pour les sujets, R-350 à R-353).
- R-1089 : une fois validé, l'événement est publié et le membre qui l'a proposé en devient l'organisateur.

---

## 5. Sondages rapides

### 5.1 Sondage indicatif, pas un vote

| | Sondage rapide | Vote d'un sujet |
| --- | --- | --- |
| Rôle | Prendre la température, régler une question pratique | Prendre une décision engageante |
| Débat préalable | Non | Oui |
| Nombre minimal de votants | Non (facultatif) | Oui |
| Règles verrouillées | Non | Oui |
| Mention affichée | « Sondage indicatif » | « Vote » |

- R-1090 : chaque sondage affiche la mention « Sondage indicatif » et une présentation visuellement distincte des votes (icône 📊, pas de frise).
- R-1091 : **passerelle vers le débat** : si, à la clôture, aucune réponse ne dépasse 60 % (proposition), l'application suggère à l'administrateur : « Ce sondage montre un désaccord. En faire un sujet de débat ? » Le sujet créé reprend la question et les réponses comme point de départ.

### 5.2 Formats

**Question à choix**

```
┌─────────────────────────────────┐
│ 📊 SONDAGE INDICATIF              │
│ Quel thème pour la fête ?        │
│ Se termine dans 2 jours          │
│ ○ Années 80                      │
│ ○ Médiéval                       │
│ ○ Western                        │
│          [ Répondre ]            │
└─────────────────────────────────┘
```

**Sondage de dates**

```
┌─────────────────────────────────┐
│ 📊 Quand organiser la réunion ?   │
│           Oui  Si besoin  Non    │
│ Mar. 14   (●)    ( )      ( )    │
│ Jeu. 16   ( )    (●)      ( )    │
│ Sam. 18   ( )    ( )      (●)    │
│          [ Répondre ]            │
└─────────────────────────────────┘
```

### 5.3 Réglages

| Réglage | Question à choix | Sondage de dates |
| --- | --- | --- |
| Durée | 3 jours par défaut | 3 jours par défaut |
| Réponses | Une seule par défaut, plusieurs possibles | Oui / Si besoin / Non pour chaque date |
| Visibilité des résultats | Après avoir répondu (défaut) ou à la fin | Après avoir répondu (défaut) ou à la fin |
| Anonymat | Anonyme par défaut | Nominatif par défaut |
| Nombre de réponses possibles | 2 à 10 | 2 à 10 dates ou créneaux |

- R-1095 : le mode d'anonymat est affiché aux répondants avant qu'ils répondent.
- R-1096 : la réponse est modifiable jusqu'à la clôture.
- R-1097 : un sondage non répondu compte comme **action attendue**.

### 5.4 Résultats

- R-1100 : les résultats suivent la fiche « Résultats » (barres, nombre de personnes, protection du secret pour les sondages anonymes).
- R-1101 : pour un sondage de dates, la meilleure date est mise en évidence (le plus de « Oui », puis le plus de « Si besoin »).
- R-1102 : depuis un sondage de dates terminé, un bouton « Créer l'événement » crée un événement avec la date retenue, rattaché au même groupe ou projet.

---

## 6. Accès des personnes extérieures

Certaines personnes ne sont pas membres du groupe : habitants qui n'utilisent pas l'application, visiteurs des villages voisins, futurs adhérents. Deux niveaux d'accès leur sont ouverts.

### 6.1 Lecture seule par lien public

- R-1120 : un administrateur ou un modérateur peut créer un **lien public en lecture seule** pour une annonce ou un événement (par exemple pour le site de la mairie, une affiche avec QR code, un message).
- R-1121 : la page publique affiche uniquement les informations de l'élément (titre, texte, date, lieu, image) ; **aucun nom de membre** n'y apparaît, et le nombre de participants n'est affiché que si l'organisateur l'autorise.
- R-1122 : la page publique ne permet aucune interaction (ni réponse, ni inscription, ni vote).
- R-1123 : la page publique propose un bouton « Rejoindre le groupe dans l'application », qui mène au parcours d'inscription et de demande d'adhésion.
- R-1124 : le lien public peut être désactivé à tout moment et recevoir une date d'expiration ; ces actions sont inscrites dans l'historique.

### 6.2 Participation par invitation personnelle

Pour qu'une personne extérieure puisse **participer** (répondre à un événement, répondre à un sondage), un administrateur ou un modérateur lui envoie une invitation personnelle.

| Canal | Disponibilité |
| --- | --- |
| E-mail | V1 |
| SMS | V2 |

**Parcours**

1. L'administrateur ou le modérateur saisit une ou plusieurs adresses e-mail depuis l'événement ou le sondage (« Inviter des personnes extérieures »).
2. Chaque personne reçoit un e-mail contenant un **lien personnel unique** (jeton généré pour elle seule).
3. Le lien ouvre une page simple, sans création de compte : la personne indique son nom (et le nombre de personnes pour un événement), puis répond.

**Règles**

- R-1130 : chaque jeton est **unique et lié à une seule personne et à un seul élément** : une invitation = une réponse, ce qui évite les doublons.
- R-1131 : la personne peut modifier sa réponse avec le même lien, jusqu'à la clôture du sondage ou le début de l'événement.
- R-1132 : le jeton expire à la clôture du sondage ou à la fin de l'événement ; il est stocké chiffré (haché) en base.
- R-1133 : pour un sondage anonyme, le jeton garantit qu'une seule réponse est donnée, mais la réponse n'est jamais reliée à l'identité de la personne.
- R-1134 : les réponses des personnes invitées sont signalées aux organisateurs par la mention « Invité extérieur » ; les résultats publics ne les distinguent pas.
- R-1135 : l'e-mail d'invitation indique qui envoie l'invitation, à quoi servent les données et comment les faire supprimer.
- R-1136 : les données d'une personne invitée (nom, adresse e-mail, réponse nominative) sont supprimées automatiquement 30 jours après la fin de l'élément (proposition), sauf les totaux anonymes.
- R-1137 : une même adresse e-mail ne peut recevoir qu'une invitation par élément ; une nouvelle invitation invalide la précédente.

### 6.3 Participation sans invitation

- R-1140 : une personne arrivée par un lien public qui souhaite participer doit **créer un compte et demander l'adhésion au groupe** ; la participation n'est possible qu'après l'approbation d'un administrateur ou d'un modérateur.

---

## 7. Création et droits

| Élément | Administrateur | Modérateur | Membre |
| --- | :---: | :---: | :---: |
| Annonce (information, importante) | ✅ | ✅ | ❌ |
| Annonce urgente | ✅ | Si autorisé (R-1020) | ❌ |
| Événement | ✅ | ✅ | Proposition soumise à validation (R-1087) |
| Sondage rapide | ✅ | ✅ | ❌ |

- R-1110 : la création passe par le bouton « + » de la page du groupe (rattachement au choix) ou de la page projet (rattachement au projet).
- R-1111 : le créateur d'un événement en est l'organisateur ; il peut désigner des co-organisateurs.

---

## 8. Paramètres du groupe liés

| Paramètre | Valeur par défaut |
| --- | --- |
| Les modérateurs peuvent publier des annonces urgentes | Non |
| Confirmation de lecture par défaut | Activée pour Important et Urgent, désactivée pour Information |
| Date de fin par défaut des annonces | 14 jours |
| Durée par défaut des sondages | 3 jours |
| Seuil de suggestion de débat après un sondage | 60 % |

---

## 9. Accessibilité

- Le niveau d'importance d'une annonce est annoncé en premier : « Annonce urgente : … ».
- La carte d'un événement est toujours accompagnée de l'adresse en texte.
- Le sondage de dates est un tableau accessible : chaque case est annoncée avec sa date et sa réponse (« Mardi 14 : Oui, sélectionné »).
- Les images des annonces et des événements peuvent recevoir une description.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 10. Impacts sur les autres documents

- **Fiche page d'un groupe** : ajouter le bloc « À la une » au-dessus des onglets, et les liens « Toutes les annonces » et « Agenda ».
- **Fiche page projet, section 5** : préciser que les annonces et événements du projet suivent cette fiche.
- **Fiche écran d'accueil, section 3** : ajouter aux lignes d'information les annonces urgentes, les confirmations de lecture, les inscriptions et les sondages en attente.
- **Fiche page projet, section 4** : ajouter « Confirmer la lecture » aux actions de la carte « À faire pour vous ».
- **Choix techniques** : prévoir la génération de jetons d'invitation uniques et l'envoi de SMS en V2 (prestataire à choisir).
- **Spécification fonctionnelle** : ajouter une section décrivant les annonces, les événements (dont les événements récurrents et proposés par les membres) et les sondages rapides.
- **Fiches page d'un groupe et page projet, bouton « + »** : ajouter « Proposer un événement » pour les membres ; le « + » d'un membre affiche désormais un menu à deux options (proposer un sujet, proposer un événement) au lieu d'ouvrir directement la proposition de sujet (R-360, R-440).
- **Paramètres du groupe** (fiche à rédiger) : ajouter les paramètres de la section 8.

---

## 11. Décisions

- **Q-80 (décidé)** : les événements récurrents sont gérés dès la V1 (section 4.10).
- **Q-81 (décidé)** : les membres peuvent proposer un événement, soumis à validation (section 4.11).
- **Q-82 (décidé)** : lien public en lecture seule pour les annonces et événements ; participation des personnes extérieures uniquement par invitation personnelle à jeton unique (e-mail en V1, SMS en V2), sinon création de compte et adhésion approuvée (section 6).
