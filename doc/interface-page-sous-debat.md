# Interface — Page sous-débat

*Version 0.2 — 1er octobre 2026 — document de travail*

La page sous-débat s'affiche quand l'utilisateur ouvre une Question, un Problème à résoudre ou un Choix à faire depuis la page sujet. C'est l'endroit où l'on **résout** quelque chose : obtenir une réponse, trouver une solution, trancher entre des options. Le détail d'un Argument est décrit dans la fiche « Page sujet » (section 5.5).

---

## 1. Structure commune

```
┌─────────────────────────────────┐
│ (←) Zone d'apiculture         (⋯) │  ← Retour au sujet
│ ❓ QUESTION · En attente          │  ← Type et statut en clair
├─────────────────────────────────┤
│ Où sera installée la zone ?      │  ← Énoncé
│ Posée par Jean M. · il y a 2 j   │
├─────────────────────────────────┤
│ [ Avis rapide, adapté au type ]  │
├─────────────────────────────────┤
│ [ Contenu propre au type ]       │
├─────────────────────────────────┤
│        [ Bouton d'action ]       │
└─────────────────────────────────┘
```

| Élément | Description |
| --- | --- |
| Flèche et nom du sujet | Fil d'Ariane : un appui ramène à la page sujet |
| Type et statut | En langage courant, avec icône (« ❓ Question · En attente ») |
| Énoncé | Titre et détail éventuel, avec pièces jointes |
| Auteur | Nom, ou « Membre anonyme » selon le mode d'anonymat |
| Avis rapide | Question adaptée au type (section 2) |
| Contenu propre au type | Réponses, solutions ou options (sections 3 à 5) |
| Bouton d'action | Libellé précis selon le type |
| Menu « ⋯ » | Section 8 |

**Libellés selon le type**

| Type | Nom affiché | Bouton d'action |
| --- | --- | --- |
| Question | Question | Répondre |
| Problème | Problème à résoudre | Proposer une solution |
| Dilemme | Choix à faire | Ajouter un avantage ou un inconvénient |

- R-700 : une fois le sous-débat clôturé, un bandeau d'issue s'affiche en haut (section 7) et la page passe en lecture seule.
- R-701 : les réponses aux contributions (réponses, solutions, avantages, inconvénients) se font sur un seul niveau, comme pour les arguments (R-655).
- R-702 : en temps réel, les nouvelles contributions s'annoncent par un bandeau « X nouvelles contributions · Afficher » (R-683).

---

## 2. Avis rapide selon le type

| Type | Question posée | Réponses |
| --- | --- | --- |
| Question | — | « Je me pose aussi la question » |
| Problème | « Est-ce un vrai problème selon vous ? » | Oui / Non / Je ne sais pas |
| Choix à faire | « Pour l'instant, vous penchez pour… » | Chaque option / Je ne sais pas |

- R-710 : l'avis rapide est facultatif et modifiable jusqu'à la clôture.
- R-711 : le premier avis et le dernier avis avant la clôture sont conservés pour mesurer l'évolution des opinions.
- R-712 : comme pour le sujet, la répartition des avis n'est visible qu'après avoir donné le sien (R-632), et peut être masquée par l'administrateur (R-633).
- R-713 : donner un avis rapide fait de l'utilisateur un « intéressé » : il suit le sous-débat et compte dans les seuils de clôture (R-45).

---

## 3. Question

### 3.1 Écran

```
┌─────────────────────────────────┐
│ ❓ QUESTION · Répondue            │
│ Où sera installée la zone ?      │
│ 🙋 12 personnes se posent aussi   │
│    cette question                │
├─────────────────────────────────┤
│ ✓ RÉPONSE RETENUE PAR L'AUTEUR   │
│ 🏛 Réponse de la mairie          │
│ Au nord du lac, à 200 m de       │
│ l'école. Plan joint.  📎          │
│ 💡 Cette réponse m'aide · 18     │
├─────────────────────────────────┤
│ AUTRES RÉPONSES (2)              │
│ ▸ Près du terrain de foot   · 3  │
│ ▸ Rien n'est encore décidé  · 1  │
├─────────────────────────────────┤
│          [ Répondre ]            │
└─────────────────────────────────┘
```

### 3.2 Règles

**Intérêt**

- R-720 : le bouton « Je me pose aussi la question » alimente un compteur visible : « 12 personnes se posent aussi cette question ».
- R-721 : les questions sont triées dans la page sujet en fonction de ce compteur (les plus demandées en premier), après celles sans réponse (R-660).

**Réponses**

- R-722 : une réponse contient un texte, et facultativement une pièce jointe (photo, document) ou un lien.
- R-723 : les membres soutiennent une réponse avec le bouton « Cette réponse m'aide ».
- R-724 : les réponses sont triées par soutien, la réponse retenue par l'auteur toujours en premier.

**Réponse officielle**

- R-725 : dans un **groupe certifié**, une réponse publiée par un administrateur au nom du groupe affiche le badge « Réponse de la mairie » (ou « Réponse de l'administration » selon le type de groupe).
- R-726 : l'administrateur choisit, au moment de répondre, s'il répond à titre officiel ou à titre personnel ; seule la réponse officielle porte le badge.
- R-726b : le badge officiel ne concerne que les **réponses à des questions** (information factuelle), jamais les arguments, solutions, avantages ou inconvénients.

**Discrétion des rôles**

Pour ne pas freiner la parole des membres, la hiérarchie reste discrète dans le débat.

- R-726c : en dehors du badge officiel, aucune contribution n'affiche de badge, de couleur ou de mise en avant liée au rôle de son auteur.
- R-726d : le rôle d'un membre (« Administrateur », « Modérateur ») n'est visible que dans sa fiche, en appuyant sur son nom.
- R-726e : les contributions des administrateurs et modérateurs sont classées comme celles des autres membres, selon leurs soutiens (hors réponse retenue par l'auteur).

**Clôture**

- R-727 : l'auteur retient une réponse avec le bouton « Cette réponse me convient ».
- R-728 : après 3 réponses ou 3 jours sans réponse retenue (proposition), l'auteur reçoit un rappel : « Une réponse vous convient ? Retenez-la. »
- R-729 : si l'auteur retient une réponse différente de la plus soutenue, les deux sont mises en avant (R-50).
- R-730 : les autres règles de clôture s'appliquent (spécification, section 6.2).

---

## 4. Problème à résoudre

### 4.1 Écran

```
┌─────────────────────────────────┐
│ 🔧 PROBLÈME À RÉSOUDRE · Ouvert   │
│ Comment protéger les enfants     │
│ des piqûres ?                    │
│ Vrai problème pour 78 % des avis │
├─────────────────────────────────┤
│ SOLUTIONS PROPOSÉES (3)          │
│ ┌─────────────────────────────┐ │
│ │ Clôture de 2 m autour des   │ │
│ │ ruches                       │ │
│ │ 👍 Me convient · 14          │ │
│ │ ▓▓▓▓▓▓▓░░ Encore 3 soutiens  │ │
│ │ pour la retenir              │ │
│ │ 💡 1 amélioration proposée   │ │
│ └─────────────────────────────┘ │
│ ▸ Panneaux d'information    · 6  │
│ ▸ Ruches loin des chemins   · 4  │
├─────────────────────────────────┤
│     [ Proposer une solution ]    │
└─────────────────────────────────┘
```

### 4.2 Règles

**Solutions**

- R-740 : une solution contient un titre court et un détail facultatif, avec pièce jointe ou lien facultatifs.
- R-741 : les membres soutiennent une solution avec le bouton « Me convient ».
- R-742 : chaque solution affiche une **jauge** vers le seuil de clôture, en langage courant : « Encore 3 soutiens pour la retenir » (seuil défini en spécification, section 6.3).
- R-743 : la solution la plus soutenue est affichée en grand ; les autres en lignes compactes.
- R-744 : les membres peuvent répondre à une solution sur un seul niveau, par exemple pour signaler une limite (« Une clôture coûte cher »).

**Améliorations**

- R-745 : un bouton « Proposer une amélioration » sur chaque solution crée une **nouvelle solution reliée** à la première (« Version améliorée de : Clôture de 2 m »).
- R-746 : la solution d'origine affiche « 💡 X améliorations proposées », avec un lien vers chacune.
- R-747 : les soutiens ne sont pas transférés automatiquement : chaque membre choisit la version qu'il préfère.

**Faire converger les améliorations**

Il n'y a pas de limite au nombre d'améliorations. Quatre mécanismes aident à aboutir à une solution claire :

- R-747b : **famille de solutions** : une solution et toutes ses améliorations s'affichent comme une seule carte, avec la version la plus soutenue en avant et les autres repliées dessous (« 3 autres versions »).
- R-747c : **améliorations proches** : pendant la saisie d'une amélioration, l'application affiche les améliorations similaires existantes : « Une amélioration proche existe déjà. Voulez-vous plutôt la soutenir ? »
- R-747d : **transfert de soutien en un appui** : les membres qui soutiennent une version sont notifiés de la publication d'une amélioration : « La solution que vous soutenez a été améliorée. Soutenir la nouvelle version ? » En acceptant, leur soutien passe à la nouvelle version.
- R-747e : **vote entre versions** : si une famille rassemble la majorité des soutiens du problème mais qu'aucune de ses versions n'atteint le seuil, l'application suggère au modérateur un vote rapide entre les versions de la famille (durée proposée : 3 jours).

**Suggestion de transformation en choix à faire**

- R-748 : si deux solutions recueillent chacune au moins 30 % des soutiens sans qu'aucune n'atteigne le seuil, pendant au moins 3 jours (proposition), l'application suggère au modérateur : « Deux solutions s'opposent. Les transformer en choix à faire ? »
- R-749 : la suggestion n'est jamais appliquée automatiquement ; le modérateur peut l'ignorer.

---

## 5. Choix à faire

### 5.1 Écran (phase de discussion)

```
┌─────────────────────────────────┐
│ ⚖️ CHOIX À FAIRE                  │
│ Discussion ◉──○ Vote ──○ Résultat│
│ Près du lac ou près de l'école ? │
├─────────────────────────────────┤
│ POUR L'INSTANT, VOUS PENCHEZ POUR│
│ [ Lac ] [ École ] [ Je ne sais pas ]│
├────────────────┬────────────────┤
│ 🌊 PRÈS DU LAC  │ 🏫 PRÈS DE      │
│                │ L'ÉCOLE        │
│ ✅ Avantages    │ ✅ Avantages    │
│ · Calme  · 12  │ · Pédagogique·8 │
│ ⚠️ Inconvénients│ ⚠️ Inconvénients│
│ · Loin · 5     │ · Enfants · 15 │
├────────────────┴────────────────┤
│ Vote à partir du 20 octobre      │
│ [ Ajouter un avantage ou un      │
│   inconvénient ]                 │
└─────────────────────────────────┘
```

### 5.2 Phases

Le choix à faire suit une petite frise interne : **Discussion → Vote → Résultat**.

- R-750 : la date de passage au vote est affichée dès la création (« Vote à partir du 20 octobre »).
- R-751 : le passage au vote se fait à cette date, ou plus tôt sur décision de l'auteur ou d'un modérateur.

### 5.3 Discussion : avantages et inconvénients

- R-752 : chaque option affiche ses **avantages** et ses **inconvénients**, côte à côte sur grand écran ; sur téléphone, les options sont empilées ou consultables par onglets.
- R-753 : le bouton « Ajouter un avantage ou un inconvénient » demande l'option concernée, puis le type (avantage ou inconvénient), puis une phrase.
- R-754 : les membres réagissent aux avantages et inconvénients avec « D'accord » / « Pas d'accord », comme pour les arguments.
- R-755 : comme pour la balance du sujet, chaque option affiche au départ le même nombre d'éléments (les trois plus soutenus), pour une comparaison équitable.
- R-756 : une option peut être ajoutée pendant la discussion par l'auteur ou un modérateur, dans la limite de 4 options en V1.

### 5.4 Vote

La méthode de vote dépend du nombre d'options.

| Nombre d'options | Méthode | Ce que fait le votant |
| --- | --- | --- |
| 2 | Vote simple | Choisit une option, ou « Les deux me conviennent », ou « Aucune ne me convient » |
| 3 ou 4 | Vote par approbation | Coche **toutes les options qui lui conviennent** (une, plusieurs ou toutes), ou choisit « Aucune ne me convient » |

**Pourquoi le vote par approbation à partir de 3 options** : avec le vote simple, les voix se dispersent entre options proches, et une option peut gagner sans être soutenue par la majorité (par exemple 35 % contre deux options proches à 33 % et 32 %). Le vote par approbation fait gagner l'option qui rassemble le plus, reste aussi simple qu'un vote classique, et donne un résultat lisible (« Convient à 70 % des votants »).

- R-756b : en vote par approbation, l'écran affiche une case « Me convient » par option, et le bouton « Aucune ne me convient » ; cocher toutes les options équivaut à « Toutes me conviennent ».
- R-756c : l'option gagnante est celle qui convient au plus grand nombre de votants.
- R-757 : les résultats restent cachés jusqu'à la fin du vote ; seule la participation est visible.
- R-758 : le vote est modifiable jusqu'à l'échéance.
- R-759 : si « Aucune ne me convient » recueille au moins 30 % des votes (proposition), l'application suggère au modérateur de **transformer le choix en problème à résoudre**, pour chercher une autre voie.
- R-760 : en vote simple, « Les deux me conviennent » ne compte pour aucune option dans le calcul du résultat, mais apparaît dans les résultats : il montre que le choix n'est pas clivant. En vote par approbation, cocher toutes les options compte pour chacune d'elles.

### 5.5 Résultat

- Option retenue et répartition des votes, en pourcentages et en nombre. En vote par approbation, chaque option affiche la part des votants à qui elle convient (« Convient à 70 % des votants ») ; le total peut dépasser 100 %.
- **Évolution des opinions** : « Au départ, 60 % penchaient pour le lac. Au vote, 72 %. »
- Part des réponses « Toutes me conviennent » et « Aucune ne me convient ».
- R-761 : en cas d'égalité, les règles de la spécification s'appliquent (prolongation puis « Sans conclusion »).

---

## 6. Transformations

- R-770 : l'ancien sous-débat affiche un bandeau : « Ce problème est devenu un choix à faire · Voir » (ou l'inverse).
- R-771 : le nouveau sous-débat affiche : « Issu du problème : *titre* · Voir ».
- R-772 : **Problème → Choix à faire** : le modérateur sélectionne les solutions qui deviennent les options (2 à 4) ; leurs soutiens sont repris comme préférence de départ des membres concernés.
- R-773 : **Choix à faire → Problème** : l'énoncé est reformulé par le modérateur ; les options deviennent des solutions proposées, et les avantages et inconvénients sont conservés en lecture dans l'ancien sous-débat.
- R-774 : les intéressés de l'ancien sous-débat deviennent intéressés du nouveau et sont notifiés (R-58).

---

## 7. Clôture et réouverture

**Bandeau d'issue**

| Type | Issue | Bandeau |
| --- | --- | --- |
| Question | Répondue | ✓ Répondue |
| Question | Sans réponse | Sans réponse |
| Problème | Résolu | ✓ Résolu : *solution retenue* |
| Problème | Non résolu | Non résolu |
| Choix à faire | Option retenue | ⚖️ Choix retenu : *option* (*pourcentage*) |
| Tous | Sans conclusion | Sans conclusion |
| Problème, Choix | Transformé | Devenu un *autre type* · Voir |

**Clôture par un modérateur**

- R-780 : après le délai d'inactivité (R-47), le modérateur clôture par une fenêtre simple : « Quelle est l'issue de cette discussion ? », avec les issues possibles du type.
- R-781 : il peut ajouter un commentaire expliquant sa décision, visible par tous sous le bandeau.

**Réouverture**

- R-782 : un modérateur peut rouvrir un sous-débat clôturé si une information nouvelle arrive, tant que le débat du sujet n'est pas clos. Le motif de réouverture est affiché.

---

## 8. Menu du sous-débat (« ⋯ »)

| Option | Visible par |
| --- | --- |
| Suivre / Ne plus suivre | Tous |
| Signaler | Tous |
| Modifier l'énoncé (tant qu'aucune contribution) | Auteur |
| Passer au vote (choix à faire) | Auteur, modérateurs |
| Transformer en choix à faire / en problème | Auteur, modérateurs, administrateurs |
| Fusionner des doublons | Modérateurs, administrateurs |
| Clôturer | Modérateurs, administrateurs |
| Rouvrir | Modérateurs, administrateurs |
| Restreindre la participation d'un membre | Modérateurs, administrateurs |

---

## 9. Vocabulaire de la page

| Terme technique | Texte affiché |
| --- | --- |
| Dilemme | Choix à faire |
| Problème | Problème à résoudre |
| Soutien d'une réponse | Cette réponse m'aide |
| Soutien d'une solution | Me convient |
| Intéressé (question) | Je me pose aussi la question |
| Bonification | Proposer une amélioration |
| Issue non déterminée | Sans conclusion |

---

## 10. Accessibilité

- Le type et le statut sont annoncés en premier : « Question, en attente de réponse. »
- La jauge d'une solution est lue en texte : « 14 soutiens, encore 3 pour la retenir. »
- La comparaison des options est lue option par option : tous les avantages puis tous les inconvénients de la première option, puis de la suivante.
- Les badges (« Réponse de la mairie », « Réponse retenue par l'auteur ») sont lus comme du texte.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 11. Impacts sur les autres documents

- **Spécification fonctionnelle, section 6.1** : remplacer le vote d'avis « Oui / Non / Pas d'avis » par l'avis rapide adapté au type (section 2 de cette fiche).
- **Spécification fonctionnelle, section 6.2** : ajouter le compteur « Je me pose aussi la question », la réponse officielle et le rappel à l'auteur.
- **Spécification fonctionnelle, section 6.3** : ajouter les améliorations de solutions et la suggestion de transformation.
- **Spécification fonctionnelle, section 6.4** : ajouter les avantages et inconvénients par option, les réponses « Toutes me conviennent » et « Aucune ne me convient », la suggestion de transformation, et la méthode de vote (vote simple à 2 options, vote par approbation à 3 ou 4 options).
- **Spécification fonctionnelle, section 6.3** : ajouter les familles de solutions, le transfert de soutien et le vote entre versions.
- **Spécification fonctionnelle, question Q-04** : résolue par le vote par approbation ; le jugement majoritaire est envisagé comme option avancée dans une version ultérieure.
- **Spécification fonctionnelle, section 11** : ajouter les seuils de suggestion de transformation (30 %) et le délai de rappel à l'auteur d'une question.
- **Fiche « Certification des groupes »** (à rédiger) : la certification active le badge « Réponse de la mairie ».

---

## 12. Décisions

- **Q-50 (décidé)** : le badge « Réponse de la mairie » est réservé aux réponses officielles dans un groupe certifié ; ailleurs, le rôle des membres reste discret, visible uniquement dans leur fiche (R-726b à R-726e).
- **Q-51 (décidé)** : pas de limite au nombre d'améliorations ; familles de solutions, détection des améliorations proches, transfert de soutien en un appui et vote entre versions aident à converger (R-747b à R-747e).
- **Q-52 (décidé)** : vote simple pour 2 options, vote par approbation pour 3 ou 4 options ; le jugement majoritaire pourra être proposé plus tard comme option avancée.
