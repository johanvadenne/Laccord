# Grille d'évaluation — Tranche 4 (Relecture, Compte rendu, Vote final, Réalisation)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)

- [ ] (4) Clôture du débat par l'admin → compte rendu généré avec les sections reflétant les données réelles, sujet → Relecture
- [ ] (3) Signalement d'un membre sur une section + réponse de l'administrateur (corrigé/non corrigé)
- [ ] (3) Ajout d'une note signée, retrait d'une ligne non protégée, refus d'agir sur une section protégée
- [ ] (4) Approbation et publication → sujet → Vote final, uniquement depuis la version approuvée
- [ ] (4) Vote Pour/Contre/Abstention avec commentaire, résultats cachés pendant le vote, vote modifiable
- [ ] (4) Clôture du vote → résultat affiché (verdict, barres avec nombres, quorum, validité)
- [ ] (3) Évolution des avis affichée si ≥5 personnes qualifiées, masquée sinon
- [ ] (4) Désignation d'un responsable, acceptation requise
- [ ] (3) Création de tâche Lieu et Bénévoles, "Je peux aider" → acceptation → co-responsable
- [ ] (3) Sujet → Terminé uniquement quand toutes les tâches sont Fait ET confirmation explicite de l'admin

## 2. Règles et cas limites (25 pts)

- [ ] (5) Quorum (20 %, abstentions comprises) et majorité simple des exprimés calculés correctement
- [ ] (4) Égalité exacte → une seule prolongation de 3 jours, puis Refusé si toujours égalité
- [ ] (4) Secret du vote : aucune statistique < 5 personnes, pas de détail avant clôture même par appel API direct
- [ ] (4) Commentaires de vote anonymes, ordre non chronologique, masquage direct par l'admin avec motif
- [ ] (4) Créneau Bénévoles complet refuse une inscription supplémentaire ("Complet")
- [ ] (4) Garde "membre Actif" appliquée dès le départ sur toutes les actions responsable-only (accepter désignation, changer statut de tâche, accepter une aide) — pas de régression du problème de tranche 2a

## 3. Intégrité des données (15 pts)

- [ ] (5) Contraintes d'unicité en base (vote, désignation, inscription, aide)
- [ ] (5) Transitions d'état protégées contre une double-exécution concurrente
- [ ] (5) Migrations Prisma cohérentes et rejouables depuis une base vierge

## 4. Qualité technique (10 pts)

- [ ] (4) Horloge injectée de façon cohérente dès le premier passage (pas de régression de la classe de bug déjà corrigée 2 fois)
- [ ] (3) Aucune régression sur les 271 tests existants
- [ ] (3) Pas de `any`, codes d'erreur HTTP correctement typés (pas de cast générique)

## 5. Accessibilité (15 pts)

- [ ] (4) Résultats du vote final : barres accompagnées de texte, jamais la couleur seule, verdict annoncé en premier
- [ ] (4) Compte rendu structuré par titres hiérarchisés, mentions "Retiré"/"Verrouillé" lues comme texte
- [ ] (4) Formulaires (signalement, note, tâche, inscription) avec étiquettes visibles, champs obligatoires signalés
- [ ] (3) Navigation clavier complète sur les nouvelles pages (compte rendu, résultat, tâches)

## Critères d'arrêt de la boucle

- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
