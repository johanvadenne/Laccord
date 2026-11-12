# Tranche 7 — Application mobile Flutter : socle, lecture et notifications

Sources : doc/choix-techniques.md (Flutter, SSE, contrat OpenAPI), doc/charte-graphique.md, doc/accessibilite-rgaa.md (équivalents WCAG applicables au mobile), doc/interface-connexion-inscription.md, doc/interface-ecran-accueil.md, doc/notifications-et-emails.md. En cas de contradiction, doc/specification-fonctionnelle-v1.md fait foi.

L'API (tranches 1 à 6) est inchangée : **aucune modification de `api/` n'est prévue**. Si un manque bloquant est découvert, le signaler dans `generator-state.md` plutôt que de modifier l'API en silence.

## Objectif : un chemin de bout en bout sur mobile

1. L'utilisateur saisit son e-mail → reçoit un code à 6 chiffres → le saisit → session ouverte (nouvel utilisateur : écran de profil `auth/complete-profile`). La session survit au redémarrage de l'application.
2. Écran d'accueil : liste de ses groupes (`GET /groups`), cloche avec compteur de notifications non lues.
3. Groupe → liste des projets → liste des sujets d'un projet → détail d'un sujet en **lecture seule** (titre, statut, description, étape).
4. Centre de notifications : liste groupée par jour, ouverture d'une notification = marquage lu + navigation vers le sujet concerné, « Tout lire ».
5. Pendant que l'utilisateur est sur l'écran d'accueil, le compteur de la cloche augmente en direct (flux SSE `GET /evenements/flux`) sans action de sa part ; reconnexion automatique si le flux tombe.
6. Déconnexion (route de déconnexion existante de l'API) : session et stockage sécurisé effacés.

## Hors périmètre (ne pas implémenter)

- Notifications push FCM/APNs, QR codes, cartes, mode hors ligne, achats intégrés.
- Toute action d'écriture sur les sujets (arguments, votes, réponses…) : cette tranche est lecture seule hormis connexion, profil, marquage lu.
- Lien magique par deep link (le code à 6 chiffres suffit), connexion OAuth (Google/Apple…).
- Écran de préférences de notification, génération automatique du client depuis OpenAPI (client écrit à la main, minimal, typé ; génération différée).
- Builds de release, signature, stores. Les cibles de vérification sont `flutter analyze`, `flutter test`, et l'exécution sur Chrome ou Windows desktop.

## Décisions techniques imposées

- Projet dans `mobile/` à la racine du monorepo, Dart null-safe, `flutter_lints` strict (`flutter analyze` sans aucun message).
- Authentification : le cookie de session signé `laccord_session` renvoyé par `Set-Cookie` est conservé dans un stockage sécurisé (`flutter_secure_storage`, interface injectable) et renvoyé en en-tête `Cookie`. Ne jamais journaliser sa valeur.
- URL de l'API via `--dart-define=API_BASE_URL=...` (défaut `http://localhost:3001` ; documenter `10.0.2.2` pour l'émulateur Android).
- Architecture en couches : `data/` (client HTTP, DTO, dépôts), `domain/` (modèles, résultat typé sealed), `presentation/` (écrans, contrôleurs). Dépôts derrière des interfaces avec **fakes en mémoire** pour les tests (même philosophie que `api/`). Gestion d'état : `flutter_riverpod` ; navigation : `go_router` avec redirection selon l'état de session.
- Horloge injectée pour tout regroupement par jour (aucun `DateTime.now()` direct dans la logique de groupement).
- Le client SSE parse le flux `text/event-stream` (trames multi-lignes, commentaires de keep-alive), valide le payload, se reconnecte avec backoff borné, et se ferme proprement quand l'écran ou la session disparaît.
- Erreurs : chaque appel retourne un résultat typé ; 401 → retour à l'écran de connexion, 403/404/réseau → message clair en français, jamais de trace brute affichée.
- Textes en français, accents corrects.

## Règles à respecter

- La navigation depuis une notification n'utilise que des routes internes connues : un `lienUrl` inattendu (hôte externe, schéma étranger) est ignoré, repli sur le centre de notifications (leçon de la redirection ouverte corrigée en tranche 6).
- Une notification d'un autre utilisateur n'est jamais affichée : en cas de 403/404, aucune donnée résiduelle.
- Aucun secret (cookie, code) dans les logs ni dans le dépôt ; `mobile/` ne contient aucun identifiant SMTP ni `.env`.
- Compteur de cloche : libellé accessible (« 3 notifications non lues »), valeur plafonnée à « 99+ » à l'affichage uniquement.

## Accessibilité (obligatoire, évaluée)

- Tous les éléments interactifs ont un libellé sémantique explicite (pas d'icône muette), zone tactile ≥ 48×48 dp.
- Contraste conforme à la charte (≥ 4,5:1 texte, ≥ 3:1 composants), lisible avec une taille de police à 200 % sans débordement bloquant.
- Champ code : libellé visible, `autofillHints`, clavier numérique, erreur annoncée (live region), focus ordonné.
- Changements dynamiques (nouveau compteur, « Tout lire » effectué) annoncés sans déplacer le focus, annonces temporisées.
- Statut jamais porté par la seule couleur (non lu = pastille + texte « non lue »).

## Tests exigés

- Unitaires : dépôts avec client HTTP simulé, regroupement par jour (horloge injectée), parseur SSE (trames fragmentées, commentaires, JSON invalide), validation de `lienUrl`.
- Widget : connexion (succès, code erroné, erreur réseau), liste des groupes (vide, erreur), centre de notifications (non lue/lue, tout lire), compteur de la cloche mis à jour par un flux simulé.
- Un test d'intégration léger contre l'API locale est bienvenu (optionnel, documenté).
