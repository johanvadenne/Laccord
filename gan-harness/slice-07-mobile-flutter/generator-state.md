# Generator State — Tranche 7 (Flutter), iteration 002

## What Was Built (mobile/)
Inchangé depuis l'itération 001 pour le périmètre fonctionnel (connexion e-mail + code, profil, groupes, projets, sujets en lecture seule, centre de notifications, cloche SSE). Voir `mobile/README.md` pour l'architecture.

## What Changed This Iteration (retour d'évaluation 95/100)
Un commit atomique `fix(slice7): ...` par point, test écrit avant le correctif.

- M1 Fixed : `ready` décodé en `ReadyEvent` ; à chaque `ready` (première connexion incluse) et au retour au premier plan (`ResyncOnResume`, `AppLifecycleState.resumed`), `resyncProvider` relit `unread-count` et, si le centre a été ouvert, la liste (silencieusement). Tests : `resync_test.dart`.
- M2 Fixed : `SseClient` a un chien de garde d'inactivité (60 s, ping serveur toutes les 25 s) et un délai à l'ouverture ; la coupure déclenche la reconnexion. Tests `fakeAsync` (`sse_client_test.dart`), dont flux muet et pings qui maintiennent la connexion. Note : `Stream.timeout` + `await subscription.cancel()` se comportent mal sous `fakeAsync` ; le client utilise un `Timer` réinitialisé à chaque chunk et une annulation explicite.
- M3 Fixed : compteurs de génération dans `UnreadCountController` et `NotificationsController` (la dernière requête, ou une valeur SSE / un marquage local plus récent, l'emporte). Tests : `generation_test.dart`.
- M4 Fixed : `NotificationsScreen` est un `ConsumerStatefulWidget` qui recharge en silence à l'ouverture (la liste précédente reste affichée). Tests de réouverture.
- M5 Fixed : échecs d'écriture du coffre (`writeCookie`, `writeProfilePending`) deviennent `StorageFailure` (« Impossible d'enregistrer la session sur cet appareil. ») ; après `verifyCode` le cookie est relu, sinon échec explicite ; pas de demi-session (nettoyage) ; `_busy` remis à faux dans un `finally`. Tests : `storage_failure_test.dart`.
- M6 Fixed :
  - (a) `config.dart` : `resolveApiBaseUrl` / `apiBaseUrlError` ; release exige `API_BASE_URL` en https avec hôte non vide et sans identifiants, sinon `ConfigErrorApp` (« Configuration invalide »), aucune requête ; défaut `http://localhost:3001` seulement hors release ; `ApiClient(requireHttps: !kDebugMode)` n'envoie ni requête ni cookie hors https (REST et SSE).
  - (b) `followRedirects=false` sur `ApiClient` et `SseClient` ; un 3xx devient `RedirectFailure` (REST) ou un arrêt définitif du flux (SSE).
  - (c) le cookie n'est écrit que sur une réponse 2xx de `verify-code` (paramètre `acceptsSession`).
  - (d) `android:allowBackup="false"` (test de garde `platform_config_test.dart`).
  - (e) ATS iOS : exception non committée (Info.plist partagé par tous les modes, non limitable au debug sans toucher au projet Xcode) ; procédure documentée dans le README.
- M7 Fixed (option simple) : le web est déclaré « compilation seulement, non supporté » (README + écran explicite au lancement via `unsupportedPlatformError`) ; le chemin mort `kIsWeb` d'`ApiClient` est supprimé.
- m3 Fixed : un 401 tardif d'une ancienne session ne déconnecte pas la nouvelle (`ApiClient.notifyUnauthorized` compare le cookie envoyé au cookie courant, REST et SSE).
- m4 Fixed : backoff SSE remis à zéro seulement après une connexion stable (30 s), jitter (25 % par défaut, `Random` injectable), arrêt définitif sur 403/404/3xx (le flux se termine ; l'application retombe sur le REST au retour au premier plan / à la réouverture).
- m5 Fixed : parseur SSE, après dépassement du plafond toute la trame est abandonnée jusqu'à la ligne vide (drapeaux `_discardFrame` / `_overflowLine`).
- m6 Fixed : échec réseau/serveur de `markRead` : on navigue quand même (sauf 403/404, qui affichent « n'est plus disponible » sans naviguer), puis le message s'affiche.
- m7 Fixed : le bandeau « session expirée » disparaît dès la saisie ou après l'envoi du code (`SessionController.clearNotice`).
- Évaluateur : `InMemorySessionStorage` déplacé dans `test/support/memory_session_storage.dart` (plus rien en mémoire dans `lib/`) ; détail des 400 de validation (forme zod réelle `{success:false,error:{issues:[{message}]}}` vérifiée contre l'API locale : messages dédoublonnés, 3 au plus, 160 caractères au plus, jamais de trace brute) ; groupes `EN_ATTENTE` / `INVITE` / non actifs affichés sans chevron ni rôle bouton (plus de 403 en cul-de-sac).
- Tests ajoutés : 401 réel via `ApiClient` + `MockClient` (retour connexion, stockage vide, flux SSE fermé), 401 sur le flux SSE seul, annulation du `SseClient` en plein flux actif, tests SSE migrés vers `fakeAsync` (plus de `Future.delayed`), parcours clic -> marquage -> navigation pour `/sujets/x/compte-rendu`, `/sujets/x#argument-...` et `?vue=...#argument-...` (`full_stack_test.dart`).
- Dépendance de développement ajoutée : `fake_async` (déjà présente en transitif).

## Commandes de vérification (résultats de cette itération)
```
export PATH="$PWD/.devdata/flutter/bin:$PATH"; cd mobile
flutter analyze            # No issues found
flutter test               # 162 tests passent (83 à l'itération 001)
flutter build web --debug  # OK (compilation prouvée)
```

## Known Issues / Backlog consigné (volontairement non traité)
- Signature release Android : l'APK/AAB release est encore signé avec la clé de debug.
- Révocation de session côté API au logout (hors mobile) : l'ancien cookie reste valide après `POST /auth/logout`.
- `GET /auth/me` manquant dans l'API : la session restaurée est supposée valide jusqu'au premier 401.
- Audit des dépendances non fait (`flutter pub outdated`, OSV) ; 9 paquets ont des versions plus récentes incompatibles avec les contraintes.
- Annonces vocales TalkBack / VoiceOver non testées sur appareil (sink de plateforme remplacé par un fake).
- `flutter_secure_storage` non testé sur appareil (seul le fake mémoire est exercé).
- Pas d'exécution contre l'API réelle dans cette itération (le scénario d'évaluation jetable de l'itération 001 reste la procédure de référence) ; le test de bout en bout manuel est décrit dans le README.
- Le test d'un `_busy` bloqué par une exception inattendue n'est pas automatisable proprement (l'erreur asynchrone non rattrapée fait échouer le test) ; le `finally` est en place mais couvert seulement par le chemin d'échec typé.

## Dev Server
- Non applicable (application mobile). Lancer : `flutter run -d windows` (défaut debug `http://localhost:3001`) ou `--dart-define=API_BASE_URL=...`. En release, `API_BASE_URL` https est obligatoire.
