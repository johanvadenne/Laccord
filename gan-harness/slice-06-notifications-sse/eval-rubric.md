# Grille d'évaluation — Tranche 6 (Notifications et temps réel SSE)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)

- [ ] (4) Réponse à un Argument → notification pour l'auteur, jamais pour l'auteur de la réponse lui-même (R-1614)
- [ ] (4) Regroupement : 3 réponses dans l'heure → une seule notification, compteur incrémenté
- [ ] (4) SSE : compteur de la cloche augmente en direct sans recharger la page
- [ ] (4) SSE : bandeau "nouvelle contribution" apparaît en direct sur la page sujet sans insérer la contribution sous les yeux de l'utilisateur
- [ ] (4) Centre de notifications : groupement par jour, ouverture directe de l'écran concerné + marquage lu, "Tout lire"
- [ ] (4) Compte rendu approuvé → notification importante + e-mail envoyé
- [ ] (4) Préférence par groupe "Aucune" → aucun e-mail pour ce groupe, notification toujours présente dans le centre
- [ ] (4) Sanction appliquée → notification + e-mail avec motif
- [ ] (3) Permissions négatives : un utilisateur ne peut pas accéder aux notifications d'un autre ; le flux SSE ne transmet jamais les événements d'un autre utilisateur/groupe non autorisé

## 2. Règles et cas limites (25 pts)

- [ ] (5) Préférence par groupe `DEFAUT` retombe correctement sur la préférence générale ; `IMPORTANTES`/`AUCUNE` priment
- [ ] (4) E-mail envoyé seulement si TOUTES, ou IMPORTANTES+important=true — jamais si AUCUNE
- [ ] (4) Aucune notification ne révèle le contenu d'un vote ni la position d'un votant (R-1623)
- [ ] (4) En mode anonyme, le nom de l'auteur déclencheur est remplacé par "Un membre" dans la notification (R-1622)
- [ ] (4) Garde "membre Actif"/suspension (tranche 5) appliquée sur les nouvelles routes dès le départ — pas de régression
- [ ] (4) SSE : la sécurité de l'abonnement est vérifiée (session réelle, pas de fuite d'événements cross-utilisateur/groupe)

## 3. Intégrité des données (15 pts)

- [ ] (5) Contrainte d'unicité sur les préférences par groupe (userId, groupId)
- [ ] (5) Marquage "lu" protégé contre une double-exécution concurrente (ex. "Tout lire" déclenché deux fois)
- [ ] (5) Migrations Prisma cohérentes et rejouables depuis une base vierge (vérifier le rejeu réel, pas seulement l'ordre des noms de dossiers — leçon explicite de la tranche 5)

## 4. Qualité technique (10 pts)

- [ ] (4) Horloge injectée de façon cohérente dès le premier passage (regroupement par fenêtre d'une heure)
- [ ] (3) `npm run typecheck`/`typecheck:tests` propres, aucune régression sur les 489 tests existants
- [ ] (3) Pas de `any`, pas de cast générique sur les codes d'erreur HTTP, pas de fuite de connexion SSE non fermée proprement à la déconnexion du client

## 5. Accessibilité (15 pts)

- [ ] (4) Centre de notifications utilisable entièrement au clavier
- [ ] (4) Notifications non lues annoncées (pas seulement un indicateur visuel/point de couleur)
- [ ] (4) Bandeau "nouvelles contributions" annoncé discrètement sans déplacer le focus de l'utilisateur
- [ ] (3) Formulaire de préférences avec étiquettes visibles, états actuels annoncés correctement

## Critères d'arrêt de la boucle

- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
