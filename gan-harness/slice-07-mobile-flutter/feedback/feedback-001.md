# Évaluation — Tranche 7 (application mobile Flutter), itération 001

## Mode d'évaluation

**Atteint : `code-only` + exécution réelle** (pas de Playwright, pas d'appareil ni d'émulateur). Preuves obtenues :
- `flutter analyze`, `flutter test`, `flutter build web --debug` exécutés dans `mobile/`.
- Un paquet Flutter jetable hors dépôt (scratchpad, supprimé ensuite) qui importe `laccord_mobile` en dépendance `path` et utilise **les vrais dépôts HTTP, `ApiClient`, `SseRealtimeRepository`** contre l'API réelle `http://localhost:3001` (Postgres dev :5433).
- Un test de widget jetable qui monte **l'application complète (UI + vrais dépôts + vraie API)** à 200 % de taille de police avec les guidelines d'accessibilité Flutter.
- L'API n'écoutait pas sur :3001 au début : lancée avec `MAIL_DRIVER=console` passé **en variable d'environnement du processus** (dotenv ne l'écrase pas). `api/.env` n'a jamais été lu en clair ni modifié (`git status` propre). L'API a ensuite été relancée avec le `.env` normal (`[api] MAIL_DRIVER=smtp`), `GET /health` -> `{"status":"ok"}`.

## Score : 95 / 100 — PASS (seuil 85)

| Section | Points | Max |
|---|---|---|
| 1. Parcours fonctionnel | 33 | 35 |
| 2. Règles et cas limites | 24 | 25 |
| 3. Intégrité et architecture | 14 | 15 |
| 4. Qualité technique | 10 | 10 |
| 5. Accessibilité | 14 | 15 |
| **Total** | **95** | **100** |

Critère d'arrêt : score >= 85 et aucune case entièrement non cochée dans les sections 1 et 2. Deux cases sont cochées **avec réserve** (voir ci-dessous) ; aucune n'est à zéro.

## Détail par case

### 1. Parcours fonctionnel (33/35)
- [x] (5/5) Connexion e-mail + code, nouvel utilisateur -> profil. Preuve réelle : `request-code` Ok ; `verify-code` avec mauvais code -> `RejectedFailure: Code incorrect, il vous reste 4 essais.` ; bon code -> `Ok<LoginOutcome>` avec `isNewUser == true`, cookie capturé (`cookie stocke=true`) ; `complete-profile` Ok. Rejoué pour 3 utilisateurs (A, B, C) et 2 exécutions.
- [x] (3/4) Session persistée / déconnexion efface tout. Logique correcte (cookie + drapeau « profil en attente » dans `SessionStorage`, `clear()` à la déconnexion et au 401 ; vérifié en UI réelle : après `logout()`, écran « Connexion » et `readCookie() == null`). **Réserve** : `flutter_secure_storage` réel (Keychain/Keystore/Windows) n'a jamais été exécuté (le générateur le reconnaît, mode développeur Windows) ; seul le fake mémoire est testé. De plus, côté API le cookie reste valide après `logout` (voir note API, hors périmètre).
- [x] (4/4) Liste des groupes : vide (`groupes (vide attendu): 0`), après création (`Groupe eval S7 .../ADMINISTRATEUR/ACTIF`), erreur/chargement couverts par tests et par la 401 réelle.
- [x] (4/4) Navigation groupe -> projets -> sujets -> détail : `listProjects` (1), `listSujets` (`Sujet eval <script> e 😀|PROPOSE|null`), `getSujet`, `getProject` OK sur API réelle ; UI réelle : ouverture d'un groupe -> écran « Projets » avec « Projet UI ».
- [x] (4/4) Centre de notifications : UI réelle, 1 notification `NOUVELLE_DEMANDE_ADHESION` (« Non lue » x1), ouverture = `markRead` (`luAt` renseigné) + navigation vers `/groupes/<id>` (lien `/groupes/<id>/demandes` -> `GroupTarget`), compteur à 0.
- [x] (4/4) « Tout lire » : API réelle `POST /notifications/tout-lire` -> `Ok`, idempotent (2e appel `Ok`, unread = 0) ; confirmation + annonce couvertes par test widget.
- [x] (4/5) Compteur de cloche en direct + reconnexion. Preuve réelle : SSE ouvert (connexions=1), B rejoint -> A reçoit `UnreadCountEvent` (`[1]`) ; coupure forcée du client -> reconnexion (connexions=2) ; C rejoint après coupure -> nouvel événement reçu (`APRES RECONNEXION: events=[1, 1]`) ; `cancel` -> plus aucune connexion (2 -> 2). **Perte d'un point** : aucune resynchronisation du compteur à la reconnexion (voir Majeur M1).
- [x] (5/5) Permissions négatives : 401 réelle sur groupes/notifs/unread/tout-lire -> `UnauthenticatedFailure` + callback de déconnexion (4 appels, 0 sur route publique) ; B sur le groupe d'A : `ForbiddenFailure` (projets et sujet) ; sujet inexistant et `../../auth/logout` -> `NotFoundFailure` (ids encodés) ; B marque lue la notification d'A -> `ForbiddenFailure` ; `markRead('inexistant')` -> `NotFoundFailure` ; SSE sans cookie -> 401 -> `onUnauthorized` appelé, flux fermé, pas de boucle ; liste rechargée sans résidu sur 403/404 (code + test).

### 2. Règles et cas limites (24/25)
- [x] (5/5) `lienUrl` (exécuté sur `parseLienUrl`) : `https://evil.com/sujets/abc`, `javascript:alert(1)`, `//evil.com/...`, `/\evil.com`, `/sujets/`, `/sujets/../../x`, `/sujets/%2e%2e`, `/sujets/a b`, `/sujets/<script>`, `/sujets/abc%0d%0a`, `HTTP://x`, `/SUJETS/abc`, id de 65 caractères, `/inconnu/1`, `""`, `null` -> tous `/notifications`. Liens réels de l'API : `/sujets/<id>#argument-x`, `/sujets/<id>/compte-rendu`, `?x=1` -> `/sujets/<id>` ; `/groupes/<id>/demandes` -> `/groupes/<id>` ; `/taches/<id>` (généré par realisationService) -> repli centre.
- [x] (5/5) Parseur SSE : flux réel `ready/ping` ignorés ; trame envoyée **octet par octet** (UTF-8 + CRLF) reconstituée : `[ready:{}, notification:{"unreadCount":2}, notification:{"unreadCount":\n3}]` ; `\r` / `\n` coupés entre fragments, champ sans valeur, tampon borné (`maxBufferChars`) ; JSON invalide, `-1`, `"3"`, `3.0`, `1e2`, `[]`, `null`, `groupId` numérique, entier géant -> ignorés sans exception ; événements `ping`/`message` ignorés.
- [x] (5/5) Secrets : `git grep -i -E "laccord_session|cookie|password|mot de passe|secret|smtp" -- mobile` : seules occurrences = nom du cookie, logique de stockage, README, libellé « Pas de mot de passe à retenir ». Aucun `print/debugPrint/log` dans `mobile/lib`. Aucun `.env`, keystore ou identifiant versionné dans `mobile/`. Le cookie des tests est factice (`cookie-de-test`).
- [x] (4/5) Erreurs typées en français, jamais de trace brute. Réserve : un 400 de validation de l'API (ex. `complete-profile` avec nom vide) donne le message générique « La demande n'a pas pu être traitée. Vérifiez les informations saisies. » (l'erreur de validation de l'API n'a pas la forme `{error, message}`) ; le client ne remonte donc pas le message de champ de l'API (Mineur m2). Aucun message technique n'est affiché.
- [x] (5/5) Plafond `99+` visuel seulement (libellé « 150 notifications non lues » conservé) ; aucun `DateTime.now()` hors `core/config.dart` (`git grep DateTime.now` : seul `systemClock`) ; horloge injectée dans `groupNotificationsByDay`.

### 3. Intégrité et architecture (14/15)
- [x] (4/5) Couches : `git grep import lib/domain` ne montre aucun import de `data/`, `presentation/`, `flutter/` ni `http` ; `data/` n'importe pas `presentation/`. Dépôts derrière des interfaces avec fakes. Perte : `InMemorySessionStorage` (double de test) vit dans `lib/data/session_storage.dart`, donc dans le code livré (m1).
- [x] (5/5) Ressources : `realtimeSyncProvider` autoDispose + `onDispose(subscription.cancel)` ; `SseClient.onCancel` ferme le client HTTP, annule le timer et complète l'attente (prouvé : 2 connexions avant et après `cancel`, aucune reconnexion) ; `DebouncedAnnouncer.dispose` annule le timer ; `httpClientProvider` ferme son client ; contrôleurs/FocusNode de l'écran de connexion libérés ; `ref.mounted` vérifié après chaque `await`.
- [x] (5/5) `git diff d78761c HEAD --stat -- api web` : sortie vide. Contrat : champs réels utilisés (`groupedCount`, `lienUrl`, `luAt`, `unreadCount`, `count`, `isNewUser`, `membershipId` côté API) ; les 13 appels exécutés contre l'API réelle parsent sans `InvalidResponseFailure`.

### 4. Qualité technique (10/10)
- [x] (4/4) `flutter analyze` : `No issues found! (ran in 8.9s)`.
- [x] (4/4) `flutter test` : `00:03 +83: All tests passed!`. Les tests exigés sont présents : dépôts avec `MockClient`, regroupement par jour (horloge injectée), parseur SSE (fragmentées, commentaires, JSON invalide), `lienUrl`, connexion (succès / code erroné / réseau), groupes vide / erreur, centre (non lue/lue, tout lire), cloche mise à jour par flux simulé, 200 %.
- [x] (2/2) README `mobile/` : prérequis, lancement, `API_BASE_URL` (tableau 10.0.2.2), tests, architecture. `flutter build web --debug` : `Built build\web`.

### 5. Accessibilité (14/15)
- [x] (4/4) Libellés et cibles : `Semantics` explicites sur cloche, tuiles, notifications ; `IconButton` avec `tooltip` ; `minimumSize 48` dans le thème. Mesuré en UI réelle à 200 % : `androidTapTargetGuideline`, `iOSTapTargetGuideline` et `labeledTapTargetGuideline` OK sur l'accueil ; `androidTapTarget` et `labeledTapTarget` OK sur le centre de notifications.
- [x] (4/4) 200 % : aucune exception de layout (`tester.takeException() == null`) sur accueil (données réelles) et centre de notifications ; tests du générateur sur connexion, accueil, notifications.
- [x] (3/4) Annonces : région vivante sur l'erreur du champ code (testée), `DebouncedAnnouncer` (1,2 s, dernière annonce d'une rafale) pour le compteur (hausses seulement) et « Tout lire », sans déplacer le focus. Réserve : `SemanticsService.sendAnnouncement` n'a jamais été entendu sur TalkBack/VoiceOver/Narrateur (sink remplacé par un fake) ; aucune vérification réelle.
- [x] (3/3) Non lu non porté par la couleur seule : pastille pleine/creuse + texte « Non lue »/« Lue » + libellé sémantique. Contrastes **calculés** (WCAG, luminance relative), tous conformes (seuils 4,5 texte / 3 composant) :

| Paire | Ratio |
|---|---|
| clair primaire / blanc ; blanc / primaire (bouton) | 7,50 |
| clair texte / blanc ; texte / fond secondaire `#E6F2F2` | 14,76 ; 12,89 |
| clair texte secondaire / blanc | 6,46 |
| clair bordure `#7B8794` / blanc (composant, >= 3) | 3,66 |
| clair nouveauté (texte « Non lue » + pastille) / blanc ; blanc / nouveauté (badge) | 6,70 |
| clair erreur / blanc ; action / blanc ; vert / blanc | 6,47 ; 5,18 ; 5,02 |
| sombre primaire / fond ; fond / primaire (bouton) | 8,68 |
| sombre texte / fond ; secondaire / fond ; secondaire / conteneur `#1E2A2C` | 16,62 ; 9,85 ; 8,15 |
| sombre bordure / fond (composant, >= 3) | 3,42 |
| sombre nouveauté / fond ; fond / nouveauté (badge) | 8,65 |
| sombre erreur / fond ; action / fond | 6,45 ; 7,88 |

## Cases non cochées / réserves
Aucune case à zéro. Réserves (points perdus) : session persistée sur stockage sécurisé réel non exécutée (-1), resynchronisation du compteur après reconnexion absente (-1), message de validation API non remonté (-1), `InMemorySessionStorage` dans `lib/` (-1), annonces vocales non entendues (-1).

## Bugs classés par gravité

### Critiques
Aucun.

### Majeurs
- **M1 — Compteur de cloche obsolète après coupure du flux.** `SseClient` se reconnecte mais `realtimeSyncProvider` ne recharge jamais `GET /notifications/unread-count` à la (re)connexion, et la trame `ready` envoyée par l'API à chaque connexion est jetée par `decodeRealtimeFrame`. Reproduction : écran d'accueil ouvert, couper le réseau/le flux, provoquer 2 notifications côté API pendant la coupure (ex. 2 utilisateurs rejoignent via invitation), rétablir : aucun événement n'est rejoué, la cloche reste sur l'ancienne valeur jusqu'à la prochaine notification ou un pull-to-refresh. Même effet au retour de l'application depuis l'arrière-plan (aucun `AppLifecycleListener`). Correctif : traiter `ready` comme « (re)synchroniser » (`ref.read(unreadCountProvider.notifier).refresh()` et rechargement silencieux du centre s'il est ouvert), et rafraîchir à `AppLifecycleState.resumed`.

### Mineurs
- **m1** — `InMemorySessionStorage` est dans `lib/data/session_storage.dart` (code de production). Le déplacer dans `test/support/` ou `lib/testing/`.
- **m2** — Les 400 de validation de l'API (ex. nom de profil vide) donnent un message générique. Lire la forme réelle de l'erreur de validation (zod) et en extraire le premier message de champ ; garder la validation locale du nom dans `ProfileScreen`.
- **m3** — `SseClient` reconnecte indéfiniment sur 403/404/5xx (backoff plafonné à 30 s) et le compteur d'essais retombe à 0 dès qu'une trame arrive : un serveur qui coupe juste après `ready` provoque une reconnexion toutes les 1 s (prouvé : 32 appels en 400 ms avec backoff réduit à 10 ms). Ne pas réinitialiser `attempt` avant, par exemple, 5 s de connexion stable ; arrêter sur 403/404.
- **m4** — Un groupe en statut `EN_ATTENTE`/`INVITE` apparaît cliquable puis mène à un 403 « Vous n'avez pas accès à cet élément » : désactiver la navigation pour les groupes non actifs.
- **m5** — Après `logout`, l'ancien cookie reste accepté par l'API (`A apres logout avec ancien cookie: ENCORE VALIDE`) : session stateless côté API, **hors périmètre mobile**, à traiter dans une tranche API (liste de révocation / version de session).
- **m6** — iOS : `http://localhost` en clair est annoncé par le README pour le simulateur mais aucune exception ATS (`NSAllowsLocalNetworking`) n'est configurée dans `ios/` (non vérifié sans appareil).
- **m7** — `textContrastGuideline` signale un ratio 1,00 sur le titre « Notifications » juste après la navigation : très probablement un artefact de la transition de page (mesuré pendant le fondu), non reproduit comme défaut réel ; à re-vérifier sur appareil.

## Améliorations demandées pour l'itération suivante
1. Corriger M1 (resync à `ready` et au retour au premier plan) avec un test de widget (flux simulé : `ready` -> `unreadCount()` rappelé).
2. Ajouter un test d'intégration optionnel contre l'API locale (le scénario jetable de cette évaluation peut servir de base) ou le documenter explicitement comme procédure.
3. Faire remonter le message de validation de l'API (m2) et déplacer le fake de stockage (m1).
4. Vérifier `flutter_secure_storage` et les annonces sur un vrai appareil/émulateur (TalkBack) puis consigner le résultat dans `generator-state.md`.

## Nettoyage et restes
- Supprimés : paquet Flutter jetable (scratchpad `live7/`), script de calcul des contrastes, log `.devdata/api-eval.log` (contenait les codes de test). Anciens `feedback-001/002.md` de la tranche 6 : déjà archivés (identiques, vérifiés par `cmp`) dans `gan-harness/slice-06-notifications-sse/feedback/` ; `gan-harness/feedback/feedback-002.md` supprimé.
- **Restent dans la base de dev (non supprimés, pas de purge destructive de la base)** : 7 utilisateurs `eval-s7-a|b|c-<timestamp>@example.test` et `eval-s7-ui-a|b-<timestamp>@example.test` (3 + 3 + 2 selon les exécutions), leurs groupes `Groupe eval S7 <timestamp>` / `Groupe UI <timestamp>`, un projet, un sujet (`Sujet eval <script> e 😀`, `Sujet UI`) par groupe, quelques notifications et invitations.
- `.devdata/api.log` (ignoré par git) a été écrasé par le relancement de l'API. `mobile/build/` et `.dart_tool` créés par `flutter build web` (ignorés par git). `git status` : propre.
- L'API tourne de nouveau sur :3001 avec `MAIL_DRIVER=smtp` (`api/.env` inchangé).
