# Interface — Page sujet

*Version 0.2 — 1er octobre 2026 — document de travail*

La page sujet est le cœur de l'application : c'est là que les membres débattent, votent et suivent la réalisation d'une décision. Elle s'affiche quand l'utilisateur ouvre un sujet depuis la page projet ou depuis une notification. Elle est commune au web (SvelteKit) et au mobile (Flutter).

---

## 1. Principe : une page qui s'adapte à l'étape

Le haut de la page est toujours identique (titre, frise, description). Le **contenu principal change selon l'étape** du sujet, car l'utilisateur n'a pas besoin de la même chose pendant le débat, le vote ou la réalisation.

| Étape | Contenu principal | Action principale |
| --- | --- | --- |
| En attente de validation | La proposition et son statut | Valider ou refuser (administrateurs, modérateurs) |
| Faut-il en discuter ? | La question et sa description, sans discussion | Oui / Non |
| Débat | La balance des arguments, questions, problèmes et choix | Participer |
| Vote | Ce que le débat a retenu, et le vote | Voter |
| Réalisation | La décision, les responsables et les tâches | Je peux aider |
| Terminé | Le bilan | Aucune |
| Pas retenu / Refusé au vote | Le résultat et ses raisons | Aucune |

- R-600 : la frise sert aussi de navigation : un appui sur une étape passée affiche ce qui s'y est passé (résultats du vote d'intérêt, arguments du débat, résultats du vote final), en lecture seule.
- R-601 : un appui sur l'étape en cours ou à venir affiche son explication (« Comment ça marche »).

---

## 2. Partie fixe (haut de page)

```
┌─────────────────────────────────┐
│ (←) Zone d'apiculture ?      (⋯) │
│ ●━━━●━━━◉───○───○                │
│ Débat en cours · encore 5 jours  │
│ [? Comment ça marche]            │
├─────────────────────────────────┤
│ Devrait-on créer une zone        │
│ d'apiculture près du lac ?       │
│ Proposé par Marie D. [Lire +]    │
│ 📎 2 photos · Règles du débat    │
└─────────────────────────────────┘
```

| Élément | Description |
| --- | --- |
| Flèche de retour | Retour à la page projet (ou à l'écran précédent si ouvert depuis une notification) |
| Titre | Titre court du sujet |
| Bouton « ⋯ » | Menu du sujet (section 9) |
| Frise | Étapes du sujet, l'étape en cours mise en évidence, les étapes sautées grisées |
| Ligne d'état | Étape en cours et temps restant, en langage courant |
| « Comment ça marche » | Explication de l'étape en une ou deux phrases |
| Question complète | Énoncé du sujet, description repliée au-delà de trois lignes |
| Auteur | « Proposé par *nom* », ou « Proposé par un membre » en mode anonyme |
| Pièces jointes | Photos et documents, avec aperçu |
| Règles du débat | Lien vers les règles du sujet en langage courant |

**Exemple de texte « Règles du débat »**

> Ce débat dure 21 jours, jusqu'au 25 octobre.
> Ensuite, un vote aura lieu pendant 7 jours.
> Pour que le résultat compte, au moins 20 personnes devront voter.
> Les participations sont publiées avec le nom de leur auteur, mais les votes sont toujours secrets.
> Ces règles ne peuvent plus être modifiées.

---

## 3. Étape « En attente de validation »

Visible uniquement par l'auteur, les administrateurs et les modérateurs (R-350).

- Pour l'auteur : « Votre proposition est en attente de validation. Vous serez prévenu de la décision. » L'auteur peut modifier ou retirer sa proposition tant qu'elle n'est pas validée.
- Pour les administrateurs et modérateurs : boutons « Valider » et « Refuser » ; le refus demande un motif obligatoire (R-352).

---

## 4. Étape « Faut-il en discuter ? »

```
┌─────────────────────────────────┐
│ Ce sujet mérite-t-il d'être      │
│ débattu par le village ?         │
│                                 │
│     [ 👍 Oui ]   [ 👎 Non ]       │
│                                 │
│ Votre avis jusqu'au 12 octobre   │
│ 34 personnes ont déjà répondu    │
└─────────────────────────────────┘
```

- R-610 : aucune discussion n'est possible à cette étape (R-11 à R-14 de la spécification).
- R-611 : le nombre de participants est visible, mais pas la répartition Oui / Non, jusqu'à la fin du vote.
- R-612 : l'utilisateur peut modifier sa réponse jusqu'à l'échéance.

---

## 5. Étape « Débat »

### 5.1 Les quatre éléments du débat

| Élément | Rôle | Exemple | Mécanique |
| --- | --- | --- | --- |
| **Argument** | Donner une raison pour ou contre | « Ça protège les abeilles » | Orientation Pour ou Contre ; réactions « D'accord » / « Pas d'accord » ; réponses courtes ; pas de clôture propre |
| **Question** | Obtenir une information | « Où sera la zone ? » | Réponses soutenues ; clôture selon la spécification (6.2) |
| **Problème** | Trouver une solution | « Comment protéger les enfants des piqûres ? » | Solutions soutenues ; clôture selon la spécification (6.3) |
| **Dilemme** | Choisir entre des options | « Près du lac ou près de l'école ? » | Arguments par option, vote ; clôture selon la spécification (6.4) |

- R-620 : l'Argument est l'élément le plus léger : il vit pendant toute la durée du débat et se clôture avec lui.
- R-621 : un Argument tient en une phrase (proposition : 200 caractères maximum), avec un détail facultatif.

### 5.2 Structure de la page en phase de débat

```
┌─────────────────────────────────┐
│ VOTRE AVIS POUR L'INSTANT        │
│ [👍 Pour] [👎 Contre] [🤷 Sans avis]│
├─────────────────────────────────┤
│ 🤝 POINTS D'ACCORD               │
│ « Éloigner les ruches de l'école »│
│ Approuvé dans les deux camps     │
├─────────────────────────────────┤
│ 👍 POUR (5)                      │
│ ▸ Protège les abeilles   👍 24   │
│ ▸ Miel pour la fête      👍 11   │
│ ▸ Voir les 3 autres              │
│ 👎 CONTRE (4)                    │
│ ▸ Risque pour les enfants 👍 19  │
│ ▸ Voir les 3 autres              │
├─────────────────────────────────┤
│ ❓ QUESTIONS (2) · 1 sans réponse │
│ 🔧 PROBLÈMES À RÉSOUDRE (1)       │
│ ⚖️ CHOIX À FAIRE (1)             │
├─────────────────────────────────┤
│        [ + Participer ]          │
└─────────────────────────────────┘
```

Ordre des blocs : avis de l'utilisateur, points d'accord, balance Pour / Contre, questions, problèmes, choix à faire, bouton « Participer ».

### 5.3 Avis de l'utilisateur sur le sujet

- R-630 : l'utilisateur donne son avis général sur le sujet en un appui : Pour, Contre ou Sans avis. C'est facultatif.
- R-631 : l'avis est modifiable pendant tout le débat. Le premier avis donné et le dernier avis avant la clôture sont conservés pour mesurer l'évolution des opinions.
- R-632 : **la répartition des avis n'est visible qu'après avoir donné le sien** (« Sans avis » compte comme un avis donné).
- R-633 : l'administrateur peut, dans les options avancées, **masquer complètement la répartition** jusqu'à la fin du débat.
- R-634 : l'avis individuel d'un membre n'est jamais affiché aux autres ; seule la répartition globale l'est.

### 5.4 Points d'accord

Les points d'accord sont les arguments approuvés à la fois par les membres plutôt Pour et par les membres plutôt Contre.

- R-640 : un argument devient un point d'accord s'il obtient au moins 60 % de « D'accord » parmi les membres d'avis Pour **et** au moins 60 % parmi les membres d'avis Contre, avec au moins 5 réactions dans chaque camp (proposition).
- R-641 : trois points d'accord au maximum sont affichés, les plus consensuels en premier ; un lien « Voir tous les points d'accord » affiche les autres.
- R-642 : le bloc n'apparaît pas tant qu'aucun argument ne remplit les conditions.
- R-643 : les points d'accord sont repris dans le compte rendu.
- R-644 : les points d'accord s'affichent automatiquement dès que les conditions sont remplies, avec la mention « En cours » : ils peuvent encore évoluer selon les réactions.
- R-645 : un modérateur ou un administrateur peut **valider** un point d'accord avant la fin du débat, lorsque tous les participants du débat ont réagi à l'argument. Le point d'accord affiche alors la mention « Validé » et ne change plus.
- R-646 : à la clôture du débat, les points d'accord encore « En cours » qui remplissent toujours les conditions sont validés automatiquement ; les autres disparaissent.

### 5.5 Balance Pour / Contre

- R-650 : les arguments Pour et Contre sont présentés côte à côte sur grand écran, l'un sous l'autre sur téléphone.
- R-651 : **chaque côté affiche le même nombre d'arguments au départ** (les trois plus soutenus de chaque côté), quel que soit le nombre total, pour éviter que le camp le plus actif domine visuellement. Un lien « Voir les X autres » affiche la suite.
- R-652 : chaque argument affiche son nombre de « D'accord » ; le nombre de « Pas d'accord » est visible dans le détail de l'argument.
- R-653 : les seules réactions possibles sont « D'accord » et « Pas d'accord » (pas d'émojis ni de « J'aime »).
- R-654 : les réactions individuelles ne sont pas publiques : seuls les totaux sont affichés.

**Détail d'un argument**

- L'argument, son détail éventuel, son auteur (ou « Membre anonyme »).
- Les boutons « D'accord » et « Pas d'accord », avec les totaux.
- Les réponses, sur **un seul niveau** (on ne répond pas à une réponse), limitées en longueur (proposition : 300 caractères).
- R-655 : une réponse ne peut pas recevoir de réactions ni de réponses.

**Modifier un argument**

- R-656 : l'auteur peut modifier son argument **tant qu'il n'a reçu aucune réaction ni réponse**.
- R-657 : dès qu'il a reçu une réaction ou une réponse, l'argument ne peut plus être modifié, pour que les réactions restent fidèles à ce qui a été écrit.
- R-658 : l'auteur peut alors **préciser son argument** : il crée un nouvel argument relié au premier. Les deux restent visibles, chacun avec ses réactions, et l'ancien affiche « Précisé par son auteur · Voir la nouvelle version ».
- R-659 : l'auteur peut retirer son argument ; s'il avait reçu des réactions, il reste visible avec la mention « Retiré par son auteur », sans son texte, pour conserver la cohérence du débat.

### 5.6 Questions, problèmes et choix à faire

Chaque section affiche le nombre d'éléments et, quand c'est utile, ce qui a besoin d'aide :

| Section | Mention d'aide |
| --- | --- |
| Questions | « 1 sans réponse » |
| Problèmes à résoudre | « 1 sans solution » |
| Choix à faire | « Vote en cours » |

Chaque ligne affiche le titre, le statut en une icône et un mot (« Répondue », « En attente », « Résolu », « Vote en cours ») et le nombre de contributions. Un appui ouvre la page de l'élément (fiche « Page sous-débat », à rédiger).

- R-660 : dans chaque section, les éléments qui ont besoin d'aide s'affichent en premier.

### 5.7 Participer

**Parcours**

1. Appui sur « Participer ».
2. Choix de l'intention :

```
Que voulez-vous faire ?

 👍  Donner une raison d'être POUR
 👎  Donner une raison d'être CONTRE
 ❓  Poser une question
 🔧  Signaler un problème à résoudre
 ⚖️  Proposer un choix entre plusieurs options
```

3. Saisie d'une seule phrase, avec un exemple dans le champ (« Par exemple : Ça protège les abeilles »). Les détails sont facultatifs. Pour un choix, saisie des options (2 à 4).
4. Pendant la saisie, les contributions similaires s'affichent : « Quelqu'un a déjà dit quelque chose de proche. Voulez-vous plutôt le soutenir ? » avec un bouton « Soutenir ».
5. Si le mode d'anonymat est mixte : choix « Publier avec mon nom » ou « Publier anonymement ».
6. Publication, puis retour sur la page avec la nouvelle contribution mise en évidence quelques secondes.

| Intention | Élément créé |
| --- | --- |
| Raison d'être pour | Argument, orientation Pour |
| Raison d'être contre | Argument, orientation Contre |
| Poser une question | Question |
| Signaler un problème | Problème |
| Proposer un choix | Dilemme |

- R-670 : le vocabulaire technique (Argument, Question, Problème, Dilemme) n'apparaît jamais dans le parcours de participation.
- R-671 : les contributions sont publiées directement ; la modération se fait après publication (signalements, R-70 à R-75).
- R-672 : un membre qui participe ou réagit suit automatiquement le sujet.

### 5.8 Débat très actif

- R-680 : un filtre « Nouveautés depuis ma dernière visite » met en évidence les contributions récentes.
- R-681 : au-delà de 20 contributions, une barre de recherche apparaît.
- R-682 : les modérateurs peuvent **fusionner deux contributions en doublon** : les soutiens et réactions s'additionnent, les réponses sont regroupées, et les auteurs sont notifiés.
- R-683 : en temps réel, les nouvelles contributions ne s'insèrent pas sous les yeux de l'utilisateur ; un bandeau « 3 nouvelles contributions · Afficher » lui laisse le contrôle.

---

## 6. Étape « Vote »

```
┌─────────────────────────────────┐
│ CE QUE LE DÉBAT A RETENU         │
│ · 🤝 Éloigner les ruches de l'école│
│ · ✓ La zone sera au nord du lac  │
│ · ⚖️ Choix retenu : près du lac  │
│ [Lire le compte rendu complet]   │
├─────────────────────────────────┤
│ Proposition soumise au vote :    │
│ Créer une zone d'apiculture au   │
│ nord du lac, loin de l'école.    │
│                                 │
│ [ 👍 Pour ] [ 👎 Contre ] [ Abstention ]│
│ Ajouter un commentaire (facultatif)│
│                                 │
│ Le vote se termine demain à 18 h │
│ Il faut encore 6 votes pour que  │
│ le résultat compte  ▓▓▓▓▓▓▓░░    │
└─────────────────────────────────┘
```

- R-690 : le bloc « Ce que le débat a retenu » résume le compte rendu en quelques lignes (points d'accord, réponses et solutions retenues, choix tranchés) ; le compte rendu complet est accessible par un lien.
- R-691 : la jauge de participation est visible, avec un texte en langage courant ; **les résultats restent cachés jusqu'à la fin** (R-27).
- R-692 : après le vote : « Vous avez voté Pour · Modifier jusqu'à demain 18 h » (R-26).
- R-693 : la confirmation du vote s'affiche quelques secondes avec un lien « Annuler » (R-412).
- R-694 : l'utilisateur peut consulter les arguments du débat en appuyant sur l'étape « Débat » de la frise (R-600).

**À la clôture du vote**

- Résultat en clair : « Validé · 68 % pour · 112 votants » ou « Refusé au vote · 41 % pour · 98 votants ».
- Évolution des opinions entre le début du débat et la fin du vote.
- Commentaires de vote regroupés par réponse (R-28).

---

## 7. Étapes « Réalisation » et « Terminé »

**Réalisation**

- Bandeau de décision en une phrase : « Validé le 15 octobre · 68 % pour · 112 votants ».
- Responsables, avec leur photo.
- Tâches typées du sujet (fiche « Tâches typées »), avec les boutons « Je peux aider ».
- Nouvelles d'avancement avec photos, du plus récent au plus ancien.

**Terminé**

- Bilan du sujet : décision, tâches réalisées, nombre de participants, photo finale et message de conclusion facultatifs.
- La page est en lecture seule.

**Pas retenu ou Refusé au vote**

- Résultat du vote, commentaires regroupés par réponse pour comprendre les raisons.
- Date à partir de laquelle le sujet pourra être reproposé (R-14).

---

## 8. Notifications liées à la page

- Une notification « Le vote se termine demain » ouvre directement la page sujet sur le bloc de vote.
- Une notification « Nouvelle réponse à votre argument » ouvre directement le détail de l'argument.
- R-695 : l'utilisateur reçoit les notifications des sujets qu'il suit (R-672), selon ses paramètres.

---

## 9. Menu du sujet (« ⋯ »)

| Option | Visible par |
| --- | --- |
| Suivre / Ne plus suivre ce sujet | Tous |
| Historique du sujet | Tous |
| Signaler le sujet | Tous |
| Prolonger le débat (une fois, avec justification visible) | Administrateurs |
| Clore le débat et passer au compte rendu | Administrateurs |
| Fusionner des doublons | Administrateurs, modérateurs |
| Passer à l'étape suivante | Administrateurs |
| Masquer la répartition des avis (avant ouverture du débat) | Administrateurs |
| Valider un point d'accord | Administrateurs, modérateurs |
| Restreindre la participation d'un membre | Administrateurs, modérateurs |

**Restreindre la participation d'un membre**

Il n'y a pas de limite au nombre de contributions par membre : un membre actif fait vivre le débat et entraîne les autres. En cas d'abus, les administrateurs et modérateurs peuvent restreindre la participation d'un membre.

| Réglage | Options |
| --- | --- |
| Portée | Ce sujet, ou tout le projet |
| Durée | 1 jour, 3 jours, 7 jours, jusqu'à la fin du débat, ou jusqu'à la clôture du projet |
| Effet | Le membre peut lire et voter, mais ne peut plus publier d'arguments, de questions, de problèmes, de choix ni de réponses |

- R-696 : la restriction demande un **motif obligatoire**, envoyé au membre concerné.
- R-697 : le membre voit sur la page un message clair : « Votre participation est suspendue jusqu'au *date* », avec le motif.
- R-698 : la restriction ne retire jamais le droit de vote.
- R-699 : chaque restriction est inscrite dans le journal de modération (R-74) et peut être levée à tout moment.

---

## 10. Vocabulaire de la page

| Terme technique | Texte affiché |
| --- | --- |
| Argument Pour / Contre | Raison d'être pour / contre |
| Dilemme | Choix à faire |
| Problème | Problème à résoudre |
| Vote d'avis | Votre avis pour l'instant |
| Quorum | Nombre de votes nécessaires pour que le résultat compte |
| Point de consensus | Point d'accord |
| Fusion de doublons | Regroupement de participations identiques |

---

## 11. Accessibilité

- La frise est lue en texte : « Étape 3 sur 5 : débat en cours, encore 5 jours. »
- Chaque bloc (avis, points d'accord, pour, contre, questions, problèmes, choix) est un titre de niveau 2, pour naviguer rapidement par titres.
- Sur téléphone, la balance est lue dans l'ordre : tous les arguments Pour, puis tous les arguments Contre.
- Les boutons « D'accord » et « Pas d'accord » annoncent leur état (« D'accord, sélectionné, 24 personnes »).
- Le bandeau « nouvelles contributions » est annoncé discrètement, sans déplacer le focus.
- La jauge de participation est accompagnée de son texte (« Il faut encore 6 votes »).
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 12. Impacts sur les autres documents

- **Spécification fonctionnelle, section 6** : ajouter l'**Argument** comme quatrième élément du débat (orientation Pour ou Contre, réactions D'accord / Pas d'accord, réponses sur un seul niveau, clôture avec le débat).
- **Spécification fonctionnelle, section 6.1** : préciser l'avis général sur le sujet (R-630 à R-634) en plus du vote d'avis par sous-débat, et la visibilité de la répartition après avoir donné son avis.
- **Spécification fonctionnelle, section 5.4** : intégrer les points d'accord au compte rendu (R-643).
- **Spécification fonctionnelle, section 11** : ajouter les paramètres « Seuil des points d'accord » et « Masquer la répartition des avis ».
- **Spécification fonctionnelle, section 8 (modération)** : ajouter la restriction de participation d'un membre (section 9 de cette fiche).

---

## 13. Décisions

- **Q-40 (décidé)** : un argument est modifiable tant qu'il n'a reçu aucune réaction ni réponse ; ensuite, son auteur peut le préciser par un nouvel argument relié au premier (R-656 à R-659).
- **Q-41 (décidé)** : pas de limite au nombre de contributions par membre ; en cas d'abus, les administrateurs et modérateurs peuvent restreindre la participation d'un membre sur un sujet ou un projet, pour une durée choisie (section 9).
- **Q-42 (décidé)** : les points d'accord s'affichent automatiquement en « En cours » ; un modérateur peut les valider avant la fin du débat quand tous les participants ont réagi, et ils sont validés automatiquement à la clôture (R-644 à R-646).

---

## 14. Sur téléphone (application mobile, tranche 16)

L'application mobile affiche la même page, adaptée à l'étape, avec les mêmes règles que le web :

- **Disponible sur mobile** : lecture du sujet à chaque étape ; vote d'intérêt ; avis général ; balance Pour / Contre (trois par camp, « Voir les autres ») ; donner une raison d'être (avec « Publier anonymement » en mode Mixte seulement, et le texte « publiée sous Membre N » en mode Anonyme) ; réagir, répondre, modifier, préciser, retirer, signaler ; questions ; problèmes et solutions ; choix à faire (vote simple ou par approbation) ; points d'accord et compte rendu en lecture ; vote final secret ; proposer un sujet ; créer un projet (administrateurs et modérateurs) ; actions d'administration existantes (valider ou refuser une proposition, ouvrir le vote d'intérêt ou le débat, clore le débat, valider un point d'accord, clore une question ou un problème, masquer un commentaire de vote final, signaler une erreur du compte rendu).
- **Reste sur le web** : suivi de la réalisation (tâches, responsables), fiche d'un membre, centre de modération et sanctions, historique et suivi du sujet, prolongation du débat, changement du mode d'anonymat d'un sujet, démarrage anticipé du vote d'un choix, retrait de lignes et approbation du compte rendu.
- **Anonymat** : les libellés d'auteur sont identiques à ceux du web (« Vous », « Vous (Membre N) », « Membre N », « Membre anonyme », « Un membre du groupe »). Aucun identifiant ni lien de fiche n'est affiché.
- **Secret** : la valeur d'un vote n'est conservée nulle part (ni disque, ni journal, ni adresse) ; elle disparaît avec l'écran. Le résultat du vote final n'apparaît qu'à la clôture ; pendant le dépouillement l'application dit « Le dépouillement est en cours, rien n'est perdu. Réessayez dans un instant. »
- **Pas de mode hors ligne** : en cas de coupure, le contenu déjà affiché reste avec l'heure de sa dernière lecture, le texte saisi est conservé le temps de l'écran, et une création n'est jamais renvoyée sans que l'utilisateur ait d'abord vérifié qu'elle n'a pas déjà été enregistrée.
