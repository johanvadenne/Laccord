# Interface — Écran d'accueil

*Version 0.2 — 30 septembre 2026 — document de travail*

L'écran d'accueil est le premier écran affiché après la connexion. Il présente la liste des groupes de l'utilisateur et met en avant les actions qui l'attendent. Il est commun au web (SvelteKit) et au mobile (Flutter).

---

## 1. Structure de l'écran

```
┌─────────────────────────────────┐
│ [QR]      Mes groupes      (👤) │  ← En-tête
├─────────────────────────────────┤
│ ┌─────────────────────────────┐ │
│ │ [Logo] Village de Saint-X  ❗2│ │  ← Action attendue
│ │ Vote : zone d'apiculture,   ⋯│ │
│ │ se termine demain            │ │
│ └─────────────────────────────┘ │
│ ┌─────────────────────────────┐ │
│ │ [Logo] Association Vélo    ●5│ │  ← Nouveautés
│ │ Nouvelle réponse dans       ⋯│ │
│ │ « Parcours du dimanche »     │ │
│ └─────────────────────────────┘ │
│ ┌─────────────────────────────┐ │
│ │ [Logo] Comité des fêtes     ⋯│ │  ← Rien de nouveau
│ │ Aucune nouveauté             │ │
│ └─────────────────────────────┘ │
│                                 │
│                            (+)  │  ← Bouton de création
└─────────────────────────────────┘
```

---

## 2. En-tête

| Élément | Position | Action |
| --- | --- | --- |
| Bouton « Scanner un QR code » | Gauche | Ouvre l'appareil photo pour rejoindre un groupe par QR code |
| Titre « Mes groupes » | Centre | Aucune |
| Photo de profil | Droite | Ouvre la page des paramètres de l'utilisateur |

- R-200 : si l'utilisateur n'a pas de photo, ses initiales sont affichées dans un cercle.
- R-201 : sur le web, le bouton QR code propose aussi de saisir un code d'invitation, l'appareil photo n'étant pas toujours disponible.

---

## 3. Bloc d'un groupe

Chaque groupe est présenté dans un bloc rectangulaire, empilé verticalement.

**Contenu du bloc**

| Élément | Description |
| --- | --- |
| Logo | Logo du groupe, ou son initiale sur une couleur de fond si aucun logo |
| Nom | Nom du groupe, sur une ou deux lignes maximum |
| Ligne d'information | L'action attendue la plus urgente, ou à défaut le dernier événement |
| Indicateur | Bulle de notification (voir section 5) |
| Bouton « ⋯ » | Ouvre le menu du groupe (voir section 6) |
| Épingle | Petite icône affichée si le groupe est épinglé |

**Exemples de lignes d'information**

| Situation | Texte affiché |
| --- | --- |
| Vote final ouvert | « Vote : zone d'apiculture, se termine demain » |
| Vote d'intérêt ouvert | « Votre avis : faut-il débattre de l'espace détente ? » |
| Responsable désigné | « Vous êtes responsable : aménagement du lac » |
| Nouvelle contribution | « Nouvelle réponse dans "Parcours du dimanche" » |
| Résultat publié | « Résultat : la zone d'apiculture est validée » |
| Aucune nouveauté | « Aucune nouveauté » |

- R-210 : un appui (ou un clic) sur le bloc ouvre le groupe.
- R-211 : si plusieurs actions sont attendues, la ligne affiche la plus urgente (échéance la plus proche) et le nombre total d'actions est indiqué dans la bulle.

---

## 4. Tri des groupes

Les groupes sont triés en trois niveaux :

1. **Groupes épinglés**, dans l'ordre choisi par l'utilisateur.
2. **Groupes avec une action attendue**, du plus urgent (échéance la plus proche) au moins urgent.
3. **Autres groupes**, par date de dernière activité de l'utilisateur dans le groupe (la plus récente en premier).

- R-220 : un groupe épinglé reste en haut même sans action attendue ; son indicateur d'action reste visible.
- R-221 : la liste se met à jour en temps réel (SSE) : un groupe remonte automatiquement si une action est attendue.
- R-222 : pour éviter que les blocs bougent sous le doigt de l'utilisateur, un changement d'ordre en temps réel n'est appliqué qu'au retour sur l'écran ou après un rafraîchissement. Une mise à jour du contenu d'un bloc (ligne d'information, bulle) reste immédiate.
- R-223 : un geste « tirer vers le bas » rafraîchit la liste sur mobile.
- R-224 : l'utilisateur peut réordonner manuellement ses groupes épinglés : sur mobile, appui long sur la poignée du bloc puis glisser-déposer ; sur le web, glisser-déposer.
- R-225 : pour l'accessibilité, le réordonnancement est aussi possible sans glisser, via les actions « Monter » et « Descendre » du menu du groupe (et au lecteur d'écran).

---

## 5. Indicateurs de notification

Deux types d'indicateurs, distingués **par la forme ET par la couleur**, pour rester compréhensibles sans percevoir les couleurs.

| Type | Signification | Forme | Couleur par défaut |
| --- | --- | --- | --- |
| Action attendue | On attend quelque chose de l'utilisateur (voter, répondre, accepter une responsabilité) | Bulle avec un point d'exclamation et le nombre d'actions | Orange |
| Nouveauté | Il y a du nouveau, sans action requise | Bulle ronde avec le nombre de nouveautés | Bleu |

- R-230 : si un groupe a à la fois des actions et des nouveautés, seul l'indicateur d'action est affiché.
- R-231 : au-delà de 99, la bulle affiche « 99+ ».
- R-232 : les **nouveautés** disparaissent à l'ouverture du groupe.
- R-233 : les **actions attendues** restent affichées tant que l'action n'est pas faite ou que l'échéance n'est pas passée, même après l'ouverture du groupe.

---

## 6. Menu du groupe

**Ouverture** : appui long sur le bloc, ou appui sur le bouton « ⋯ ». Sur le web : clic sur « ⋯ » ou clic droit.

| Option | Effet |
| --- | --- |
| Marquer comme lu | Efface les nouveautés du groupe |
| Épingler en haut / Désépingler | Place le groupe en haut de la liste, ou l'en retire |
| Monter / Descendre | Change la position d'un groupe épinglé (visible uniquement pour les groupes épinglés) |
| Paramètres de notification | Ouvre les paramètres de notification de ce groupe |

- R-240 : « Marquer comme lu » efface les nouveautés mais pas les actions attendues. Si le groupe n'a que des actions attendues, l'option indique : « Les actions en attente restent affichées jusqu'à ce qu'elles soient faites. »
- R-241 : le menu est accessible aux lecteurs d'écran sous forme d'actions sur le bloc (sans appui long).
- R-242 : quitter un groupe n'est pas proposé dans ce menu, pour éviter une sortie accidentelle. Cette action se trouve uniquement dans les paramètres du groupe.

---

## 7. Bouton de création de groupe

Un bouton rond avec un « + », fixé en bas à droite de l'écran.

**Parcours**

1. L'utilisateur appuie sur le bouton « + ».
2. Une fenêtre s'ouvre : « Quel type de groupe voulez-vous créer ? »
3. Il choisit un type.
4. Il est redirigé vers la page de création de groupe, préconfigurée pour ce type.

**Types proposés dans la fenêtre**

| Type | Description courte | Disponibilité |
| --- | --- | --- |
| Village | Débattre et décider entre habitants | V1 |
| Association | Gérer les adhérents, les votes et les assemblées | Bientôt disponible |
| Vacances | Organiser un voyage à plusieurs | Bientôt disponible |
| Personnalisé | Choisir soi-même les fonctionnalités | Bientôt disponible |

- R-250 : les types non disponibles sont affichés mais désactivés, avec la mention « Bientôt disponible ».
- R-251 : tout utilisateur peut créer un groupe ; il en devient l'administrateur.
- R-253 : un groupe de type Village créé par un utilisateur est un groupe d'habitants **non certifié**. La certification officielle (groupe reconnu par la commune) est une démarche distincte, en cours de définition (voir Q-13).
- R-252 : le bouton ne doit jamais masquer le bas du dernier bloc : un espace suffisant est prévu en fin de liste.

---

## 8. États particuliers

| État | Affichage |
| --- | --- |
| Aucun groupe (nouvel utilisateur) | Illustration et texte : « Vous ne faites encore partie d'aucun groupe. » Deux boutons : « Scanner une invitation » et « Créer un groupe ». |
| Demande d'adhésion en attente | Bloc grisé avec la mention « En attente de validation par l'administrateur ». Non cliquable, sauf pour annuler la demande via le menu. |
| Demande d'adhésion refusée | Message unique à l'utilisateur, puis le bloc disparaît. |
| Chargement | Blocs de remplacement animés (squelettes), sans bloquer l'écran. |
| Hors ligne | Bandeau « Vous êtes hors ligne. Les informations peuvent ne pas être à jour. » La dernière liste connue reste affichée. |
| Erreur de chargement | Message clair et bouton « Réessayer ». |

---

## 9. Paramètres d'affichage des notifications (côté utilisateur)

Dans les paramètres de l'utilisateur, section « Affichage des notifications ».

| Paramètre | Options |
| --- | --- |
| Afficher les bulles de nouveautés | Activé / Désactivé |
| Afficher les bulles d'actions attendues | Activé / Désactivé |
| Palette de couleurs | Par défaut, Protanopie, Deutéranopie, Tritanopie, Contraste élevé, Personnalisée |
| Couleurs personnalisées | Choix de la couleur des nouveautés et des actions attendues |

- R-260 : les palettes proposées garantissent un contraste suffisant avec le fond (voir la fiche accessibilité).
- R-261 : en couleurs personnalisées, un aperçu est affiché et un avertissement apparaît si le contraste est insuffisant.
- R-262 : désactiver les bulles d'actions attendues affiche un rappel : « Vous risquez de manquer des votes. »

---

## 10. Accessibilité de l'écran

- **Lecteur d'écran** : chaque bloc est annoncé en une seule phrase, par exemple : « Village de Saint-X. Action attendue : vote sur la zone d'apiculture, se termine demain. 2 actions. Bouton. »
- **Actions sans geste** : le menu (Marquer comme lu, Épingler, Paramètres) est proposé comme action accessible sur chaque bloc.
- **Taille du texte** : l'écran s'adapte à la taille de texte choisie dans le téléphone ; les blocs s'agrandissent au lieu de couper le texte.
- **Zones tactiles** : le bouton « ⋯ », le bouton « + », la photo de profil et le bouton QR code font au moins 44 × 44 points (iOS) ou 48 × 48 dp (Android).
- **Animations** : les squelettes de chargement et les transitions sont réduits si l'utilisateur a activé « Réduire les animations ».
- **Clavier (web)** : les blocs sont atteignables avec la touche Tab dans l'ordre d'affichage, et le menu s'ouvre au clavier.

Les règles détaillées sont décrites dans la fiche « Accessibilité (RGAA) ».

---

## 11. Version web

- La liste est centrée avec une largeur maximale, pour rester lisible sur grand écran.
- Le bouton « + » reste en bas à droite de la zone de contenu.
- Le menu du groupe s'ouvre au clic sur « ⋯ » ou au clic droit.

---

## 12. Décisions et questions ouvertes

**Décisions**

- **Q-10 (décidé)** : tout utilisateur peut créer un groupe en V1. Un mécanisme de certification des groupes de village est à définir.
- **Q-11 (décidé)** : les groupes épinglés peuvent être réordonnés manuellement (R-224, R-225).
- **Q-12 (décidé)** : quitter un groupe se fait uniquement depuis les paramètres du groupe (R-242).

**Questions ouvertes**

- **Q-13** : comment certifier un groupe de village comme groupe officiel de la commune ? Pistes à l'étude : vérification par l'adresse e-mail officielle de la mairie, par ses coordonnées publiées dans l'annuaire de l'administration, ou par un document officiel ; un seul groupe certifié par commune ; badge « Groupe officiel ».
