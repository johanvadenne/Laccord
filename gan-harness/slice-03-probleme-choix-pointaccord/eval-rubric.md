# Grille d'évaluation — Tranche 3 (Problème, Choix à faire, Points d'accord)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md` pour le détail des règles.

## 1. Parcours fonctionnel de bout en bout (35 pts)

- [ ] (4) Problème : création, avis rapide Oui/Non/Je ne sais pas, répartition cachée avant d'avoir répondu
- [ ] (4) Solution : création, soutien ("Me convient"), jauge affichée
- [ ] (4) Amélioration d'une solution : nouvelle solution liée, lien visible sur l'originale, clé étrangère réellement déclarée en base
- [ ] (4) Clôture automatique d'un Problème par seuil (50 % des intéressés, min. 5) avec solution retenue correcte
- [ ] (4) Choix à faire à 2 options : avantages/inconvénients, réactions, vote simple, résultat
- [ ] (4) Choix à faire à 3-4 options : vote par approbation, calcul correct du résultat
- [ ] (4) Résultats du vote d'un Choix à faire cachés pendant le vote, révélés à la clôture
- [ ] (4) Point d'accord : détection automatique "En cours" sur un Argument de tranche 2a, validation manuelle par un modérateur/admin, verrouillage après validation
- [ ] (3) Permissions négatives : un Membre ne peut pas clôturer un Problème ni valider un point d'accord

## 2. Règles et cas limites (25 pts)

- [ ] (5) Balance avantages/inconvénients symétrique, y compris quand une option a 0 élément (réutilisation correcte de la logique corrigée en tranche 2a, pas de régression du même bug)
- [ ] (4) Vote simple : "Les deux conviennent" et "Aucune ne convient" gérés correctement (n'affectent pas le calcul par option mais apparaissent dans les résultats)
- [ ] (4) Vote par approbation : plusieurs options cochées comptent chacune ; "Aucune ne convient" incompatible avec une sélection
- [ ] (4) Camp Pour/Contre d'un membre (pour le calcul de point d'accord) dérivé correctement de son `SujetAvis`, "Sans avis" exclu des deux camps
- [ ] (4) Garde "membre Actif" appliquée à toutes les actions auteur-only de cette tranche (clôturer, démarrer le vote) — pas de régression du problème trouvé en tranche 2a
- [ ] (4) Réponses à une solution sur un seul niveau, pas de réaction/réponse sur une réponse

## 3. Intégrité des données (15 pts)

- [ ] (5) Contraintes d'unicité en base : un avis/soutien/réaction/vote par utilisateur et par élément
- [ ] (5) Transitions d'état protégées contre une double-exécution concurrente (pattern `updateXStatusIfCurrent`)
- [ ] (5) Migrations Prisma cohérentes et rejouables depuis une base vierge, clé étrangère sur `parentSolutionId` présente dès la première migration

## 4. Qualité technique (10 pts)

- [ ] (4) Tests unitaires sur la logique de seuil/transition avec horloge/compteurs injectés
- [ ] (3) Aucune régression sur les 179 tests existants des tranches 1 et 2a
- [ ] (3) Pas de `any`, codes d'erreur HTTP correctement typés (pas de cast générique comme corrigé en tranche 2a)

## 5. Accessibilité et vocabulaire (15 pts)

- [ ] (4) Vocabulaire non technique côté UI ("Choix à faire" cohérent, jamais "Dilemme" affiché aux utilisateurs)
- [ ] (4) Formulaires avec étiquettes visibles, champs obligatoires signalés par du texte
- [ ] (4) Boutons à état (soutien, réaction, avis, vote) avec `aria-pressed` + texte, pas seulement la couleur
- [ ] (3) Navigation clavier complète sur les nouvelles pages (Problème, Choix à faire)

## Critères d'arrêt de la boucle

- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2 (parcours fonctionnel et règles/cas limites sont non négociables).
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
