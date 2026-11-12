# Grille d'évaluation — Tranche 7 (Application mobile Flutter)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Le SDK Flutter est dans `.devdata/flutter/bin` (à mettre en tête du PATH). L'API tourne sur :3001 (Postgres :5433) ; `MAIL_DRIVER=console` peut être activé temporairement pour lire les codes, puis restauré à `smtp`.

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (5) Connexion e-mail + code à 6 chiffres contre l'API réelle (ou fake HTTP fidèle au contrat), nouvel utilisateur → profil
- [ ] (4) Session persistée au redémarrage ; déconnexion efface tout
- [ ] (4) Liste des groupes (état vide, chargement, erreur)
- [ ] (4) Navigation groupe → projets → sujets → détail lecture seule
- [ ] (4) Centre de notifications groupé par jour, ouverture = lu + navigation vers le sujet
- [ ] (4) « Tout lire » avec confirmation
- [ ] (5) Compteur de cloche mis à jour en direct par le flux SSE ; reconnexion automatique après coupure
- [ ] (5) Permissions négatives : 401 → écran de connexion ; notification d'autrui / sujet interdit → message clair, aucune fuite de données

## 2. Règles et cas limites (25 pts)
- [ ] (5) `lienUrl` externe ou inconnu ignoré, repli sur le centre de notifications
- [ ] (5) Parseur SSE robuste : trames fragmentées, keep-alive, JSON invalide ignoré sans crash
- [ ] (5) Aucun secret journalisé ni commité (cookie, code, identifiants) ; vérifier avec `git grep`
- [ ] (5) Gestion d'erreurs typée, jamais de trace brute à l'écran, messages en français
- [ ] (5) Plafond « 99+ » à l'affichage seulement ; horloge injectée pour le regroupement par jour

## 3. Intégrité et architecture (15 pts)
- [ ] (5) Couches data/domain/presentation respectées, dépôts derrière interfaces avec fakes
- [ ] (5) Aucune fuite de ressources : flux SSE, timers, contrôleurs libérés
- [ ] (5) Aucun fichier d'`api/` modifié ; contrat respecté (champs réels de `openapi/openapi.json`)

## 4. Qualité technique (10 pts)
- [ ] (4) `flutter analyze` sans aucun message
- [ ] (4) `flutter test` entièrement vert, tests de la section « Tests exigés » présents et pertinents
- [ ] (2) README `mobile/` : lancement, `API_BASE_URL`, tests

## 5. Accessibilité (15 pts)
- [ ] (4) Libellés sémantiques sur tous les contrôles, cibles ≥ 48 dp
- [ ] (4) Lisible à 200 % de taille de police, sans débordement (test de widget avec textScaler)
- [ ] (4) Annonces dynamiques discrètes (compteur, tout lire, erreur du champ code)
- [ ] (3) Non lu non porté par la couleur seule ; contraste conforme à la charte

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
