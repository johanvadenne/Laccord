# Grille d'évaluation — Tranche 2a (projet, cycle de vie du sujet, Argument, Question)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md` pour le détail des règles.

## 1. Parcours fonctionnel de bout en bout (35 pts)

- [ ] (4) Un Administrateur crée un Projet ; un Membre ne peut pas
- [ ] (4) Un Membre propose un Sujet → statut "En attente de validation", visible seulement par l'auteur/admin/modo
- [ ] (4) L'Administrateur valide la proposition → "Proposé" ; un refus exige un motif
- [ ] (4) L'Administrateur ouvre un vote d'intérêt → "Faut-il en discuter ?" ; un Membre ne peut pas déclencher cette action
- [ ] (4) Vote d'intérêt : répartition cachée pendant le vote, participation visible, vote modifiable
- [ ] (5) Transition vers "Débat" ou "Pas retenu" selon seuil/majorité (vérifiée via tests automatisés à horloge injectée, pas d'attente réelle de 7 jours)
- [ ] (5) Argument : création Pour/Contre, réaction D'accord/Pas d'accord, réponse, verrouillage après première réaction/réponse
- [ ] (5) Question : création, réponse, soutien, réponse retenue par l'auteur → statut "Répondue", page en lecture seule après clôture

## 2. Règles et permissions (25 pts)

- [ ] (5) Avis général sur le sujet (Pour/Contre/Sans avis) : répartition visible seulement après avoir donné son propre avis
- [ ] (4) Balance Pour/Contre : même nombre d'arguments affichés de chaque côté au départ (3 plus soutenus)
- [ ] (4) Argument modifiable uniquement avant toute réaction/réponse ; précision crée un nouvel argument lié
- [ ] (4) Retrait d'un argument : suppression si aucune réaction, conservation avec mention "Retiré" si des réactions existent (texte masqué)
- [ ] (4) Clôture automatique d'une Question par seuil de soutien (50 % des intéressés, min. 3) testée
- [ ] (4) Permissions négatives vérifiées côté serveur (pas seulement UI) : Membre ne peut pas créer de projet, valider une proposition, ni ouvrir un vote d'intérêt

## 3. Intégrité des données (15 pts)

- [ ] (5) Contraintes d'unicité en base : un avis/vote/réaction/soutien par utilisateur et par élément (pas de doublon)
- [ ] (5) R-01/R-02 toujours respectées (membre Actif requis pour contribuer/voter)
- [ ] (5) Migrations Prisma cohérentes, rejouables depuis une base vierge

## 4. Qualité technique (10 pts)

- [ ] (4) Tests unitaires sur la logique de transition d'état avec horloge injectée (pas de dépendance au temps réel)
- [ ] (3) Aucune régression sur les 71 tests existants de la tranche 1
- [ ] (3) Contrat OpenAPI/Zod cohérent, pas de `any`

## 5. Accessibilité et vocabulaire (15 pts)

- [ ] (4) Le vocabulaire "Argument"/technique n'apparaît pas dans le parcours web de participation (R-670) — wording "raison d'être pour/contre"
- [ ] (4) Formulaires avec étiquettes visibles, champs obligatoires signalés par du texte
- [ ] (4) Réactions D'accord/Pas d'accord et avis Pour/Contre ne reposent pas uniquement sur la couleur
- [ ] (3) Navigation clavier complète sur les nouvelles pages (projet, sujet, question)

## Critères d'arrêt de la boucle

- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2 (parcours fonctionnel et permissions sont non négociables).
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
