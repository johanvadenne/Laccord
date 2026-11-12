# Interface — Page projet

*Version 0.2 — 30 septembre 2026 — document de travail*

La page projet s'affiche quand l'utilisateur ouvre un projet depuis la page d'un groupe. Elle doit répondre en deux secondes à deux questions : **« Où en est-on ? »** et **« Qu'attend-on de moi ? »**. Elle est commune au web (SvelteKit) et au mobile (Flutter).

---

## 1. Principes UX

1. **Où en est-on, qu'attend-on de moi** : ces deux informations sont toujours en haut de l'écran.
2. **Une action principale par écran** : s'il y a une action attendue, elle est mise en avant avec un gros bouton ; le reste est en retrait.
3. **Simple par défaut, puissant sur demande** : les réglages avancés existent mais sont cachés derrière « Options avancées ».
4. **Le suivi de colis** : chaque sujet affiche une frise d'étapes compréhensible par tous (Proposé → Faut-il en discuter ? → Débat → Vote → Réalisation).
5. **Zéro jargon** : vocabulaire courant, phrases courtes, icônes toujours accompagnées de texte.

---

## 2. Structure de l'écran

```
┌─────────────────────────────────┐
│ (←)   Aménagement du lac     (⋯) │  ← En-tête
│ Rendre les abords du lac plus   │
│ agréables pour tous.  [Lire +]  │  ← Description
├─────────────────────────────────┤
│ ┌─ À FAIRE POUR VOUS ─────────┐ │
│ │ 🗳 Zone d'apiculture         │ │  ← Action attendue
│ │ Le vote se termine demain   │ │
│ │       [   Voter   ]          │ │
│ │ + 1 autre action      [Voir] │ │
│ └─────────────────────────────┘ │
│                                 │
│ 📢 Réunion publique jeudi 18 h   │  ← Dernière annonce
│ 📅 À venir : Nettoyage, sam. 10 h│  ← Prochain événement
│                                 │
│ FAUT-IL EN DISCUTER ? (1)       │
│ ▸ Toilettes publiques ●━◉──○──○ │
│                                 │
│ EN DÉBAT (2)                    │  ← Sujets par étape
│ ▸ Espace détente  ●━●━◉──○──○   │
│ ▸ Éclairage       ●━●━◉──○──○   │
│                                 │
│ EN RÉALISATION (1)              │
│ ▸ Bancs publics   3/5 tâches    │
│   🙋 2 tâches cherchent de l'aide│
│                                 │
│ TÂCHES DU PROJET (2)            │  ← Tâches transversales
│ ▸ 📍 Réserver la salle  [Aider] │
│ ▸ 📣 Page Facebook   ✓ Fait     │
│                                 │
│ TERMINÉS (4)               [▾]  │  ← Replié par défaut
│                            (+)  │
└─────────────────────────────────┘
```

---

## 3. En-tête et description

| Élément | Position | Action |
| --- | --- | --- |
| Flèche de retour | Gauche | Retour à la page du groupe |
| Nom du projet | Centre | Aucune |
| Bouton « ⋯ » | Droite | Ouvre le menu du projet (section 10) |

**Description**

- Affichée sous l'en-tête, limitée à deux lignes, avec un lien « Lire la suite ».
- La description complète reprend les réponses aux quatre questions de création (section 11) : Pourquoi ? Quoi ? Qui est concerné ? Pour quand ?
- R-400 : si le projet a une échéance, elle s'affiche sous la description (« Objectif : printemps 2027 »).
- R-401 : pour les administrateurs et modérateurs, une mention indique l'accès restreint éventuel (« Accès : Secteur A »).

---

## 4. Carte « À faire pour vous »

La première chose visible quand une action est attendue de l'utilisateur dans ce projet.

**Contenu**

- L'action la plus urgente : icône, titre du sujet ou de l'élément, échéance en clair, et un gros bouton d'action.
- Si d'autres actions sont attendues : « + X autres actions » avec un lien « Voir », qui déplie la liste complète.

**Types d'actions et boutons**

| Action attendue | Texte de l'échéance | Bouton |
| --- | --- | --- |
| Vote final | « Le vote se termine demain à 18 h » | Voter |
| Vote « Faut-il en discuter ? » | « Votre avis jusqu'au 12 octobre » | Donner mon avis |
| Sondage rapide | « Répondez avant vendredi » | Répondre |
| Responsabilité proposée | « Vous êtes proposé comme responsable » | Voir et accepter |
| Tâche attribuée en retard ou proche de l'échéance | « Tâche à terminer avant samedi » | Voir la tâche |
| Sujet à valider (administrateurs, modérateurs) | « 2 sujets proposés attendent votre validation » | Valider |
| Événement avec inscription | « Inscriptions jusqu'à mercredi » | S'inscrire |

**Règles**

- R-410 : la carte n'apparaît que si au moins une action est attendue ; sinon elle disparaît entièrement.
- R-411 : les actions sont triées par échéance, la plus proche en premier.
- R-412 : une fois l'action faite, une confirmation s'affiche quelques secondes avec un lien « Annuler » (« Vote enregistré · Annuler »), puis la carte passe à l'action suivante.
- R-413 : le bouton ouvre directement l'écran de l'action (vote, réponse), sans étape intermédiaire.

---

## 5. Annonces et événements du projet

Deux lignes compactes sous la carte « À faire pour vous ».

| Ligne | Contenu | Appui |
| --- | --- | --- |
| 📢 Annonce | La dernière annonce du projet, sur une ligne | Ouvre l'annonce ; un lien « Toutes les annonces » permet de voir les précédentes |
| 📅 À venir | Le prochain événement du projet, avec date et heure | Ouvre l'événement ; un lien « Tous les événements » permet de voir les suivants |

- R-420 : chaque ligne n'apparaît que s'il existe une annonce récente (proposition : moins de 30 jours) ou un événement à venir.
- R-421 : une annonce non lue est signalée par un point de nouveauté.
- R-422 : une annonce peut être épinglée par un administrateur ou un modérateur : elle reste affichée tant qu'elle est épinglée.
- R-423 : les annonces ne peuvent pas être commentées.
- R-424 : les administrateurs et modérateurs voient sous chaque annonce un compteur « Vu par X personnes ».
- R-425 : un bouton « J'ai une question » sous l'annonce permet à un membre de poser une Question dans le projet ; elle suit la validation des sujets proposés par les membres (R-350 à R-354).

---

## 6. Sujets par étape

Les sujets (et les sondages rapides) sont regroupés en sections verticales, dans l'ordre du cycle.

| Section | Contenu | Visible par |
| --- | --- | --- |
| En attente de validation | Sujets proposés par des membres, pas encore validés | Administrateurs, modérateurs, et l'auteur pour ses propres sujets |
| Faut-il en discuter ? | Sujets en vote d'intérêt | Membres ayant accès au projet |
| En débat | Sujets en phase de débat | Membres ayant accès au projet |
| En vote | Sujets en vote final, et sondages rapides en cours | Membres ayant accès au projet |
| En réalisation | Sujets validés en cours de mise en œuvre | Membres ayant accès au projet |
| Terminés | Sujets réalisés, non retenus ou rejetés, et sondages terminés | Membres ayant accès au projet |

**Ligne d'un sujet**

| Élément | Description |
| --- | --- |
| Titre | Titre du sujet, sur deux lignes maximum |
| Frise | Mini frise d'étapes (●━●━◉──○──○), l'étape en cours mise en évidence |
| Information | Selon l'étape : temps restant (« encore 5 jours »), participation (« 18 avis »), avancement (« 3/5 tâches ») |
| Indicateur | Bulle d'action attendue ou de nouveauté, mêmes règles que l'accueil |

**Règles**

- R-430 : une section vide n'est pas affichée.
- R-431 : la section « Terminés » est repliée par défaut ; son en-tête indique le nombre de sujets. Elle distingue par une icône et un mot les sujets réalisés, non retenus et rejetés.
- R-432 : dans chaque section, les sujets sont triés par échéance la plus proche, puis par dernière activité.
- R-433 : les étapes sautées d'un sujet (par exemple sans vote d'intérêt) sont grisées dans sa frise.
- R-434 : les mises à jour arrivent en temps réel (SSE) ; un sujet qui change d'étape ne se déplace qu'au retour sur l'écran ou après un rafraîchissement, pour éviter les déplacements sous le doigt.
- R-435 : au-delà de 10 sujets dans le projet (hors terminés), une barre de recherche apparaît en haut de la liste.

- R-436 : dans la section « En réalisation », si des tâches d'un sujet cherchent de l'aide, une mention l'indique sous le sujet (« 🙋 2 tâches cherchent de l'aide ») ; un appui ouvre la page du sujet.

**Ligne d'un sondage rapide**

Présentée comme un sujet, avec une icône de sondage, sans frise : « Sondage · se termine vendredi · 12 réponses ».

---

## 7. Tâches du projet

Les tâches peuvent être rattachées à un sujet (pour réaliser une décision) ou directement au projet (tâches transversales qui ne découlent d'aucun vote).

| Rattachement | Exemples | Affichage |
| --- | --- | --- |
| Sujet | « Demander des devis » pour le sujet validé « Bancs publics » | Page du sujet ; avancement résumé dans la section « En réalisation » |
| Projet | « Créer la page Facebook du projet », « Réserver la salle pour la réunion publique », « Faire le bilan financier » | Section « Tâches du projet » de la page projet |

**Ligne d'une tâche du projet**

| Élément | Description |
| --- | --- |
| Icône du type | Indique le type de tâche (lieu, devis, communication…) |
| Titre | Titre de la tâche |
| Responsable | Photo ou initiales du responsable, s'il y en a un |
| Statut ou action | « Fait », échéance, ou bouton « Aider » si la tâche cherche de l'aide |

**Règles**

- R-437 : la section « Tâches du projet » n'apparaît que si le projet contient au moins une tâche de projet.
- R-438 : les tâches faites sont regroupées en fin de section et repliées au-delà de 3.
- R-439 : les tâches de projet sont créées par les administrateurs et les modérateurs.
- R-439b : une tâche peut être déplacée du projet vers un sujet du projet, et inversement.
- R-439c : le bouton « Je peux aider » des tâches du projet est disponible directement sur la page projet ; celui des tâches d'un sujet est sur la page du sujet.

Le détail des types de tâches et de leur affichage est décrit dans la fiche « Tâches typées ».

---

## 8. Bouton « + »

Le bouton « + » de la page projet crée un élément **directement rattaché à ce projet** (pas besoin de choisir le projet).

| Option | Administrateur | Modérateur | Membre |
| --- | :---: | :---: | :---: |
| Proposer un sujet | ✅ | ✅ | ✅ |
| Annonce | ✅ | ✅ | ❌ |
| Événement | ✅ | ✅ | ❌ |
| Sondage rapide | ✅ | ✅ | ❌ |
| Tâche du projet | ✅ | ✅ | ❌ |

- R-440 : pour un membre, qui n'a qu'une option, le « + » ouvre directement la proposition de sujet (R-360).
- R-441 : un sujet proposé par un membre suit la validation décrite dans la fiche « Page d'un groupe » (R-350 à R-354).

---

## 9. États particuliers

| État | Affichage |
| --- | --- |
| Projet vide (aucun sujet) | « Ce projet n'a pas encore de sujet. » Membres : bouton « Proposer un sujet ». Administrateurs et modérateurs : bouton « Créer le premier sujet ». |
| Aucune action attendue | La carte « À faire pour vous » n'est pas affichée. |
| Projet clos | Bandeau en haut : « Ce projet est clos le *date*. Il est consultable en lecture seule. » Pas de bouton « + », pas de carte « À faire pour vous ». La carte bilan s'affiche (section 12). |
| Accès retiré | Si l'utilisateur perd l'accès pendant qu'il consulte le projet : message « Vous n'avez plus accès à ce projet » et retour à la page du groupe. |
| Chargement, hors ligne, erreur | Mêmes comportements que l'écran d'accueil. |

---

## 10. Menu du projet (« ⋯ »)

| Option | Visible par |
| --- | --- |
| Mes notifications pour ce projet | Tous |
| Historique du projet | Tous |
| Modifier le projet (nom, description, échéance) | Administrateurs, modérateurs |
| Accès au projet (tout le groupe, sous-groupes, membres) | Administrateurs, modérateurs |
| Règles par défaut du projet (options avancées) | Administrateurs |
| Clore le projet / Rouvrir le projet | Administrateurs, modérateurs |

- R-450 : l'**historique** liste les grandes étapes dans l'ordre chronologique (création, sujets ouverts, votes, résultats, clôture), en langage courant.
- R-451 : clore un projet qui contient encore des sujets non terminés affiche un avertissement listant ces sujets ; ils passent en « Non déterminé » si la clôture est confirmée.
- R-452 : les règles par défaut du projet (seuils, durées, anonymat) héritent de celles du groupe et peuvent être modifiées pour ce projet ; elles s'appliquent aux nouveaux sujets uniquement.

---

## 11. Création d'un projet

### 11.1 Choix d'un modèle

Première étape : « Par quoi voulez-vous commencer ? »

| Modèle | Contenu préparé |
| --- | --- |
| Aménagement | Description type, premier sujet suggéré (« Faut-il aménager… ? »), tâches types de réalisation (devis, autorisation, travaux) |
| Organiser un événement | Description type, sondage de date suggéré, événement à compléter, tâches types (lieu, matériel, communication) |
| Achat collectif | Description type, sujet sur le choix du produit, tâches types (devis, commande, répartition) |
| Projet libre | Rien de préparé |

- R-460 : tout le contenu préparé par un modèle est modifiable ou supprimable.

### 11.2 Les quatre questions

| Question | Champ | Obligatoire |
| --- | --- | --- |
| **Pourquoi ?** | Le problème ou l'envie à l'origine du projet | Oui |
| **Quoi ?** | Ce que le projet veut faire (devient le nom et la description) | Oui (nom) |
| **Qui est concerné ?** | Accès : tout le groupe, sous-groupes ou membres choisis | Oui (tout le groupe par défaut) |
| **Pour quand ?** | Échéance indicative | Non |

Un lien « Options avancées » donne accès aux règles par défaut du projet (seuils, durées, anonymat).

- R-461 : la création d'un projet doit pouvoir se faire en moins d'une minute avec un modèle et les valeurs par défaut.
- R-462 : un aperçu de la carte projet est affiché avant la validation.

---

## 12. Projet clos : la carte bilan

Quand un projet est clos, une carte « Ce que nous avons accompli » s'affiche en haut de la page.

**Contenu**

- Une photo choisie par l'administrateur (facultative), par exemple le résultat final.
- Le nombre de sujets réalisés, et leurs titres.
- Le nombre de participants au projet.
- La durée du projet (de la création à la clôture).

- R-470 : la carte bilan est générée à partir des données ; l'administrateur peut ajouter une photo et un message de conclusion.
- R-471 : la carte bilan apparaît aussi dans l'onglet « Projets clos » de la page du groupe.

---

## 13. Aides à la compréhension

- **« ? Comment ça marche »** : un appui sur une étape de la frise affiche une phrase d'explication (« Pendant le débat, chacun peut donner ses raisons. Le vote viendra après. »).
- **Découverte guidée** : à la première ouverture d'un projet, trois bulles successives présentent la carte « À faire pour vous », les sections par étape et le bouton « + ». L'utilisateur peut la passer à tout moment et la revoir depuis ses paramètres.

**Vocabulaire de la page**

| Terme technique | Texte affiché |
| --- | --- |
| Vote d'intérêt | Faut-il en discuter ? |
| Mise en œuvre | Réalisation |
| Non retenu (vote d'intérêt négatif) | Pas retenu pour discussion |
| Rejeté (vote final négatif) | Refusé au vote |
| Non déterminé | Sans conclusion |

---

## 14. Version web

- Sur grand écran, les sections de sujets peuvent s'afficher en colonnes côte à côte (vue tableau), avec un bouton pour revenir à la vue en liste.
- La carte « À faire pour vous » et les lignes annonce et événement restent en haut, sur toute la largeur.

---

## 15. Accessibilité

- La carte « À faire pour vous » est annoncée en premier par les lecteurs d'écran : « À faire pour vous : voter sur la zone d'apiculture, le vote se termine demain. Bouton Voter. »
- La frise d'étapes est lue en texte : « Étape 3 sur 5 : débat en cours, encore 5 jours. »
- Chaque section est un titre de niveau 2, pour permettre la navigation rapide par titres.
- La confirmation avec « Annuler » reste affichée assez longtemps (proposition : 8 secondes) et est annoncée par le lecteur d'écran ; l'annulation reste aussi possible depuis l'écran du sujet tant que le vote est ouvert.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 16. Décisions et questions ouvertes

**Décisions**

- **Q-20 (décidé)** : les tâches peuvent être rattachées à un sujet ou directement au projet (section 7).
- **Q-21 (décidé)** : les annonces ne peuvent pas être commentées ; un compteur de vues et un bouton « J'ai une question » sont proposés (R-423 à R-425).
- **Q-22 (reporté)** : les modèles de projet supplémentaires seront décrits dans une fiche dédiée.
- **Q-23 (décidé)** : le bouton « Je peux aider » des tâches d'un sujet est sur la page du sujet ; celui des tâches du projet est sur la page projet (R-439c) ; une mention dans « En réalisation » signale les tâches qui cherchent de l'aide (R-436).
