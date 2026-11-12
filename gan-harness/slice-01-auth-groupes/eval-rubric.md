# Grille d'évaluation — Slice 1 (auth + groupes + invitations)

Utilisée par `ecc:gan-evaluator` pour noter chaque itération du générateur. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md` pour le détail des règles.

## 1. Parcours fonctionnel de bout en bout (40 pts)

- [ ] (10) Demande de code par e-mail → code reçu (visible en log dev) → connexion réussie
- [ ] (5) Lien instantané alternatif fonctionne et consomme la même demande que le code (R-111)
- [ ] (5) Première connexion : saisie du nom obligatoire avant d'accéder à `/groupes` (R-120)
- [ ] (5) Création d'un groupe "Village" → créateur devient Administrateur (R-251)
- [ ] (5) Génération d'un lien d'invitation par l'administrateur
- [ ] (5) Un second utilisateur rejoint via le lien → statut En attente → validé par l'admin → Actif
- [ ] (5) `/groupes` liste bien les groupes de l'utilisateur connecté

## 2. Règles de sécurité de l'authentification (25 pts)

- [ ] (5) Code et token de lien stockés hachés, jamais en clair (R-113)
- [ ] (5) Message identique après saisie e-mail, compte existant ou non (R-110)
- [ ] (5) Le lien ne se consomme pas par simple GET automatique ; une confirmation explicite est requise (R-114)
- [ ] (5) Rate limiting respecté : 5 tentatives de code, 60s avant renvoi, 5 e-mails/heure/adresse
- [ ] (5) Expiration à 15 minutes et usage unique appliqués (code ou lien, pas les deux)

## 3. Intégrité des règles métier (15 pts)

- [ ] (5) Contrainte unique (userId, groupId) empêchant un doublon d'adhésion (R-02)
- [ ] (5) Seul un Administrateur peut inviter / valider une demande d'adhésion (table de permissions section 3)
- [ ] (5) Invitation désactivable et expirable par l'administrateur (R-03)

## 4. Qualité technique (10 pts)

- [ ] (4) Contrat OpenAPI cohérent entre API et appels web (types partagés, pas de `any`)
- [ ] (3) Migrations Prisma propres et rejouables (`prisma migrate dev` fonctionne à partir de zéro)
- [ ] (3) `docker-compose up` démarre postgres + api + web sans intervention manuelle

## 5. Accessibilité de base (10 pts)

- [ ] (3) Champs de formulaire avec étiquette visible et association correcte (label/input)
- [ ] (3) Les 6 cases du code sont annoncées comme un seul champ au lecteur d'écran (doc RGAA 2.11)
- [ ] (2) Navigation complète au clavier sur les pages de connexion et d'accueil
- [ ] (2) Messages d'erreur explicites (pas de couleur seule) sur les formulaires

## Critères d'arrêt de la boucle

- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2 (fonctionnel + sécurité auth sont non négociables).
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant plutôt que de boucler indéfiniment.
