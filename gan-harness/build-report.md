# Rapport de build — Tranche 7 (Application mobile Flutter)

## Livré (`mobile/`)
- Connexion e-mail + code à 6 chiffres, profil, session persistée (stockage sécurisé), déconnexion.
- Groupes, projets, sujets, détail de sujet en lecture seule.
- Centre de notifications groupé par jour, ouverture = lu + navigation (liens internes validés), « Tout lire » avec confirmation.
- Cloche en direct par SSE : resynchronisation à chaque `ready` et au retour au premier plan, détection de flux mort (60 s), backoff avec jitter, arrêt sur 403/404/3xx.
- Sécurité : https obligatoire en release, redirections refusées, cookie écrit seulement sur un 2xx de `verify-code`, `allowBackup=false`.
- Accessibilité : libellés sémantiques, cibles ≥ 48 dp, lisible à 200 %, annonces temporisées, non lu non porté par la couleur seule.

## Évaluation
- Itération 1 : 95/100 (PASS), contre l'API réelle (connexion, groupes, notifications, SSE avec reconnexion, 401/403/404).
- Itération 2 : corrections de la revue Flutter (6 majeurs, 7 mineurs) et de la revue sécurité (2 moyens, 3 mineurs).

## Vérifications finales
- `flutter analyze` : aucun message. `flutter test` : 162 tests verts. `flutter build web --debug` : OK.
- `api/` et `web/` non modifiés.
- Limite : le scénario contre l'API réelle n'a pas été rejoué après l'itération 2.

## Non vérifié / backlog
- Annonces TalkBack/VoiceOver et `flutter_secure_storage` sur appareil réel.
- Web : compilation seulement, non supporté.
- Signature Android de release (clé debug), exception ATS iOS à documenter, révocation de session côté API au logout, `GET /auth/me` manquant, audit des dépendances.
- Base de dev : 8 utilisateurs de test `eval-s7-*@example.test` laissés par l'évaluateur.
