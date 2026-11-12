# Interface — Page d'un groupe

*Version 0.2 — 30 septembre 2026 — document de travail*

Cette page s'affiche quand l'utilisateur ouvre un groupe depuis l'écran d'accueil. Elle se compose de trois onglets : **Projets**, **Projets clos** et **Participants**. Elle est commune au web (SvelteKit) et au mobile (Flutter).

---

## 1. Structure de l'écran

```
┌─────────────────────────────────┐
│ (←)   [Logo] Village de Saint-X (⚙)│  ← En-tête
├─────────────────────────────────┤
│  Projets  │ Projets clos │ Participants │  ← Onglets
├─────────────────────────────────┤
│ ┌─────────────────────────────┐ │
│ │ Aménagement du lac        ❗1│ │
│ │ Vote : zone d'apiculture,   │ │
│ │ se termine demain           │ │
│ └─────────────────────────────┘ │
│ ┌─────────────────────────────┐ │
│ │ Voirie — Secteur A        ●3│ │
│ │ 2 sujets en cours           │ │
│ └─────────────────────────────┘ │
│                                 │
│                            (+)  │  ← Bouton de création
└─────────────────────────────────┘
```

---

## 2. En-tête

| Élément | Position | Action |
| --- | --- | --- |
| Flèche de retour | Gauche | Retour à l'écran d'accueil |
| Logo et nom du groupe | Centre | Aucune (le badge « Groupe officiel » s'affiche à côté du nom si le groupe est certifié) |
| Engrenage | Droite | Ouvre les paramètres du groupe |

**Contenu des paramètres du groupe**

| Section | Visible par |
| --- | --- |
| Mes notifications pour ce groupe | Tous |
| Quitter le groupe | Tous |
| Informations du groupe (nom, logo, description) | Administrateurs |
| Règles par défaut (seuils, durées, anonymat) | Administrateurs |
| Charte du groupe | Tous (lecture), administrateurs (modification) |
| Journal de modération | Administrateurs et modérateurs |
| Certification du groupe | Administrateurs |

- R-300 : quitter le groupe demande une confirmation.
- R-301 : le dernier administrateur ne peut pas quitter le groupe sans avoir désigné un autre administrateur.

---

## 3. Onglet « Projets »

Affiche les projets ouverts auxquels l'utilisateur a accès.

**Contenu d'une carte projet**

| Élément | Description |
| --- | --- |
| Nom | Nom du projet |
| Ligne d'information | L'action attendue la plus urgente, sinon le nombre de sujets en cours ou le dernier événement |
| Indicateur | Bulle d'action attendue ou de nouveauté, avec les mêmes règles que l'écran d'accueil |
| Accès restreint | Mention des sous-groupes concernés (ex. « Secteur A »), visible uniquement par les administrateurs et modérateurs |

**Tri**

1. Projets avec une action attendue, du plus urgent au moins urgent.
2. Autres projets, par dernière activité.

**Règles**

- R-310 : un appui sur la carte ouvre la page du projet.
- R-311 : les projets auxquels l'utilisateur n'a pas accès sont invisibles pour lui.
- R-312 : état vide : « Aucun projet en cours. » Pour les administrateurs et modérateurs, le texte invite à créer un projet avec le bouton « + ».

---

## 4. Onglet « Projets clos »

Affiche les projets clos auxquels l'utilisateur a accès, avec la même présentation que les projets ouverts.

- R-320 : un projet clos est en **lecture seule** : aucune contribution, aucun vote, aucune modification.
- R-321 : un projet est clos par un administrateur ou un modérateur.
- R-322 : un projet clos peut être rouvert par un administrateur ou un modérateur.
- R-323 : les projets clos sont triés par date de clôture, du plus récent au plus ancien.
- R-324 : une barre de recherche permet de retrouver un projet clos par son nom ou son contenu.
- R-325 : la carte affiche la date de clôture et un résumé (ex. « 3 sujets validés, 1 rejeté »).

---

## 5. Onglet « Participants »

### 5.1 Deux vues

| Vue | Affichage |
| --- | --- |
| Par utilisateur | Liste des membres, avec pour chacun ses rôles (administrateur, modérateur) et ses sous-groupes sous forme de badges |
| Par sous-groupe | Liste des sous-groupes ; un appui sur un sous-groupe affiche ses membres |

Un sélecteur en haut de l'onglet permet de passer d'une vue à l'autre.

### 5.2 Visibilité

| Information | Membres | Modérateurs | Administrateurs |
| --- | :---: | :---: | :---: |
| Liste des membres (noms) | ✅ | ✅ | ✅ |
| Rôles (administrateur, modérateur) | ✅ | ✅ | ✅ |
| Sous-groupes et leurs membres | ❌ | ✅ | ✅ |
| Vue par sous-groupe | ❌ | ✅ | ✅ |
| Demandes d'adhésion en attente | ❌ | ❌ | ✅ |
| Bouton « Inviter » | ❌ | ❌ | ✅ |

Pour un simple membre, l'onglet affiche uniquement la liste des membres avec leurs rôles.

### 5.3 Sous-groupes

Les sous-groupes permettent de regrouper des membres (ex. « Secteur A », « Secteur B », « Commission voirie ») pour gérer plus facilement l'accès aux projets.

- R-330 : les sous-groupes sont créés, renommés et supprimés par les administrateurs.
- R-331 : un membre peut appartenir à plusieurs sous-groupes, ou à aucun.
- R-332 : les sous-groupes sont visibles uniquement par les administrateurs et les modérateurs.
- R-333 : supprimer un sous-groupe ne supprime pas ses membres ; un avertissement indique les projets dont l'accès sera modifié.

### 5.4 Gestion des membres (administrateurs)

- **Demandes d'adhésion en attente** : affichées en haut de l'onglet, avec les boutons « Accepter » et « Refuser ».
- **Inviter** : générer un QR code ou un lien d'invitation, ou envoyer une invitation par e-mail.
- **Menu d'un membre** : attribuer un rôle, ajouter à un sous-groupe ou l'en retirer, suspendre. *Tranche 17 : l'attribution d'un rôle est faite — on ouvre le membre (son nom, dans l'onglet Membres ; une phrase l'indique à l'administrateur) pour atteindre la section « Rôle dans le groupe » de sa fiche (choix du rôle, page de confirmation). Les sous-groupes et la suspension depuis la fiche restent à faire (la suspension reste dans le centre de modération).*

---

## 6. Accès aux projets

Lors de la création ou de la modification d'un projet, l'administrateur ou le modérateur choisit qui y a accès.

| Mode d'accès | Description |
| --- | --- |
| Tout le groupe | Tous les membres actifs (par défaut) |
| Sous-groupes | Un ou plusieurs sous-groupes |
| Membres individuels | Des membres choisis un par un |

Les modes « Sous-groupes » et « Membres individuels » peuvent être combinés (ex. Secteur A + deux membres du Secteur B).

- R-340 : les calculs de seuils et de quorum (vote d'intérêt, vote final) portent sur **les membres ayant accès au projet**, et non sur tous les membres du groupe.
- R-341 : seuls les membres ayant accès au projet reçoivent ses notifications.
- R-342 : un membre ajouté à un sous-groupe obtient immédiatement l'accès aux projets de ce sous-groupe ; un membre retiré le perd, mais ses contributions passées restent visibles.
- R-343 : les administrateurs ont accès à tous les projets du groupe.

---

## 7. Bouton « + »

Le contenu du menu dépend du rôle de l'utilisateur.

| Option | Administrateur | Modérateur | Membre | Disponibilité |
| --- | :---: | :---: | :---: | --- |
| Nouveau projet | ✅ | ✅ | ❌ | V1 |
| Proposer un sujet | ✅ | ✅ | ✅ | V1 |
| Annonce | ✅ | ✅ | ❌ | V1 |
| Événement | ✅ | ✅ | ❌ | V1 |
| Sondage rapide | ✅ | ✅ | ❌ | V1 |
| Voyage | Groupes de type Vacances uniquement | | | Bientôt disponible |

**Description des options**

- **Projet** : thème ou chantier qui regroupe des sujets de débat.
- **Sujet** : question soumise au groupe, rattachée à un projet. Après « Proposer un sujet », l'utilisateur choisit le projet concerné.
- **Annonce** : information descendante, sans débat (« Coupure d'eau jeudi matin »).
- **Événement** : réunion publique, fête, journée de nettoyage, avec date, lieu et inscription.
- **Sondage rapide** : petite décision qui ne demande pas tout le processus de débat (« Quelle date pour la réunion ? »).

**Validation des sujets proposés par les membres**

- R-350 : un sujet proposé par un membre passe d'abord en statut « En attente de validation » et n'est visible que par son auteur, les administrateurs et les modérateurs.
- R-351 : un administrateur ou un modérateur valide le sujet (il devient visible par les membres du projet) ou le refuse.
- R-352 : un refus est accompagné d'un **motif obligatoire**, envoyé à l'auteur.
- R-353 : l'auteur est notifié de la décision dans les deux cas.
- R-354 : les sujets proposés par les administrateurs et modérateurs sont publiés directement.

- R-360 : si l'utilisateur ne dispose que d'une seule option, le « + » l'ouvre directement, sans menu intermédiaire.
- R-361 : l'option « Voyage » n'apparaît que dans les groupes de type Vacances (hors V1).

---

## 8. Accessibilité

- Les onglets sont annoncés comme tels par les lecteurs d'écran, avec l'onglet actif indiqué.
- Chaque carte projet est annoncée en une phrase : nom, action attendue ou nombre de sujets, indicateur.
- Les badges de sous-groupes sont lus comme du texte (« Sous-groupes : Secteur A, Commission voirie »).
- Le sélecteur de vue (par utilisateur / par sous-groupe) est un contrôle accessible au clavier et au lecteur d'écran.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 9. Impacts sur les autres documents

- **Spécification fonctionnelle, section 3 (rôles)** : les modérateurs peuvent créer et clore des projets, valider ou refuser les sujets proposés ; les administrateurs gèrent les sous-groupes.
- **Spécification fonctionnelle, section 5 (cycle de vie d'un sujet)** : ajouter l'étape « En attente de validation » avant « Proposé » pour les sujets des membres.
- **Spécification fonctionnelle, sections 5.2 et 5.5** : les seuils et le quorum sont calculés sur les membres ayant accès au projet (R-340).
- **Spécification fonctionnelle, section 1 (périmètre)** : ajouter au périmètre V1 les sous-groupes, les annonces, les événements et les sondages rapides.
- **Spécification fonctionnelle (nouvelles sections)** : décrire les règles des annonces, des événements et des sondages rapides (qui peut les voir, notifications, inscriptions, durée des sondages, résultats).
