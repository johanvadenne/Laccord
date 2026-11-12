# Interface — Résultats

*Version 0.3 — 2 octobre 2026 — document de travail*

Cette fiche décrit l'affichage des résultats de tous les votes de l'application : vote d'intérêt (« Faut-il en discuter ? »), vote final d'un sujet, vote d'un choix à faire et sondage rapide. Les résultats s'affichent dans la page sujet (étape « Résultat »), dans la page sous-débat et dans la page d'un sondage. Ils sont communs au web (SvelteKit) et au mobile (Flutter).

---

## 1. Principes

1. **La réponse d'abord, les détails ensuite** : le premier élément visible est une phrase qui dit la décision.
2. **Des nombres compréhensibles par tous** : les pourcentages sont toujours accompagnés du nombre de personnes (« 76 personnes sur 112 »).
3. **Des barres, jamais de camemberts** : barres horizontales, chiffres écrits dessus, repère de majorité.
4. **Un ton neutre** : pas de célébration ; la page présente la décision du groupe, pas des gagnants et des perdants.
5. **Un résultat vérifiable** : la validité et les règles appliquées sont toujours visibles.
6. **Le secret du vote protégé** : aucun détail ne doit permettre de deviner le vote d'une personne.

---

## 2. Page de résultat d'un vote final

```
┌─────────────────────────────────┐
│ (←) Zone d'apiculture         (⋯) │
│ ●━━━●━━━●━━━◉───○  Résultat      │
├─────────────────────────────────┤
│ ✓ VALIDÉ                         │
│ Le village a dit oui à la zone   │
│ d'apiculture au nord du lac.     │
├─────────────────────────────────┤
│ 76 personnes sur 112 ont voté pour│
│                                 │
│ Pour     ▓▓▓▓▓▓▓▓▓▓▓▓▓░│░░░░░  68 %│
│ Contre   ▓▓▓▓▓▓░░░░░░░│░░░░░  32 %│
│                     majorité    │
│ 9 abstentions (non comptées)     │
├─────────────────────────────────┤
│ ✓ Résultat valable               │
│ 121 votants · il en fallait 50   │
│ [Voir les règles appliquées]     │
├─────────────────────────────────┤
│ COMMENT LES AVIS ONT ÉVOLUÉ      │
│ Début du débat  ▓▓▓▓▓▓▓▓▓░░  54 %│
│ Vote final      ▓▓▓▓▓▓▓▓▓▓▓▓ 68 %│
│ Le débat a fait progresser le    │
│ « pour » de 14 points.           │
├─────────────────────────────────┤
│ LES RAISONS DES VOTANTS          │
│ [Pour (24)] [Contre (11)]        │
│ « Bonne idée si les ruches sont  │
│ bien éloignées de l'école »      │
├─────────────────────────────────┤
│ ET MAINTENANT ?                  │
│ Responsable : Paul R.            │
│ Réalisation prévue au printemps  │
│ [Suivre la réalisation]          │
└─────────────────────────────────┘
```

### 2.1 Le verdict

| Résultat | Mot | Phrase (exemple) |
| --- | --- | --- |
| Validé | ✓ Validé | « Le village a dit oui à *proposition*. » |
| Refusé | ✕ Refusé au vote | « Le village a dit non à *proposition*. » |
| Non valable | ⚠ Résultat non valable | « Pas assez de votants pour que le résultat compte. » |
| Égalité | = Égalité | « Égalité parfaite. Le vote est prolongé de 3 jours. » |
| Sans conclusion | Sans conclusion | « Le vote n'a pas permis de trancher. » |

- R-900 : le mot « village » est remplacé par le terme adapté au type de groupe (« l'association », « le groupe »).
- R-901 : un résultat serré (écart inférieur à 10 points, proposition) est signalé honnêtement : « Résultat serré : 52 % pour. »

### 2.2 Les chiffres

- R-910 : une phrase en nombre de personnes précède toujours les barres (« 76 personnes sur 112 ont voté pour »).
- R-911 : une barre horizontale par réponse, avec le pourcentage et le nombre écrits sur la barre ou à côté.
- R-912 : un repère vertical « majorité » indique le seuil à atteindre.
- R-913 : les abstentions sont affichées à part, avec la mention « non comptées » dans le calcul de la majorité (elles comptent pour la validité, R-23).
- R-914 : les couleurs des barres sont toujours doublées d'un libellé et d'une icône (👍 Pour, 👎 Contre).

### 2.3 La validité

- R-920 : le bloc indique si le résultat est valable, le nombre de votants et le nombre minimal requis.
- R-921 : le lien « Voir les règles appliquées » affiche, en langage courant, les règles du vote telles qu'elles étaient verrouillées (durée, nombre minimal de votants, majorité requise).

### 2.4 L'évolution des avis

- R-930 : deux barres comparent la part de « Pour » au début du débat (premier avis donné, R-631) et au vote final.
- R-931 : une phrase en tire le sens : « Le débat a fait progresser le "pour" de 14 points », « Les avis sont restés stables », ou « Le débat a fait reculer le "pour" de 8 points ».
- R-932 : seuls les membres ayant donné un avis au début du débat et voté au vote final sont pris en compte ; le nombre de personnes concernées est indiqué.
- R-933 : le bloc n'apparaît pas si moins de 5 personnes sont concernées (section 6).

### 2.5 Les raisons des votants

- R-940 : les commentaires de vote sont regroupés par réponse, dans des onglets (Pour, Contre, Abstention) affichant chacun leur nombre de commentaires.
- R-941 : les onglets sont présentés à égalité ; aucun n'est mis en avant selon le résultat.
- R-942 : les commentaires sont anonymes (le vote est secret), quel que soit le mode d'anonymat du sujet.
- R-943 : les commentaires suivent les règles de modération habituelles (signalement, masquage).
- R-944 : un administrateur peut masquer directement un commentaire de vote injurieux, sans attendre de signalement. Le motif est obligatoire et l'action est inscrite au journal de modération.
- R-945 : à l'emplacement d'un commentaire masqué, la mention « 1 commentaire masqué par l'administrateur » reste visible, pour la transparence.

### 2.6 Et maintenant ?

| Résultat | Contenu |
| --- | --- |
| Validé | Responsables désignés (ou « Responsables à désigner »), échéance éventuelle, bouton « Suivre la réalisation » |
| Refusé, non valable ou sans conclusion | Date à partir de laquelle le sujet pourra être reproposé (R-14), lien vers le compte rendu |
| Égalité | Nouvelle date de fin du vote, rappel que le vote reste ouvert |

---

## 3. Respecter la position minoritaire

- R-950 : un membre ayant voté du côté minoritaire voit un message discret : « Votre position a recueilli 32 % des voix. Elle figure dans le compte rendu, et vos arguments restent visibles. »
- R-951 : si le débat a produit des points d'accord intégrés à la décision, ils sont rappelés : « Points d'accord pris en compte : Éloigner les ruches de l'école. »
- R-952 : aucune animation de célébration, aucun message de félicitations, quel que soit le résultat.

---

## 4. Résultats selon le type de vote

| Type de vote | Contenu affiché |
| --- | --- |
| **Vote d'intérêt** (« Faut-il en discuter ? ») | Verdict (« Le sujet sera débattu » / « Le sujet n'est pas retenu pour discussion »), barres Oui / Non, participation et seuil requis |
| **Vote final d'un sujet** | Page complète (section 2) |
| **Choix à 2 options** | Verdict (« Choix retenu : près du lac »), une barre par option, puis « Les deux me conviennent » et « Aucune ne me convient » affichés à part, évolution des préférences |
| **Choix à 3 ou 4 options** (approbation) | Verdict, une barre par option triée par score (« Convient à 70 % des votants »), mention « Chacun pouvait choisir plusieurs options : le total dépasse 100 % », part de « Aucune ne me convient » |
| **Vote entre versions de solutions** | Comme un choix, avec la famille de solutions rappelée |
| **Sondage rapide** | Barres par réponse, participation ; pas de bloc de validité si le sondage n'a pas de seuil |

- R-960 : pour un choix par approbation, une option qui convient à moins de 50 % des votants, même gagnante, est signalée : « Option la plus approuvée, mais qui ne convient pas à la majorité. »
- R-961 : si « Aucune ne me convient » dépasse le seuil de suggestion (R-759), le résultat l'indique et rappelle la suggestion de transformation en problème.

---

## 5. Publication des résultats

- R-970 : les résultats restent cachés pendant le vote (R-27) ; seule la participation est visible.
- R-971 : à la clôture, tous les membres ayant accès au sujet reçoivent la notification « Les résultats du vote sont disponibles » au même moment ; elle ouvre directement la page de résultat.
- R-972 : dans les listes (page projet, accueil, compte rendu), un résultat s'affiche sur une ligne : « ✓ Validé · 68 % pour · 112 votants ».
- R-973 : les résultats publiés sont définitifs et intégrés à la version figée du compte rendu (fiche « Compte rendu », section 2.1).

---

## 6. Protection du secret du vote

Dans un petit groupe, un détail peut trahir le vote d'une personne.

- R-980 : **aucun résultat détaillé par sous-groupe** n'est affiché, ni aux membres ni aux administrateurs.
- R-981 : **aucune statistique secondaire n'est affichée lorsqu'elle porte sur moins de 5 personnes** (évolution des avis, commentaires de vote d'une réponse, nombre de commentaires) ; à la place : « Pas assez de participants pour afficher ce détail. »
- R-982 : le **résultat principal** (verdict et répartition des votes) est **toujours affiché**, quel que soit le nombre de votants, comme pour toute élection.
- R-982b : dans un vote ouvert à moins de 10 personnes (proposition), un avertissement s'affiche avant de voter : « Ce vote compte peu de participants : le résultat pourrait laisser deviner les votes de chacun. »
- R-983 : l'ordre d'affichage des commentaires de vote ne suit pas l'ordre chronologique des votes, pour ne pas permettre de rapprocher un commentaire d'un votant.

---

## 7. Export

- R-990 : un bouton « Partager le résultat » génère une image ou un PDF : verdict, barres, participation, validité, date, logo du groupe et QR code vers le projet.
- R-991 : l'export ne contient aucun nom de membre (hors responsables désignés).
- R-992 : l'export indique la date de clôture du vote et le lien vers le compte rendu.

---

## 8. Accessibilité

- Le verdict est annoncé en premier par les lecteurs d'écran.
- Chaque barre est lue en texte : « Pour : 68 %, 76 personnes. Contre : 32 %, 36 personnes. »
- Les graphiques sont toujours accompagnés d'un équivalent en texte ou en tableau.
- Les couleurs sont doublées de libellés et d'icônes ; les palettes pour daltoniens s'appliquent (fiche « Écran d'accueil », section 9).
- L'export PDF est structuré et accessible.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 9. Impacts sur les autres documents

- **Spécification fonctionnelle, section 5.5** : ajouter les règles de publication (R-970 à R-973) et de protection du secret du vote (R-980 à R-983).
- **Spécification fonctionnelle, section 11** : ajouter le seuil de résultat serré (10 points) et le seuil minimal d'affichage des statistiques (5 personnes).
- **Fiche page sujet, section 6** : renvoyer vers cette fiche pour l'affichage à la clôture du vote.
- **Fiche page sous-débat, section 5.5** : renvoyer vers cette fiche pour l'affichage des résultats d'un choix.

---

## 10. Décisions

- **Q-70 (décidé)** : oui, un administrateur peut masquer directement un commentaire de vote injurieux, avec un motif et une mention visible (R-944, R-945).
- **Q-71 (décidé)** : le seuil de 5 personnes est conservé pour les statistiques secondaires ; le résultat principal est toujours affiché, avec un avertissement avant de voter dans les petits votes (R-981 à R-982b).
