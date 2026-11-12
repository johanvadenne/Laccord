# Compte rendu

*Version 0.2 — 2 octobre 2026 — document de travail*

Le compte rendu est un **journal vivant** qui se construit au fil de l'avancement, consultable à tout moment par les membres, et qui devient un document final à la clôture. Il est généré automatiquement à partir des données de l'application, puis relu et approuvé par l'administrateur, avec des règles qui empêchent toute manipulation.

---

## 1. Principes

1. **Neutre par construction** : le contenu est généré à partir des données (votes, contributions, soutiens), pas rédigé librement.
2. **Vivant** : il se met à jour au fil du débat et du projet.
3. **Figé aux étapes clés** : ce que les membres avaient sous les yeux au moment de voter est conservé tel quel.
4. **Modifiable mais transparent** : l'administrateur peut améliorer la présentation et la formulation, mais chaque modification reste visible et vérifiable.
5. **Les faits sont intouchables** : les chiffres, les résultats et les positions minoritaires ne peuvent être ni modifiés ni supprimés.

---

## 2. Deux niveaux de compte rendu

| Niveau | Contenu | Se construit pendant | Version finale |
| --- | --- | --- | --- |
| **Sujet** | Le débat d'un sujet : arguments, points d'accord, questions, problèmes, choix, vote | Le débat et le vote | À la clôture du débat (base du vote), puis complété par le résultat |
| **Projet** | Tous les sujets du projet, les décisions, la réalisation, les annonces, les événements et les réunions | Toute la vie du projet | À la clôture du projet |

Le compte rendu de projet rassemble les comptes rendus de ses sujets : il n'est pas rédigé deux fois.

### 2.1 Versions

| Version | Description | Modifiable |
| --- | --- | --- |
| Version vivante | Mise à jour en continu, consultable par les membres à tout moment | Non (générée automatiquement) |
| Version d'origine | Le compte rendu généré automatiquement à une étape clé, avant toute modification | Non, jamais |
| Version approuvée | La version d'origine relue, éventuellement modifiée, puis approuvée par l'administrateur | Non, une fois publiée |

**Étapes clés (versions figées)**

| Niveau | Étape | Rôle de la version figée |
| --- | --- | --- |
| Sujet | Clôture du débat | Base du vote final : prouve ce que les votants avaient sous les yeux |
| Sujet | Résultat du vote | Ajoute le résultat, l'évolution des opinions et les commentaires de vote |
| Projet | Clôture du projet | Compte rendu final du projet |

- R-800 : chaque version figée reste consultable à tout moment, avec sa date.
- R-801 : la version d'origine et la version approuvée sont toujours accessibles l'une depuis l'autre (« Voir la version d'origine »).

---

## 3. Contenu du compte rendu de sujet

| Section | Contenu | Source |
| --- | --- | --- |
| En bref | Trois lignes : où en est le sujet, la tendance ou la décision, ce qui reste à faire | Données |
| Le sujet | Énoncé, auteur, dates, règles appliquées | Données |
| Faut-il en discuter ? | Résultat du vote d'intérêt | Données |
| Participation | Nombre de participants, de contributions, évolution des opinions | Données |
| Points d'accord | Arguments approuvés dans les deux camps | Données |
| Arguments pour et contre | Les arguments les plus soutenus de chaque côté, en nombre égal | Données |
| Points de désaccord | Arguments qui divisent le plus nettement | Données |
| Positions minoritaires | Arguments peu soutenus mais exprimés, pour que chaque position soit mentionnée | Données |
| Questions et réponses | Questions, réponses retenues, questions restées sans réponse | Données |
| Problèmes et solutions | Problèmes, solutions retenues, problèmes non résolus | Données |
| Choix tranchés | Choix à faire et options retenues | Données |
| Proposition soumise au vote | Le texte voté | Données (rédigé à l'ouverture du vote) |
| Résultat du vote | Résultat, participation, évolution, commentaires regroupés par réponse | Données |

---

## 4. Contenu du compte rendu de projet

| Section | Contenu |
| --- | --- |
| En bref | Trois lignes : objectif, décisions principales, état d'avancement |
| Le projet | Les réponses aux quatre questions (Pourquoi ? Quoi ? Qui est concerné ? Pour quand ?) |
| Décisions | Pour chaque sujet : décision, résultat du vote, lien vers son compte rendu |
| Sujets non retenus ou refusés | Avec leurs résultats |
| Réalisation | Tâches réalisées, responsables, nouvelles avec photos |
| Annonces et événements | Liste chronologique |
| Réunions | Comptes rendus des réunions physiques ajoutés par l'administrateur |
| Participation | Nombre de participants au projet, évolution dans le temps |
| Bilan | Carte « Ce que nous avons accompli » (à la clôture) |

### 4.1 Réunions physiques

- R-810 : l'administrateur peut ajouter au journal du projet le compte rendu d'une réunion physique (réunion publique, conseil, rencontre sur le terrain) : date, lieu, participants (nombre), notes, photos et décisions prises sur place.
- R-811 : ce contenu est rédigé par l'administrateur ; il apparaît avec la mention « Compte rendu de réunion rédigé par *nom* ».

---

## 5. Niveaux de lecture

| Niveau | Contenu | Usage |
| --- | --- | --- |
| En bref | Trois lignes | Pour savoir où on en est en dix secondes |
| Standard | Les sections principales, avec les éléments les plus soutenus | Lecture courante |
| Complet | Toutes les sections, toutes les contributions | Archive, vérification, documents officiels |

- R-820 : un sélecteur en haut du compte rendu permet de passer d'un niveau à l'autre.
- R-821 : le niveau Standard est affiché par défaut.

---

## 6. Ce qui est modifiable et ce qui ne l'est pas

| Élément | Modifiable par l'administrateur |
| --- | --- |
| Résultats des votes, chiffres de participation, évolution des opinions | ❌ Verrouillé |
| Points d'accord, réponses et solutions retenues, choix tranchés | ❌ Verrouillé (le contenu) |
| Positions minoritaires | ❌ Ne peut être ni modifié ni supprimé |
| Formulation d'une phrase générée | ✅ Reformulation signalée |
| Ligne générée (doublon, ligne sans intérêt) | ✅ Retrait signalé, sauf sections protégées |
| Ordre des sections | ✅ |
| Introduction et conclusion | ✅ Texte libre, signé |
| Notes de l'administrateur | ✅ Encadré signé |
| Éléments ajoutés : QR code, logo, photos | ✅ |
| Mise en page de l'export | ✅ |

**Sections protégées** (ne peuvent pas être supprimées) : Résultat du vote, Résultat du vote d'intérêt, Participation, Points de désaccord, Positions minoritaires.

---

## 7. Modification par l'administrateur

### 7.1 Actions possibles et marquage

| Action | Ce que voient les membres |
| --- | --- |
| Reformuler une phrase | Mention discrète « Reformulé » et lien « Voir l'original » |
| Retirer une ligne | Mention « 1 élément retiré par l'administrateur · Voir » à l'endroit concerné |
| Ajouter une note | Encadré « Note de l'administrateur », signé, visuellement distinct |
| Rédiger l'introduction ou la conclusion | Signée « Rédigé par *nom*, administrateur » |
| Réordonner les sections | Aucune mention (n'altère pas le contenu) |
| Ajouter un QR code, un logo, des photos | Aucune mention (n'altère pas le contenu) |

- R-830 : une reformulation ne peut pas porter sur un élément verrouillé (chiffres, résultats).
- R-831 : chaque modification est inscrite dans l'historique du projet (auteur, date, avant et après).
- R-832 : par défaut, seuls les administrateurs peuvent modifier et approuver un compte rendu.
- R-833 : dans les paramètres du groupe, l'administrateur peut autoriser les modérateurs à modifier les comptes rendus (désactivé par défaut). L'approbation et la publication restent réservées aux administrateurs.
- R-834 : les modifications faites par un modérateur suivent exactement les mêmes règles de marquage et sont signées de son nom.

### 7.2 Écran de modification

```
┌─────────────────────────────────┐
│ (←) Compte rendu · Modification  │
│ Version d'origine du 25 oct.     │
├─────────────────────────────────┤
│ [+ Introduction]                 │
│                                 │
│ RÉSULTAT DU VOTE 🔒              │
│ Validé · 68 % pour · 112 votants │
│                                 │
│ POINTS D'ACCORD 🔒               │
│ · Éloigner les ruches de l'école │
│                                 │
│ ARGUMENTS POUR                   │
│ · Protège les abeilles    [✎][✕] │
│ · Miel pour la fête       [✎][✕] │
│                                 │
│ [+ Note de l'administrateur]     │
│ [+ QR code] [+ Logo] [+ Photo]   │
├─────────────────────────────────┤
│ 3 modifications · [Aperçu]       │
│ [ Soumettre à la relecture ]     │
└─────────────────────────────────┘
```

- 🔒 indique un élément verrouillé.
- ✎ reformuler, ✕ retirer (absent sur les sections protégées).
- Le compteur de modifications est toujours visible.

---

## 8. Relecture par les membres

**Parcours**

1. L'administrateur soumet le compte rendu à la relecture.
2. Les membres concernés sont notifiés : « Le compte rendu de *sujet ou projet* est à relire jusqu'au *date*. »
3. Pendant la période de relecture, un bouton « Signaler un problème » est disponible sur chaque section.
4. L'administrateur voit les signalements et peut corriger.
5. À la fin de la période, l'administrateur approuve et publie le compte rendu.

| Règle | Valeur (proposition) |
| --- | --- |
| Durée de relecture d'un compte rendu de sujet | 48 heures |
| Durée de relecture du compte rendu final de projet | 7 jours |
| Motifs de signalement | Erreur, oubli, reformulation qui change le sens, autre |

- R-840 : un signalement demande un court commentaire.
- R-841 : l'administrateur répond à chaque signalement : corrigé ou non corrigé, avec une explication.
- R-842 : si le compte rendu est publié avec des signalements non corrigés, ceux-ci restent visibles par tous, avec la réponse de l'administrateur (« 2 signalements non retenus · Voir »).
- R-843 : pour le compte rendu de sujet, la période de relecture a lieu avant l'ouverture du vote final (R-19, R-20) ; le vote s'ouvre sur la version approuvée.

---

## 9. Consultation

```
┌─────────────────────────────────┐
│ (←) Compte rendu             (⋯) │
│ Zone d'apiculture                │
│ [En bref] [Standard] [Complet]   │
│ Approuvé le 27 oct. · 3 modif.   │
│ Voir la version d'origine        │
├─────────────────────────────────┤
│ EN BREF                          │
│ Validé à 68 %. La zone sera au   │
│ nord du lac, loin de l'école.    │
│ Réalisation prévue au printemps. │
├─────────────────────────────────┤
│ 📝 Note de l'administrateur      │
│ Merci aux 112 votants !          │
│ — Paul R.                        │
├─────────────────────────────────┤
│ RÉSULTAT DU VOTE                 │
│ ...                              │
└─────────────────────────────────┘
```

- R-850 : le compte rendu est accessible depuis la page sujet (étape Vote et suivantes), la page projet (menu « ⋯ ») et l'onglet « Projets clos ».
- R-851 : chaque élément issu d'une contribution renvoie à celle-ci par un appui (traçabilité).
- R-852 : les règles d'anonymat du sujet s'appliquent : une contribution anonyme reste anonyme dans le compte rendu.

---

## 10. Export et partage

**Export PDF**

- Mise en page soignée, avec logo du groupe et titre.
- Niveau de lecture au choix (Standard ou Complet).
- QR code renvoyant vers le projet dans l'application (ajout facultatif, proposé par défaut).
- R-860 : si le compte rendu a été modifié, le pied de page indique : « Ce compte rendu a été relu et modifié par l'administrateur (X modifications). Version d'origine consultable en ligne », avec un QR code vers la version en ligne.
- R-861 : la date de génération et la version (d'origine ou approuvée) figurent sur chaque page.

**Partage**

- R-862 : par défaut, le compte rendu n'est visible que par les membres ayant accès au sujet ou au projet.
- R-863 : l'administrateur peut créer un **lien public** (par exemple pour le site de la mairie). Dans ce cas, les noms des membres sont remplacés par « Un habitant » ou « Un membre », sauf ceux des responsables et des auteurs de notes de l'administrateur.
- R-864 : le lien public peut être **désactivé à tout moment** par l'administrateur ; la page affiche alors « Ce compte rendu n'est plus accessible publiquement ».
- R-865 : une **date d'expiration** facultative peut être fixée à la création du lien, et modifiée ensuite.
- R-866 : la création, la modification et la désactivation d'un lien public sont inscrites dans l'historique du projet.

---

## 11. Notifications

- R-870 : pas de notification à chaque mise à jour de la version vivante.
- R-871 : un résumé hebdomadaire facultatif est proposé : « Cette semaine dans le projet *nom* » (décisions, nouveaux sujets, avancement).
- R-872 : notifications ponctuelles pour : début de la période de relecture, publication d'un compte rendu approuvé.

---

## 12. Accessibilité

- Le compte rendu est structuré par des titres hiérarchisés, pour une navigation rapide au lecteur d'écran.
- Les graphiques (participation, évolution des opinions) sont toujours accompagnés de leur équivalent en texte ou en tableau.
- Les mentions « Reformulé », « Retiré » et « Verrouillé » sont lues comme du texte.
- Le PDF exporté est structuré et accessible (titres, ordre de lecture, texte alternatif des images).
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 13. Évolution future : résumé par IA

Hors V1. Pistes retenues pour une version ultérieure, dans le cadre d'un abonnement :

- résumé rédigé des arguments, version « facile à lire », traduction ;
- le compte rendu automatique reste la référence officielle ; le résumé par IA est un complément de lecture ;
- mention « Résumé rédigé par une IA », sources cliquables pour chaque phrase, relecture humaine avant publication ;
- aucun nom transmis à l'IA, anonymat préservé, fournisseur conforme au RGPD (de préférence européen) ;
- abonnement souscrit par le groupe, pour que tous les membres aient accès aux mêmes informations.

---

## 14. Impacts sur les autres documents

- **Spécification fonctionnelle, section 5.4** : remplacer les règles R-18 à R-21 par les règles de cette fiche (versions, éléments verrouillés, marquage des modifications, relecture avec signalements).
- **Spécification fonctionnelle (nouvelle section)** : ajouter le compte rendu de projet et les comptes rendus de réunions physiques.
- **Fiche page projet** : ajouter l'accès au compte rendu du projet dans le menu « ⋯ ».
- **Paramètres du groupe** (fiche à rédiger) : ajouter l'option « Les modérateurs peuvent modifier les comptes rendus ».
- **Choix techniques** : prévoir la génération de PDF accessibles et de QR codes côté serveur.
- **Modèle économique** (à définir) : le résumé par IA est envisagé comme fonctionnalité d'abonnement.

---

## 15. Décisions

- **Q-60 (décidé)** : par défaut, seuls les administrateurs modifient les comptes rendus ; un paramètre du groupe permet d'y autoriser les modérateurs (R-832 à R-834).
- **Q-61 (décidé)** : la relecture du compte rendu final de projet dure 7 jours, contre 48 heures pour un sujet.
- **Q-62 (décidé)** : le lien public peut être désactivé à tout moment et avoir une date d'expiration (R-864 à R-866).
