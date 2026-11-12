# Generator State - Tranche 13 (application mobile : la vie quotidienne du groupe), iteration 002

Iteration 002 = correction des constats de l'evaluateur (93/100, PASS), de la revue Flutter (5 majeurs) et de la revue de securite. `api/` et `web/` NON modifies. `api/.env` jamais lu. Base de dev jamais reinitialisee. Aucun deploiement, aucun push. Un commit atomique en francais par point (`fix(slice13): ...`), le rapport de l'evaluateur est commite (`docs(slice13): rapport de l'evaluateur, iteration 1`).

## Ce qui a change pendant l'iteration 002 (par point)

- **REV-1 enumerations inconnues** : `EnumSpec` n'est plus strict a l'execution (`strictEnumValidation`, active par le seul `openapi_contract_test`). Enums d'affichage -> repli neutre (`parseEnumOr`) : categorie `Autre`, niveau `Information`, statut d'annonce `En cours`, visibilite `nombre`, fenetre de reponse `fermee`, statut de sondage `termine`, raison masquee `A_LA_FIN`, ligne d'info `aucune`, preferences `toutes`/`defaut` ; nouvelles valeurs `inconnu` pour `HomeStatus` (bloc affiche, jamais ouvrable, sans menu), `EventDisplayStatus` (« Statut a verifier »), `EventStatus`. Enums d'action (reponse d'evenement, valeur de reponse de sondage, format de sondage) -> `UnknownEnumException`, l'element est ecarte de la liste (`parseItems`), le detail devient `InvalidResponseFailure`. Test : 20 elements dont 1 inconnu -> 19 (action) ou 20 (affichage).
- **REV-2 accueil** : `mergeHomeUpdate` retire tout de suite les groupes absents de la lecture fraiche (suppression != reordonnancement), ne differe que ajouts et changements d'ordre ; `pinnedCount` (bornes Monter/Descendre) calcule sur la lecture fraiche ; l'ecran de groupe lit `fresh` avant `items`.
- **REV-3 details** : un compteur de generation par ecran est incremente par chaque lecture ET chaque envoi (avant et apres) : une lecture lente ne ramene jamais l'etat d'avant « J'ai lu » / la reponse ; les participants ont leur propre generation ; une erreur transitoire (reseau, 5xx, 429) garde la page et montre le bandeau « Actualisation impossible » + Reessayer (seuls 403/404 vident) ; la selection d'un sondage en saisie n'est pas re-semee (`_dirty`, `_submitting`), le nombre de personnes d'un evenement non plus ; « Actualiser » garde le contenu (barre fine, pas de spinner plein ecran).
- **REV-4 session** : `SessionStorage.clearIfCookie` (compare-and-clear, serialise dans le coffre) ; `ApiClient.onUnauthorized(sentCookie)` ne declenche rien si la requete est partie sans cookie ; `SessionController.expire(sentCookie)` n'efface que si le cookie courant est identique.
- **REV-5 retour arriere** : annonces, agenda, sondages (`PagedLoader.refreshSilently`, sans vider la liste) et « A la une » du groupe se rechargent silencieusement au retour d'un detail (`await context.push` puis relecture).
- **SEC-1 .ics** : dossier `laccord_ics_*` supprime apres le partage (finally) ; sur Android/iOS suppression differee + nettoyage au demarrage des dossiers de plus d'une heure (`cleanupStaleIcsFolders`) ; accents translitteres (`Reunion`), pas de tiret final ; partage ferme sans choix = `cancelled` (« Partage annule »), jamais « pret » ; repli `launchUrl(file.uri)` supprime (et la valeur `opened`).
- **SEC-2** : `real_api_test.dart` et `app_real_api_test.dart` refusent tout hote hors `127.0.0.1`/`localhost` (`test/support/local_only.dart`) : tests ignores, un test echoue explicitement, aucune requete avant validation (le `setUpAll` du test reel sort tout de suite).
- **SEC-3** : `sanitizeDisplay`/`sanitizeLabel` (U+202A-202E, U+2066-2069, U+200B-200F, U+FEFF, longueur bornee) appliques par les DTO aux titres, lieux, descriptions, noms, motifs et messages d'erreur du serveur ; libelle invisible -> « (sans titre) » ; `pathId` neutralise `.`/`..` ; test statique qui interdit toute interpolation de chemin d'API non encadree par `pathId`.
- **LOW-1** quitter un groupe : plus de `ref.read` apres `await` sans garde, la relecture en echec retire quand meme le groupe quitte (`HomeController.forget`). **LOW-2** `busyIds` dans `HomeState`, menu desactive, double appui = `HomeActionResult.ignoredBusy` (pas un faux succes). **LOW-3** `scheduleRefresh` (400 ms) pour les evenements SSE ; plus d'annonce « epingle en haut » si la relecture echoue. **LOW-4** preferences : retour a la derniere valeur confirmee, generation pour `_load`. **LOW-5** `clockTickProvider` incremente au retour au premier plan. **LOW-6** date sans fuseau lue comme UTC (`parseApiDate`). **LOW-7** `parseLienUrl` sans `trim` (NBSP, U+2028 refuses), menus + dialogues dans le balayage d'accessibilite (a 100 % et 200 % ; trouvaille reelle corrigee : la confirmation « Quitter le groupe » debordait de 112 px a 200 %, tous les `AlertDialog` sont maintenant defilables), pas de « N places restantes » a cote d'un rang d'attente.
- **Tests** : fakes d'evenement recalculent totaux/places/complet comme l'API, fake de sondage met a jour le compte de participants ; lectures lentes simulees (`getGate`, reponse figee avant l'attente) ; nouveaux fichiers `unknown_enum_test`, `home_refresh_test`, `session_expire_race_test`, `detail_races_test`, `stale_back_test`, `external_actions_test`, `local_only_test`, `api_paths_static_test`, `display_text_test`, `json_read_test`, `clock_tick_test`, `lien_url_strict_test`, `event_text_test`.

## Incident a signaler (honnetete)

En verifiant la garde de l'hote (SEC-2), j'ai lance une fois `flutter test test_real_api/real_api_test.dart` avec `LACCORD_API_URL=https://api.vad-n.fr` ALORS QUE la garde n'existait pas encore dans `setUpAll` : ce `setUpAll` a envoye une demande de code de connexion (`POST /auth/request-code`, route publique) pour une adresse `gen13-<horodatage>-alice@example.test` a l'API de test du VPS, puis a echoue faute de fichier journal (aucun code verifie, aucun compte, groupe ni donnee cree). C'est precisement le risque que SEC-2 ferme ; corrige depuis (le `setUpAll` ne fait plus aucune requete si l'hote n'est pas local). Un e-mail vers `example.test` a pu etre tente par l'API de test.

## Verification (iteration 002)

```bash
export PATH="$PWD/.devdata/flutter/bin:$PATH"; cd mobile
flutter analyze                       # No issues found
flutter test                          # tous verts
flutter build windows --debug         # OK
```

Les tests `test_real_api` / `integration_test` n'ont PAS ete relances contre une API locale pendant cette iteration (aucune API locale demarree) : leurs modifications se limitent a la garde d'hote (verifiee : ignores + echec explicite pour un hote non local, ignores sans variables) et a la signature `onUnauthorized`/`expire`. Ils compilent (`flutter analyze`).

## Ce qui n'a pas ete traite (consigne)

Android/iOS non compiles ; feuille de partage Windows non declenchee en vrai ; lecteurs d'ecran reels non utilises ; pas de rafraichissement SSE des ecrans de detail ; incoherences de nullabilite de l'OpenAPI cote API (non modifiee).

---

# Etat de l'iteration 001 (conserve, section « Dev Server » valable)


`api/` et `web/` NON modifies (`git diff --stat 55be83c HEAD -- api web` vide). `api/.env` jamais lu. Base de dev jamais reinitialisee. Aucun deploiement, aucun push. Un commit atomique par point (`feat(slice13): ...`, `test(slice13): ...`), 15 commits depuis `55be83c`.

## Ce qui a ete construit (mobile/)

- **Contrat** : DSL de specification (`lib/data/contract.dart`) ; chaque reponse de l'API est validee par une `Spec` avant conversion (champ manquant, type, nullabilite, enumeration -> `FormatException` -> `InvalidResponseFailure`, jamais un crash ; champs inconnus ignores). `lib/data/dto_*.dart` + registre `lib/data/api_contract.dart` (34 routes). Les enumerations des specs sont derivees des enums du domaine (`ApiEnum`).
- **Client HTTP** : `put`, `getText` (corps brut `.ics`), echecs types `ForbiddenFailure(code, message)` (PROJECT_CLOSED / RESULTS_HIDDEN repris, tout autre 403 neutre), `RateLimitedFailure` (429), `UnavailableFailure` (503, `SEALING_PENDING`, `Retry-After` borne a 1 h).
- **Accueil** (`GET /accueil`) : blocs (initiale coloree stable, ligne d'information, indicateur « N actions attendues » prioritaire sur « N nouveautes », « 99+ »), epingles d'abord (ordre serveur), squelette de chargement, aucun groupe, erreur + Reessayer, demande en attente (non cliquable, annulation avec confirmation), demande refusee (« J'ai compris »), suspendu (ouvrable, sans menu). Menu du groupe par un bouton « ... » (clavier, lecteur d'ecran, sans appui long) : Marquer comme lu (`POST /notifications/tout-lire?groupId=`), Epingler/Desepingler, Monter/Descendre, Parametres de notification. Rejoindre par code ou lien colle (`/rejoindre`). `HomeController` : generation numerotant chaque lecture (la plus recente gagne), une action a la fois par groupe (double appui sans effet), fusion temps reel (contenu immediat, **ordre applique au retour sur l'ecran** : `RouteAware` + retour au premier plan), annonce discrete « Liste des groupes mise a jour. » seulement si le visible change.
- **Temps reel** : decodeur SSE etendu a l'evenement `home` (`HomeChangedEvent`) ; `home`, `notification` et `ready` relisent l'accueil.
- **Page du groupe** (`/groupes/:id`) : « A la une » (annonces, prochain evenement, sondage « indicatif », chaque bloc independant et reessayable), liens Toutes les annonces / Agenda / Sondages, onglets Projets / Projets clos (recherche insensible aux accents) / Participants ; ouvrir le groupe efface ses nouveautes ; membre suspendu / en attente : message clair sans requete. Parametres du groupe : notifications, quitter (confirmation ; dernier administrateur refuse affiche le message de l'API).
- **Annonces** : liste en cours / archives, filtres niveau + projet, recherche, pagination (`PagedLoader`, generation, double appui ignore) ; detail avec le niveau dit en premier (« Annonce urgente : ... »), « J'ai lu » idempotent (un seul bouton qui reste en place, region vivante, accueil relu), vue enregistree une fois (jamais pour l'auteur). Programmees/retirees invisibles (le serveur repond 404 : aucune donnee).
- **Evenements** : agenda groupe par mois civil de Paris, A venir / Passes, filtres categorie + projet ; detail : date/heure Paris (DST, evenements sur 2 jours / 2 mois), lieu en texte, « Itineraire » (https seulement), statuts en mots (Annule + motif, Complet, Liste d'attente), reponse Je viens / Peut-etre / Je ne viens pas + nombre de personnes (1..max), places restantes, rang d'attente, etat optimiste remplace par la reponse du serveur, double appui ignore, meme reponse = aucune requete, 409 (complet, reponses closes) -> message + relecture, participants selon la visibilite de l'API, **« Ajouter a mon agenda »** : `.ics` authentifie telecharge, valide (`BEGIN:VCALENDAR`) puis transmis au systeme (`share_plus`, message honnete sinon ; le repli `url_launcher` a ete supprime en iteration 002). Bouton « Actualiser » (promotion de la liste d'attente).
- **Sondages** : liste En cours / Termines ; detail : « Sondage indicatif », **mode d'anonymat AVANT de repondre**, question a choix (unique = exclusif, multiple) ou dates (Oui / Si besoin / Non, chaque cellule annoncee « mardi 3 novembre, 18 h : Oui, selectionne »), validation locale (date manquante nommee), modification jusqu'a la cloture, double envoi ignore, selection conservee en cas d'echec, POLL_CLOSED -> relecture ; resultats : barres + valeurs ecrites, « En tete », meilleure(s) date(s) en texte, masques avec la raison, `SEALING_PENDING` (503) avec delai conseille et Reessayer, **garde cote client : jamais de resultat d'un sondage anonyme en cours meme si le serveur en envoyait**, aucune valeur perimee apres un echec.
- **Preferences** (`/preferences-notifications`) : generale (toutes / importantes / aucune) et par groupe, sauvegarde immediate, optimiste, retour a la valeur serveur en cas d'echec, derniere demande gagnante.
- **lienUrl** : releve exhaustif dans `api/src` (14 formes) ; `parseLienUrl` etendu (accueil, groupe, membres/demandes -> onglet Participants, annonce, evenement, sondage, `/invites`, sujet + sous-pages) ; chemin lu a la main (pas de normalisation d'`Uri` : `..` et `%2F` refuses), ancre/parametres ignores ; `/groupes/<g>/sanctions` et `/taches/<id>` -> centre de notifications ; tout le reste -> centre, aucune sortie externe. Le test relit `api/src` et echoue si une nouvelle forme apparait.
- **Dates** : `lib/core/paris_time.dart` (heure d'ete europeenne sans dependance), `lib/domain/paris_dates.dart` ; horloge injectee (`clockProvider`) ; aucun `DateTime.now()` hors `systemClock`.
- **Accessibilite** : libelles sur tous les controles, puces de selection de 48 dp (`SelectableChip`), `WrappingButton` (libelles qui passent a la ligne), niveau/statut/etat toujours en texte (+ icone/forme), regions vivantes + `Announcer` temporise (focus jamais deplace), couleurs ajoutees avec ratios WCAG calcules (jeu clair et sombre).

## Decisions

- Lecture stricte par `Spec` plutot que generation de client (hors perimetre) ; les specs peuvent etre plus lâches que l'API (jamais plus strictes) : verifie par test.
- Indicateur de bloc **derive des compteurs** (`buildHomeIndicator`) avec les memes regles que l'API (priorite actions, « 99+ ») plutot que recopie de `indicateur.affichage`.
- `share_plus` (partage `.ics`, Windows inclus) + `url_launcher` (itineraire, repli d'ouverture) ; justification dans `mobile/README.md`. Aucune dependance de fuseaux horaires.
- Boutons « Actualiser » sur les details (alternative accessible au tirer-pour-rafraichir) ; pas de re-synchronisation SSE des details (hors perimetre).
- Pas de propositions d'evenements, pas de debat (tranche 14), pas de creation/moderation.

## Ecarts / observations de l'API (rien n'a ete modifie)

- Aucun manque bloquant dans l'API. Observations :
  - `POST /groups/{id}/epingle` place le nouveau groupe **en tete** (position 0) : le fake de test a ete aligne.
  - Un sondage cree sans `anonyme` est **anonyme par defaut** ; `PUT /sondages/{id}/reponse` renvoie `monChoix` dans un ordre different de l'envoi (le client indexe par `optionId`).
  - OpenAPI : `monChoix` non nul sur `GET /sondages/{id}`, nullable sur la reponse du `PUT` : le client accepte les deux. `maReponse` des evenements est declare sans `nullable` mais est nullable en pratique (le client l'accepte).
  - Les formes `lienUrl` `/groupes/<g>/sanctions` et `/taches/<id>` n'ont pas d'ecran mobile (repli sur le centre).
  - La base de dev contient des taches pg-boss anciennes (e-mails `@example.test` d'autres sessions) que l'API locale traite au demarrage : sortie console uniquement (`MAIL_DRIVER=console`).

## Commandes de verification

```bash
export PATH="$PWD/.devdata/flutter/bin:$PATH"; cd mobile
flutter analyze                       # No issues found
flutter test                          # tous verts (voir iteration 002)
flutter build windows --debug         # OK (plugins share_plus, url_launcher, flutter_secure_storage)
flutter build web --debug             # OK (preuve de compilation, cible non supportee)
# API locale (PORT=3201, MAIL_DRIVER=console, Postgres de dev, 5 secrets de dev >= 32 car. et differents), sortie -> api.log
flutter test test_real_api/real_api_test.dart --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 --dart-define=LACCORD_API_LOG=<api.log>     # 14 tests, vraies reponses de chaque route
flutter test integration_test/app_real_api_test.dart -d windows --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 --dart-define=LACCORD_API_LOG=<api.log>   # application Windows reelle, parcours complet
git diff --stat 55be83c HEAD -- api web   # vide
git grep -n "print(\|debugPrint" -- mobile # vide
```

## Ce qui a ete verifie en reel

- **API locale reelle** (port 3201, utilisateurs/groupe/projet/annonces/evenement/sondages crees par HTTP) : `test_real_api/real_api_test.dart` lit de vraies reponses pour chaque route de la tranche (accueil, epingler/monter/descendre, a-la-une, annonces + filtres + « J'ai lu » idempotent, agenda, reponse d'evenement avec liste d'attente et promotion, participants, `.ics`, sondages choix/dates/anonyme, resultats masques/visibles apres cloture, preferences, marquer lu par groupe, notifications avec les nouveaux `lienUrl`, adhesion : join, annuler, refus + acquittement, quitter, dernier administrateur refuse, 401 sans session) et le **flux SSE `home`** reel.
- **Application Windows reelle** (fenetre, `integration_test`, ~40 s) : connexion par e-mail + code, profil, rejoindre par lien colle, validation par l'administratrice, accueil, page du groupe, annonce + « J'ai lu », agenda + reponse a 2 personnes, deux sondages (choix + resultats a 100 %, dates), preferences, epingler, quitter le groupe. Le cookie reste en memoire pendant ce test.

## Limites connues / non verifie

- **Android et iOS non compiles** (pas de SDK/Xcode ici) : `share_plus` / `url_launcher` y sont des plugins standards mais non verifies sur appareil ; iOS : ATS bloque `http://localhost` (voir README).
- **Feuille de partage Windows pour le `.ics`** : le `.ics` est bien recupere de la vraie API et valide (test reel), la transmission est testee avec un faux `ExternalActions` ; l'appel reel a `SharePlus` sous Windows n'a pas ete declenche (il ouvre une interface systeme qui demande une action humaine).
- **Lecteurs d'ecran reels (Narrator, TalkBack, VoiceOver)** non utilises : l'accessibilite est verifiee par l'arbre semantique (libelles, etats, cibles >= 48 dp, 200 % sans debordement sur chaque ecran) et par calcul de contraste, pas par ecoute.
- Execution reelle a 200 % de police : verifiee par tests de widget (`a11y_screens_test.dart`, 26 cas), pas en agrandissant la police du systeme Windows.
- Le SSE ne rafraichit pas les ecrans de detail (bouton « Actualiser »).
- Les tests `test_real_api` / `integration_test` exigent une API locale et ne font pas partie de `flutter test`.

## Dev Server

- Aucun serveur de dev a laisser tourner : l'API locale (port 3201) lancee pour la verification est arretee en fin de session (par PID).
