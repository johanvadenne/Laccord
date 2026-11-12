# Grille d'évaluation — Tranche 5 (Modération et anonymat)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)

- [ ] (4) Mode d'anonymat du groupe modifiable par l'admin (Confidentialité), Mixte sélectionné
- [ ] (4) Contribution publiée anonymement → affichage "Membre N" stable pour tous les autres (y compris admin), pseudonyme cohérent sur plusieurs contributions du même auteur dans le même sujet
- [ ] (4) 3 signalements distincts → masquage automatique ; un 4e par un signaleur déjà compté est refusé
- [ ] (4) Centre de modération : traitement d'un signalement, révélation d'identité journalisée
- [ ] (4) Application d'une Restriction (7 jours, ce sujet) par un modérateur
- [ ] (4) Membre restreint : contribution refusée (403) sur ce sujet, vote toujours possible
- [ ] (4) Contestation par le membre sanctionné, examinée par un administrateur différent, décision journalisée
- [ ] (4) Suspension par un admin → membre bloqué sur tout le groupe pendant la durée
- [ ] (3) Permissions négatives : membre sans accès au centre de modération ; modérateur sans accès à Suspension/Exclusion

## 2. Règles et cas limites (25 pts)

- [ ] (5) Mode Nominatif/Anonyme forcent le comportement (ignorent/forcent `estAnonyme`), seul Mixte respecte le choix de l'auteur
- [ ] (4) Mode d'anonymat d'un sujet verrouillé dès l'ouverture du débat (refus de modification après)
- [ ] (4) Secret du vote (intérêt, avis, final) non affecté par le mode d'anonymat — pas de régression
- [ ] (4) Garde "membre Actif"/suspendu appliquée dès le départ sur toutes les actions de modération et de contestation — pas de régression des tranches précédentes
- [ ] (4) Un administrateur différent requis pour examiner une contestation (sauf s'il n'y en a qu'un)
- [ ] (4) Exclusion : membre ne peut plus rejoindre par QR/lien, contributions passées restent visibles sous son nom

## 3. Intégrité des données (15 pts)

- [ ] (5) Contrainte d'unicité sur signalement (un par utilisateur et par contenu)
- [ ] (5) Masquage automatique protégé contre une double-exécution concurrente au seuil
- [ ] (5) Migrations Prisma cohérentes et rejouables depuis une base vierge, clés étrangères déclarées dès le départ

## 4. Qualité technique (10 pts)

- [ ] (4) Horloge injectée de façon cohérente dès le premier passage (expiration des sanctions)
- [ ] (3) Aucune régression sur les 383 tests existants
- [ ] (3) Pas de `any`, pas de cast générique sur les codes d'erreur HTTP, pas de binding radio/checkbox à sens unique (`checked={}` sans `bind:group`)

## 5. Accessibilité (15 pts)

- [ ] (4) Centre de modération utilisable entièrement au clavier
- [ ] (4) Mentions "Membre anonyme"/"Contenu masqué" lues comme texte, jamais une icône seule
- [ ] (4) Formulaires (signalement, sanction, contestation) avec étiquettes visibles, champs obligatoires signalés
- [ ] (3) Boutons à état (ex. "Signalé") avec `aria-pressed`/texte, cohérent avec le reste de l'application

## Critères d'arrêt de la boucle

- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
