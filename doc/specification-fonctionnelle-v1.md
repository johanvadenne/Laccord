# Spécification fonctionnelle — [Nom]

*Version 1.0 — 7 octobre 2026 — document de référence*

Ce document est la **référence fonctionnelle** de l'application. Il consolide les décisions prises dans les fiches de conception. Il décrit les règles essentielles et renvoie aux fiches pour le détail des écrans et des règles secondaires (notées R-xxx dans chaque fiche).

En cas de contradiction entre ce document et une fiche, **ce document fait foi** ; la contradiction doit être signalée et corrigée.

---

## 1. Documents de référence

| Document | Contenu |
| --- | --- |
| Fiche projet | Vision, problème, ambition |
| Choix techniques | Technologies, architecture, sécurité |
| Charte graphique | Nom, couleurs, typographie, composants, ton |
| Accessibilité (RGAA) | Règles d'accessibilité |
| Modèle économique | Paliers, prix, paiement, facturation |
| Interface — Connexion et inscription | Connexion, inscription, biométrie |
| Interface — Écran d'accueil | Liste des groupes, indicateurs, création |
| Interface — Page d'un groupe | Onglets, participants, sous-groupes, bouton « + » |
| Interface — Page projet | Projet, tâches du projet, création, bilan |
| Interface — Page sujet | Étapes, débat, balance, points d'accord, vote |
| Interface — Page sous-débat | Question, problème, choix à faire |
| Interface — Résultats | Affichage des résultats, secret du vote |
| Compte rendu | Comptes rendus de sujet et de projet |
| Tâches typées | Types de tâches et leur affichage |
| Annonces, événements et sondages | Vie quotidienne du groupe, accès extérieur |
| Gestion des groupes | Création, adhésion, paramètres, modération |
| Paramètres de l'utilisateur | Profil, notifications, sécurité, données |
| Certification et modèles | Certification (V2), modèles de projet, bibliothèque |
| Notifications et e-mails | Centre de notifications, catalogue, e-mails |
| Fiche membre et découverte | Fiche d'un membre, premier lancement, démonstration |
| Console d'administration | Espace de l'équipe de la plateforme |
| Site vitrine | Présentation, tarifs, espace client, pages publiques |

---

## 2. Périmètre par version

### 2.1 Versions

| Version | Objectif |
| --- | --- |
| **MVP** | La plus petite version permettant au groupe pilote de vivre un débat complet, du sujet à la réalisation |
| **V1** | La version complète pour les groupes de village et l'ouverture commerciale |
| **V2** | Certification, rattachement des groupes, SMS, nouveaux types de groupes |
| **Ultérieur** | Résumés par IA, jugement majoritaire, fonctions avancées |

### 2.2 Fonctionnalités par version

*La colonne MVP est une **proposition à valider** : elle vise à tester l'outil avec le groupe pilote le plus tôt possible. Le pilote étant gratuit, le paiement n'est pas nécessaire au MVP.*

| Domaine | Fonctionnalité | MVP (proposition) | V1 | V2 | Ultérieur |
| --- | --- | :---: | :---: | :---: | :---: |
| Plateformes | Application web responsive | ✅ | ✅ | | |
| | Application mobile Flutter | | ✅ | | |
| Connexion | Google, Apple, e-mail (code + lien) | ✅ | ✅ | | |
| | Microsoft, Infomaniak | | ✅ | | |
| | Verrouillage biométrique | | ✅ | | |
| Groupes | Type Village, création en 3 étapes, périmètre | ✅ | ✅ | | |
| | Plusieurs groupes par commune | ✅ | ✅ | | |
| | Types Association, Vacances, Personnalisé | | | ✅ | |
| | Certification des groupes de village | | | ✅ | |
| | Rattachement d'un groupe d'habitants au groupe officiel | | | ✅ | |
| Adhésion | QR code, lien, invitation e-mail, validation | ✅ | ✅ | | |
| | Questions d'entrée | | ✅ | | |
| | Affiche d'invitation à imprimer | | ✅ | | |
| | Invitations par SMS | | | ✅ | |
| Organisation | Projets, projets clos | ✅ | ✅ | | |
| | Sous-groupes et accès aux projets | | ✅ | | |
| | Modèles de projet de la plateforme | ✅ (Projet libre + 2 modèles) | ✅ | | |
| | Modèles du groupe, bibliothèque en ligne | | ✅ | | |
| | Certification des modèles | | | ✅ | |
| Débat | Cycle de vie complet d'un sujet, validation des propositions | ✅ | ✅ | | |
| | Arguments, questions, problèmes, choix à faire | ✅ | ✅ | | |
| | Points d'accord | ✅ | ✅ | | |
| | Améliorations de solutions, familles, transformations | | ✅ | | |
| | Réponse officielle de la mairie | | | ✅ | |
| Votes | Vote d'intérêt, vote final, vote simple et par approbation | ✅ | ✅ | | |
| | Jugement majoritaire | | | | ✅ |
| Résultats | Page de résultats, secret du vote | ✅ | ✅ | | |
| | Export image ou PDF des résultats | | ✅ | | |
| Compte rendu | Compte rendu automatique, modification transparente, relecture | ✅ | ✅ | | |
| | Compte rendu de projet, réunions physiques | | ✅ | | |
| | Export PDF, lien public | | ✅ | | |
| | Résumés par IA | | | | ✅ |
| Réalisation | Responsables, tâches Simple, « Je peux aider », nouvelles | ✅ | ✅ | | |
| | Tâches typées (Lieu, Devis, Communication, Date, Matériel, Bénévoles, Document) | Lieu, Bénévoles | ✅ | | |
| Vie du groupe | Annonces (niveaux, date de fin) | ✅ | ✅ | | |
| | Programmation et confirmation de lecture des annonces | | ✅ | | |
| | Événements (réponses, rappels) | ✅ | ✅ | | |
| | Événements récurrents, liste d'attente | | ✅ | | |
| | Sondages rapides (question à choix) | ✅ | ✅ | | |
| | Sondages de dates | | ✅ | | |
| | Accès extérieur (lien public, invitations à jeton) | | ✅ | | |
| Modération | Signalement, masquage, restriction | ✅ | ✅ | | |
| | Modération graduée complète, contestation | | ✅ | | |
| Notifications | Push (si mobile), e-mail, centre de notifications | E-mail + centre | ✅ | | |
| | Résumé hebdomadaire, heures calmes | | ✅ | | |
| Compte | Profil, nom par groupe, paramètres, suppression, export | Profil, suppression | ✅ | | |
| Plateforme | Console d'administration | Minimale | ✅ | | |
| | Groupe de démonstration | | ✅ | | |
| | Site vitrine | Page de présentation | ✅ | | |
| Économie | Paliers, paiement sur le site, facturation des communes | | ✅ | | |
| | Achat dans l'application | | ✅ (après lancement) | | |

---

## 3. Glossaire

| Terme | Définition |
| --- | --- |
| Groupe | Espace réunissant des membres (village, association…). Un groupe de village a une commune et un périmètre (commune entière, quartier, hameau, rue ou impasse). |
| Sous-groupe | Ensemble de membres d'un groupe (ex. « Secteur A »), utilisé pour l'accès aux projets. Visible des administrateurs et modérateurs. |
| Projet | Thème ou chantier du groupe regroupant sujets, tâches, annonces, événements et sondages. |
| Sujet | Question principale soumise au groupe, qui suit un cycle de vie jusqu'à la réalisation. |
| Élément du débat | Argument, Question, Problème (« Problème à résoudre ») ou Dilemme (« Choix à faire »). |
| Argument | Raison d'être pour ou contre un sujet ; reçoit des réactions « D'accord » / « Pas d'accord ». |
| Sous-débat | Question, Problème ou Choix à faire ouvert dans un sujet. |
| Avis | Position d'un membre (Pour, Contre, Sans avis sur un sujet ; avis rapide adapté au type sur un sous-débat). |
| Point d'accord | Argument approuvé dans les deux camps (membres d'avis Pour et Contre). |
| Intéressé | Membre ayant donné un avis ou marqué son intérêt sur un sous-débat. |
| Vote d'intérêt | « Faut-il en discuter ? » |
| Vote final | Vote décisionnel sur la proposition issue du débat. |
| Sondage rapide | Consultation indicative, distincte d'un vote. |
| Compte rendu | Synthèse générée à partir des données, relue et approuvée par un administrateur. |
| Tâche typée | Tâche dont le contenu et l'affichage dépendent de son type. |
| Palier | Niveau d'abonnement d'un groupe, selon son nombre de membres actifs. |
| Membre actif | Membre au statut Actif (hors suspendus, partis, exclus, demandes en attente). |

---

## 4. Rôles et permissions

### 4.1 Rôles dans un groupe

| Rôle | Description |
| --- | --- |
| Administrateur | Gère le groupe, ses paramètres, ses membres, ses abonnements |
| Modérateur | Anime et modère : projets, validations, modération, clôtures |
| Membre | Participe : propose, débat, vote, aide |

### 4.2 Permissions principales

| Action | Admin | Modo | Membre |
| --- | :---: | :---: | :---: |
| Modifier les paramètres du groupe, gérer l'abonnement | ✅ | ❌ | ❌ |
| Inviter, valider les adhésions | ✅ | ❌ | ❌ |
| Attribuer les rôles, gérer les sous-groupes | ✅ | ❌ | ❌ |
| Créer, clore, rouvrir un projet ; gérer son accès | ✅ | ✅ | ❌ |
| Proposer un sujet ou un événement | ✅ (publié directement) | ✅ (publié directement) | ✅ (soumis à validation) |
| Valider ou refuser une proposition | ✅ | ✅ | ❌ |
| Publier une annonce (information, importante) | ✅ | ✅ | ❌ |
| Publier une annonce urgente | ✅ | Si autorisé | ❌ |
| Créer un événement ou un sondage | ✅ | ✅ | ❌ (événement : proposition) |
| Débattre, réagir, voter, répondre | ✅ | ✅ | ✅ |
| Clôturer, rouvrir, transformer, fusionner des sous-débats | ✅ | ✅ | Auteur (transformer) |
| Valider un point d'accord | ✅ | ✅ | ❌ |
| Prolonger ou clore un débat, passer à l'étape suivante | ✅ | ❌ | ❌ |
| Modifier et approuver un compte rendu | ✅ | Si autorisé (modifier) | ❌ |
| Désigner les responsables | ✅ | ❌ | ❌ |
| Créer des tâches de projet | ✅ | ✅ | ❌ |
| Avertir, restreindre | ✅ | ✅ | ❌ |
| Suspendre, exclure | ✅ | ❌ | ❌ |
| Masquer directement un commentaire de vote | ✅ | ❌ | ❌ |
| Signaler | ✅ | ✅ | ✅ |

- R-01 : seul un membre Actif peut contribuer ou voter.
- R-02 : un compte ne peut être membre qu'une fois d'un même groupe (une personne = un vote) ; les méthodes de connexion partageant une adresse e-mail vérifiée sont rattachées au même compte.
- R-03 : un groupe a toujours au moins un administrateur ; le dernier administrateur ne peut pas partir sans successeur.
- R-04 : les contributions d'un membre parti ou supprimé restent visibles sous « Ancien membre ».
- R-05 : la hiérarchie reste discrète dans le débat : aucune mise en avant liée au rôle, sauf la réponse officielle d'un groupe certifié (V2).

*Détail : fiches « Page d'un groupe », « Gestion des groupes ».*

---

## 5. Comptes et connexion

- R-10 : connexion par Google, Apple, Microsoft, Infomaniak ou e-mail ; pas de mot de passe.
- R-11 : connexion par e-mail : un même e-mail contient un code à 6 chiffres et un lien instantané ; utiliser l'un invalide l'autre ; validité 15 minutes, usage unique.
- R-12 : à la première connexion, seul le nom est demandé ; les informations propres à un groupe sont demandées lors de l'adhésion.
- R-13 : un utilisateur peut choisir un nom différent (surnom compris) dans chaque groupe, sauf si le groupe exige nom et prénom ; les administrateurs voient le nom principal du compte.
- R-14 : suppression du compte avec un délai de 30 jours ; contributions conservées sous « Ancien membre », votes conservés dans les totaux.
- R-15 : téléchargement des données personnelles sur demande.

*Détail : fiches « Connexion et inscription », « Paramètres de l'utilisateur ».*

---

## 6. Groupes

- R-20 : tout utilisateur avec une adresse e-mail vérifiée peut créer un groupe ; il en devient administrateur.
- R-21 : 3 groupes créés gratuitement par utilisateur ; à partir du quatrième, palier payant obligatoire ; 3 créations maximum par 24 heures ; adhésion à des groupes illimitée.
- R-22 : plusieurs groupes peuvent exister par commune ; un seul peut être certifié (V2).
- R-23 : les noms laissant croire à un groupe officiel sont réservés aux groupes certifiés.
- R-24 : la V1 ne propose pas de recherche de groupes : on rejoint un groupe par invitation (V2 : recherche des groupes certifiés par commune).
- R-25 : invitation nominative (e-mail, SMS en V2) = approbation ; QR code et lien du groupe = validation par un administrateur.
- R-26 : un groupe peut être archivé (lecture seule, réversible) ou supprimé (délai de 30 jours, export proposé).

*Détail : fiches « Gestion des groupes », « Certification et modèles ».*

---

## 7. Projets et accès

- R-30 : un projet est créé par un administrateur ou un modérateur, à partir d'un modèle ou libre, en répondant à quatre questions (Pourquoi ? Quoi ? Qui est concerné ? Pour quand ?).
- R-31 : l'accès à un projet est ouvert à tout le groupe (par défaut), à des sous-groupes ou à des membres choisis ; les projets inaccessibles sont invisibles.
- R-32 : **les seuils et quorums sont calculés sur les membres ayant accès au projet.**
- R-33 : seuls les membres ayant accès reçoivent les notifications du projet.
- R-34 : un projet clos est en lecture seule ; il peut être rouvert par un administrateur ou un modérateur.
- R-35 : les règles par défaut d'un projet héritent de celles du groupe et peuvent être modifiées pour les nouveaux sujets.

*Détail : fiches « Page d'un groupe », « Page projet ».*

---

## 8. Cycle de vie d'un sujet

```mermaid
stateDiagram-v2
    [*] --> EnAttente : proposé par un membre
    [*] --> Proposé : proposé par un admin ou modo
    EnAttente --> Proposé : validé
    EnAttente --> Refusé : refusé (motif obligatoire)
    Proposé --> VoteIntérêt : « Faut-il en discuter ? »
    Proposé --> Débat : ouverture directe
    VoteIntérêt --> Débat : seuil atteint
    VoteIntérêt --> PasRetenu : seuil non atteint
    Débat --> Relecture : clôture du débat
    Relecture --> VoteFinal : compte rendu approuvé
    VoteFinal --> Validé : majorité et quorum
    VoteFinal --> RefuséAuVote : majorité contre ou quorum non atteint
    Validé --> Réalisation : responsables désignés
    Réalisation --> Terminé
```

| Étape | Règles principales |
| --- | --- |
| En attente de validation | Visible par l'auteur, les administrateurs et modérateurs ; refus motivé |
| Faut-il en discuter ? | Pas de discussion ; durée 7 jours ; seuil : 10 % de participation et majorité de « Oui » ; répartition cachée jusqu'à la fin |
| Débat | Durée maximale 21 jours, prolongeable une fois avec justification ; à la clôture, les sous-débats ouverts deviennent « Sans conclusion » |
| Relecture du compte rendu | 48 heures ; signalements possibles ; le vote s'ouvre sur la version approuvée |
| Vote final | 7 jours ; Pour / Contre / Abstention + commentaire ; quorum 20 % (abstentions comprises) ; majorité simple des exprimés ; résultats cachés jusqu'à la fin ; vote modifiable ; égalité : prolongation de 3 jours puis rejet |
| Réalisation | Responsables (acceptation requise), tâches typées, nouvelles, « Je peux aider » |
| Pas retenu / Refusé | Reproposable après 3 mois |

- R-40 : les règles d'un sujet sont affichées et **verrouillées** dès le début du vote d'intérêt ou du débat.
- R-41 : chaque sujet conserve un historique public de ses étapes.

*Détail : fiche « Page sujet ».*

---

## 9. Débat

### 9.1 Éléments du débat

| Élément | Rôle | Mécanique | Clôture |
| --- | --- | --- | --- |
| Argument | Raison pour ou contre | « D'accord » / « Pas d'accord » ; réponses sur un seul niveau | Avec le débat |
| Question | Obtenir une information | Réponses, « Cette réponse m'aide » ; « Je me pose aussi la question » | Réponse retenue par l'auteur, ou seuil de soutien (50 % des intéressés, min. 3), ou modérateur après inactivité |
| Problème | Trouver une solution | Solutions, « Me convient », jauge, améliorations | Seuil de soutien (50 % des intéressés, min. 5), vote entre solutions, ou modérateur après inactivité |
| Choix à faire | Trancher entre 2 à 4 options | Avantages et inconvénients par option ; phases Discussion → Vote → Résultat | Vote |

- R-50 : la participation se fait **par intention** (« Donner une raison d'être pour », « Poser une question »…) ; le vocabulaire technique n'est jamais affiché.
- R-51 : les contributions sont publiées directement ; modération après publication.
- R-52 : un argument est modifiable tant qu'il n'a reçu ni réaction ni réponse ; ensuite, il peut être précisé par un nouvel argument relié.
- R-53 : la balance affiche le même nombre d'arguments de chaque côté au départ (les 3 plus soutenus).
- R-54 : pas de limite de contributions par membre ; restriction possible par la modération.

### 9.2 Avis

- R-60 : avis sur le sujet (Pour / Contre / Sans avis), modifiable pendant le débat ; premier et dernier avis conservés pour mesurer l'évolution.
- R-61 : avis rapide adapté au sous-débat : « Je me pose aussi la question » (Question), « Est-ce un vrai problème ? » (Problème), « Vous penchez pour… » (Choix).
- R-62 : la répartition des avis n'est visible qu'après avoir donné le sien ; l'administrateur peut la masquer jusqu'à la fin.

### 9.3 Points d'accord

- R-65 : un argument devient point d'accord avec au moins 60 % de « D'accord » dans chaque camp et au moins 5 réactions par camp.
- R-66 : affiché automatiquement « En cours » ; validable par un modérateur quand tous les participants ont réagi ; validé automatiquement à la clôture s'il remplit encore les conditions ; repris dans le compte rendu.

### 9.4 Convergence

- R-70 : les améliorations d'une solution forment une famille ; soutien transférable en un appui ; vote entre versions suggéré si une famille domine sans version gagnante.
- R-71 : transformation Problème ↔ Choix à faire, avec liens réciproques ; suggérée automatiquement (deux solutions à 30 % chacune pendant 3 jours ; « Aucune ne me convient » à 30 %).
- R-72 : un modérateur peut fusionner des doublons ; soutiens additionnés, auteurs notifiés.

*Détail : fiches « Page sujet », « Page sous-débat ».*

---

## 10. Votes et résultats

| Vote | Méthode |
| --- | --- |
| Vote d'intérêt | Oui / Non |
| Vote final | Pour / Contre / Abstention |
| Choix à 2 options | Vote simple + « Les deux me conviennent » + « Aucune ne me convient » |
| Choix à 3 ou 4 options | **Vote par approbation** (cocher toutes les options qui conviennent) + « Aucune ne me convient » |
| Sondage rapide | Une ou plusieurs réponses ; sondage de dates Oui / Si besoin / Non |

- R-80 : les votes d'intérêt et finaux sont **toujours secrets**, quel que soit le mode d'anonymat.
- R-81 : les résultats sont publiés au même moment pour tous, à la clôture.
- R-82 : le résultat principal est toujours affiché ; les statistiques secondaires ne sont pas affichées en dessous de 5 personnes ; aucun résultat par sous-groupe ; avertissement avant de voter si moins de 10 personnes ont accès.
- R-83 : les commentaires de vote sont anonymes, affichés dans un ordre qui ne suit pas l'ordre des votes ; un administrateur peut masquer directement un commentaire injurieux (mention visible).
- R-84 : ton neutre, aucune célébration ; message respectueux pour la position minoritaire.

*Détail : fiche « Résultats ».*

---

## 11. Compte rendu

- R-90 : compte rendu de sujet (base du vote) et compte rendu de projet (final à la clôture), générés à partir des données.
- R-91 : versions figées aux étapes clés (clôture du débat, résultat, clôture du projet) ; version d'origine toujours accessible.
- R-92 : **faits verrouillés** (résultats, chiffres, points d'accord, réponses et solutions retenues) ; **sections protégées** (résultats, participation, désaccords, positions minoritaires).
- R-93 : reformulations signalées (« Voir l'original »), retraits signalés, notes de l'administrateur signées.
- R-94 : relecture par les membres : 48 heures (sujet), 7 jours (projet), avec signalements et réponses de l'administrateur.
- R-95 : par défaut, seuls les administrateurs modifient et approuvent ; les modérateurs peuvent être autorisés à modifier.
- R-96 : export PDF avec mention des modifications et QR code ; lien public anonymisé, désactivable, avec expiration facultative.

*Détail : fiche « Compte rendu ».*

---

## 12. Réalisation et tâches

- R-100 : tâches rattachées à un sujet validé ou directement au projet ; déplaçables.
- R-101 : huit types : Simple, Lieu, Devis, Communication, Date, Matériel, Bénévoles, Document ; type suggéré à partir du titre.
- R-102 : « Je peux aider » : le responsable accepte (co-responsable) ou décline.
- R-103 : plusieurs lieux, devis ou créneaux peuvent déboucher sur un vote.

*Détail : fiche « Tâches typées ».*

---

## 13. Annonces, événements et sondages

- R-110 : rattachés au groupe ou à un projet ; affichés dans « À la une » (page du groupe), l'agenda et la page projet.
- R-111 : annonces : Information / Important / Urgent (urgent réservé aux administrateurs par défaut, envoyé même en heures calmes) ; date de fin par défaut 14 jours ; pas de commentaires ; « J'ai une question » ; confirmation de lecture (par défaut pour Important et Urgent).
- R-112 : événements : réponses Je viens / Peut-être / Non avec nombre de personnes, places, liste d'attente, tâches « On a besoin de vous », rappels, récurrence ; proposables par les membres (validation).
- R-113 : sondages : mention « Sondage indicatif », distincts des votes ; passerelle vers le débat si aucune réponse ne dépasse 60 %.
- R-114 : personnes extérieures : lien public en lecture seule ; participation uniquement par invitation personnelle à jeton unique ; données supprimées 30 jours après l'élément ; sinon compte et adhésion approuvée.

*Détail : fiche « Annonces, événements et sondages ».*

---

## 14. Anonymat

| Mode | Membres | Administrateurs et modérateurs |
| --- | --- | --- |
| Nominatif | Nom de l'auteur | Nom de l'auteur |
| Anonyme | « Membre anonyme » (pseudonyme stable par sujet) | Voir Q-01 |
| Mixte | Au choix de l'auteur, contribution par contribution | Voir Q-01 |

- R-120 : le mode est choisi par l'administrateur pour le groupe, modifiable par sujet avant son ouverture, puis verrouillé.
- R-121 : les votes sont toujours secrets (R-80).

---

## 15. Modération

- R-130 : signalement par tout membre ; masquage automatique à partir de 3 signalements en attendant la décision.
- R-131 : modération graduée : avertissement, restriction (le vote reste possible), suspension, exclusion ; motif obligatoire, notification, journal.
- R-132 : contestation possible, examinée par un autre administrateur quand il y en a un.
- R-133 : escalade vers l'équipe de la plateforme pour les abus graves.
- R-134 : chaque membre accepte la charte du groupe à son adhésion.

*Détail : fiche « Gestion des groupes ».*

---

## 16. Transparence

- R-140 : les règles d'un sujet sont affichées et verrouillées (R-40).
- R-141 : toute modification de paramètre, de compte rendu ou action de modération est inscrite dans un journal.
- R-142 : les refus de propositions et les sanctions sont toujours motivés.

---

## 17. Notifications

- R-150 : canaux : push, e-mail, centre de notifications (cloche) ; catalogue complet dans la fiche « Notifications et e-mails ».
- R-151 : regroupement, limite d'une notification non importante par heure et par sujet, heures calmes (22 h – 8 h par défaut), réglages par groupe.
- R-152 : jamais le contenu d'un vote dans une notification ; option de masquage sur l'écran verrouillé.
- R-153 : autorisation des notifications demandée après l'arrivée dans un premier groupe.

---

## 18. Paramètres et valeurs par défaut

*Valeurs proposées, à ajuster après le pilote.*

| Paramètre | Valeur par défaut | Modifiable par |
| --- | --- | --- |
| Durée du vote d'intérêt | 7 jours | Administrateur |
| Participation minimale au vote d'intérêt | 10 % des membres ayant accès | Administrateur |
| Durée maximale du débat | 21 jours | Administrateur |
| Délai d'inactivité d'un sous-débat | 7 jours | Administrateur |
| Seuil de clôture d'une Question | 50 % des intéressés, min. 3 soutiens | Administrateur |
| Seuil de clôture d'un Problème | 50 % des intéressés, min. 5 soutiens | Administrateur |
| Seuil des points d'accord | 60 % dans chaque camp, min. 5 réactions par camp | Administrateur |
| Seuil de suggestion de transformation | 30 % | Administrateur |
| Masquer la répartition des avis | Non | Administrateur |
| Durée d'un vote de sous-débat | 5 jours | Administrateur |
| Relecture du compte rendu de sujet | 48 heures | Administrateur |
| Relecture du compte rendu de projet | 7 jours | Administrateur |
| Modification des comptes rendus par les modérateurs | Non | Administrateur |
| Durée du vote final | 7 jours | Administrateur |
| Quorum du vote final | 20 % des membres ayant accès | Administrateur |
| Majorité requise | Majorité simple des exprimés | Administrateur |
| Résultat serré | Écart inférieur à 10 points | Plateforme |
| Seuil minimal d'affichage des statistiques | 5 personnes | Plateforme |
| Avertissement « petit vote » | Moins de 10 personnes ayant accès | Plateforme |
| Signalements avant masquage automatique | 3 | Administrateur |
| Mode d'anonymat | Nominatif | Administrateur |
| Noms des membres | Libre (surnom autorisé) | Administrateur |
| Annonces urgentes par les modérateurs | Non | Administrateur |
| Confirmation de lecture par défaut | Important et Urgent | Administrateur |
| Date de fin des annonces | 14 jours | Administrateur |
| Durée des sondages | 3 jours | Administrateur |
| Seuil de suggestion de débat après un sondage | 60 % | Administrateur |
| Délai de reproposition d'un sujet | 3 mois | Administrateur |

---

## 19. Modèle économique

- R-160 : palier gratuit jusqu'à 50 membres actifs ; puis 2,99 € (51–150), 9,99 € (151–500), 19,99 € (501–2 000) par mois ; sur devis au-delà.
- R-161 : réduction de 50 % pour les associations (RNA ou SIREN) ; palier 1 associatif en paiement annuel uniquement ; pas de réduction annuelle ; pas de remboursement (sous réserve du droit de rétractation).
- R-162 : stockage 10 Mo (fichiers compressés), 1 Go, 5 Go, 10 Go ; invitations externes réservées aux paliers payants.
- R-163 : une limite ne bloque jamais un habitant ; aucune perte de données pour un motif de paiement.
- R-164 : vente sur le site (carte, SEPA), facture et Chorus Pro pour les communes ; achat dans l'application après le lancement.

*Détail : fiche « Modèle économique ».*

---

## 20. Plateforme

- R-170 : console d'administration séparée, double authentification, rôles d'équipe, journal d'audit non modifiable.
- R-171 : **moindre accès** : l'équipe ne voit jamais le contenu des débats, sauf le contenu précis d'un signalement escaladé.
- R-172 : groupe de démonstration accessible sans compte ; actions du visiteur effacées après la visite.

*Détail : fiches « Console d'administration », « Fiche membre et découverte », « Site vitrine ».*

---

## 21. Exigences transverses

| Domaine | Exigence |
| --- | --- |
| Accessibilité | Conformité visée au RGAA (web) et à la norme EN 301 549 (mobile), niveau AA ; déclaration d'accessibilité publiée |
| Données personnelles | Conformité au RGPD ; minimisation des données ; registre des traitements ; analyse d'impact probable (opinions pouvant être sensibles) ; contrat spécifique avec les communes |
| Hébergement | Suisse (Infomaniak) |
| Engagements | Pas de publicité, pas de revente de données, réversibilité, prix publics |
| Langue | Français, vocabulaire courant (sections « Vocabulaire » des fiches) |
| Sécurité | Voir « Choix techniques », section 12 |

---

## 22. Questions ouvertes

- **Q-01** : en mode anonyme, les administrateurs et modérateurs peuvent-ils connaître l'identité d'un auteur en cas d'abus ? (Options : jamais ; uniquement par un administrateur, avec trace dans le journal.)
- **Q-02** : les membres peuvent-ils proposer des responsables pendant le débat, ou seul l'administrateur désigne-t-il ?
- **Q-06** : comment le groupe officiel s'articule-t-il avec le conseil municipal (engagement de la mairie à tenir compte des décisions, affichage de la suite donnée) ? (Partiellement traité par la certification et le rattachement, V2.)
- **Q-120** : valider la proposition de MVP (section 2.2).

*Questions résolues depuis la version 0.1 : Q-03 (compte rendu généré à partir des données, IA plus tard), Q-04 (vote par approbation), Q-05 (règles de modification et de retrait des arguments).*

---

*Tranche 17 (rôles et administration d'un groupe) : §4.2 « Attribuer les rôles » et R-03 sont implémentés. Un administrateur actif change le rôle d'un membre actif depuis sa fiche (confirmation, journal R-1240) et peut transférer l'administration depuis la zone sensible des paramètres ; le groupe garde toujours au moins un administrateur actif, y compris en cas de requêtes simultanées. Détail : « Gestion des groupes » (note de tranche 17).*

*Tranche 18 (refonte UX, socle web) : l'application s'ouvre sur l'accueil **« À faire maintenant »** (`/a-faire`), liste transversale de toutes les actions attendues (R-211 en liste, pas en une seule ligne par groupe), du plus urgent au moins urgent ; la page `/groupes` est conservée (liste complète, épingler, monter, descendre, marquer lu). Nouvelle route de lecture `GET /accueil/a-faire` (mêmes règles de périmètre et de tri que `GET /accueil` : `total` égale la somme des `actionsAttendues`). La connexion, `bienvenue` et `/` mènent à `/a-faire`. Barre haute (À faire avec pastille, Mes groupes, Ajouter, cloche, avatar avec « Se déconnecter »), colonne de gauche des groupes à partir de 1024 px, fil d'Ariane sur une ligne de deux éléments au plus, pied de page d'une ligne. « Je viens » depuis la carte enregistre une réponse d'une personne ; si l'événement est complet ou ne reçoit plus de réponse, la carte propose « Répondre » (la fiche). La colonne « Cette semaine » de la maquette large n'est pas implémentée. Voir `gan-harness/ux/` et `gan-harness/slice-18-captures/`.*

*Tranche 19 (refonte UX, groupe et boîte « Ajouter ») : la page du groupe a quatre onglets **Projets, Annonces, Agenda, Membres** (le mot « Participants » disparaît) choisis par `?onglet=` côté serveur ; les anciennes adresses `?onglet=clos` (Projets, filtre « Clos ») et `?onglet=participants` (Membres) restent valables. En-tête : retour, nom, **rôle en un mot**, « Inviter » (administrateur actif seulement) et menu ⋯ (« Paramètres du groupe » et « Transférer l'administration » pour l'administrateur, « Modération » pour l'administrateur et le modérateur, « Mes réglages dans ce groupe » pour qui n'est pas administrateur, « Quitter le groupe » pour tous). Carte « À faire ici » : les trois premières actions du groupe dans la liste « À faire » (R-211) et « Voir les N autres ». Onglet Membres : bandeau « N demandes à traiter » (administrateur actif seulement) avec « Accepter » et « Refuser » ; la page `/groupes/:id/membres` reste le repli. Le bouton **« Ajouter »** ouvre la boîte « Que voulez-vous ajouter ? » (un sujet, un projet, une annonce, un événement ou une proposition d'événement, un sondage, un groupe, rejoindre un groupe : les lignes sans droit sont absentes) ; sans JavaScript, c'est la page `/ajouter`. Groupe, projet et sujet se créent par un formulaire court (un champ visible pour le groupe et le projet ; titre et description pour le sujet, la description restant obligatoire côté API). L'invitation affiche **tous les liens actifs** (chacun avec Copier, Partager, Désactiver ; « Nouveau lien » n'en invalide aucun, ce qui est annoncé) (nouvelle route de lecture `GET /groups/{groupId}/invitations`, administrateur actif seulement, sans migration) ; aucun lien n'est créé sans action explicite. Page du projet : une action principale, sujets groupés (à décider, en débat, terminés repliés), un seul repli « Annonces, événements et sondages du projet (N) ». Voir `gan-harness/ux/` et `gan-harness/slice-19-captures/`.*

## Note de tranche 20 (refonte UX du sujet, web)

La page d'un sujet est organisée en onglets (`?onglet=resume|debat|questions|problemes|choix|taches`, choisis côté serveur, valeur inconnue = onglet par défaut du statut) avec un bloc d'action unique par étape. Les contributions du débat (raison pour, raison contre, question, problème, choix) et, à l'étape de réalisation, la tâche et le responsable s'ajoutent par la boîte « Que voulez-vous ajouter ? », dont la page de repli est `/sujets/[id]/ajouter` (`?onglet=`, `?type=` en liste blanche). Les actions propres à une raison (répondre, signaler, modifier, préciser, retirer) sont sur `/sujets/[id]/raisons/[argumentId]`. Clore le débat passe par la confirmation `/sujets/[id]/cloturer-debat`. Le vote final reste secret (R-80 à R-84) : la page `/sujets/[id]/vote-final` et son `__data.json` sont servis en `Cache-Control: private, no-store`, la lecture envoyée au navigateur est minimisée, aucune valeur de vote n'apparaît dans une adresse, un retour d'action ou un message. Aucune route d'API n'est ajoutée ni modifiée.
