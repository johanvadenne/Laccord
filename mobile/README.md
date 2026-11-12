# Laccord Mobile (tranches 7, 13 et 16)

Application Flutter (Android, iOS, Windows ; le web n'est pas supporté, voir plus bas).

- **Tranche 7** : connexion par e-mail + code à 6 chiffres, groupes, projets, sujets en lecture seule, centre de notifications, compteur de cloche en direct (SSE).
- **Tranche 13 — la vie quotidienne du groupe, côté membre** : accueil agrégé (blocs, indicateurs d'actions et de nouveautés, groupes épinglés, menu d'actions, rejoindre par code ou lien collé, annuler une demande, quitter un groupe), page du groupe (« À la une », onglets Projets / Projets clos / Participants), annonces (liste filtrable, détail, « J'ai lu »), agenda et événements (réponse, liste d'attente, participants, « Ajouter à mon agenda », itinéraire), sondages indicatifs (choix et dates, anonymat affiché avant de répondre, résultats), préférences de notification, et liens de notification étendus. 
- **Tranche 16 — le débat sur mobile** : lire un sujet à chaque étape et y participer depuis le téléphone (voir « Débat sur mobile » plus bas).

## Prérequis

Flutter stable (testé avec 3.47.7 / Dart 3.13). Dans ce monorepo le SDK est dans `.devdata/flutter` (ignoré par git) :

```bash
export PATH="$PWD/.devdata/flutter/bin:$PATH"
cd mobile
flutter pub get
```

## Lancer

L'API doit tourner (par défaut `http://localhost:3001`, voir `api/`). L'URL se règle à la compilation :

```bash
flutter run -d windows --dart-define=API_BASE_URL=http://localhost:3001
```

| Cible | Valeur de `API_BASE_URL` |
| --- | --- |
| Windows, iOS simulateur | `http://localhost:3001` (défaut en debug seulement) |
| Émulateur Android | `http://10.0.2.2:3001` (alias de la machine hôte) |
| Téléphone réel | `http://<IP locale de la machine>:3001` |

**Version de production (release) : `API_BASE_URL` est obligatoire, en `https` avec un hôte non vide**, sinon l'application affiche « Configuration invalide » et n'émet aucune requête. Le défaut `http://localhost:3001` n'existe qu'en debug, et le cookie de session n'est jamais envoyé hors https en release.

Le trafic http en clair n'est autorisé que dans le manifeste Android de debug (`android/app/src/debug`). **iOS** : ATS bloque `http://localhost` ; aucune exception n'est committée (le `Info.plist` est partagé par tous les modes et ne peut pas être limité au debug sans modifier le projet Xcode). Pour le simulateur en debug, ajouter localement, sans committer, `NSAppTransportSecurity` > `NSAllowsLocalNetworking` = `true` dans `ios/Runner/Info.plist`, ou servir l'API en https. `android:allowBackup` est désactivé : le cookie de session n'est dans aucune sauvegarde. Pour lire le code à 6 chiffres en local, lancer l'API avec `MAIL_DRIVER=console` (le code s'affiche dans la console de l'API).

Notes de plateforme :
- La session est le cookie signé `laccord_session` (en-tête `Set-Cookie`), conservé dans `flutter_secure_storage` et renvoyé en en-tête `Cookie`. Sa valeur n'est jamais journalisée.
- **Web : compilation seulement, non supporté.** `flutter build web --debug` sert de preuve de compilation ; au lancement dans un navigateur l'application affiche un message explicite.
- Le flux SSE est surveillé : sans aucune donnée pendant 60 s (le serveur envoie un ping toutes les 25 s) il est refait. La trame `ready` de chaque (re)connexion et le retour au premier plan relisent le compteur, la liste des notifications et l'accueil par REST. L'événement `home` (action attendue apparue ou disparue) relit l'accueil : le contenu des blocs change tout de suite, **l'ordre n'est appliqué qu'au retour sur l'écran** (retour d'un écran enfant ou retour au premier plan) pour que rien ne bouge sous le doigt.
- Windows exige le « mode développeur » (liens symboliques) pour compiler les plugins.

## Écrans de la tranche 13

| Route | Écran |
| --- | --- |
| `/` | Accueil : squelette de chargement, aucun groupe, erreur + « Réessayer », blocs (initiale colorée, ligne d'information, « N actions attendues » prioritaire sur « N nouveautés », « 99+ »), épinglés d'abord, demande en attente (non cliquable, annulation avec confirmation), demande refusée (« J'ai compris »), membre suspendu |
| `/rejoindre` | Lien ou code d'invitation collé → nom du groupe → demande d'adhésion |
| `/groupes/:id` | Page du groupe : « À la une », liens Annonces / Agenda / Sondages, onglets Projets / Projets clos / Participants (`?onglet=participants`) ; ouvrir le groupe efface ses nouveautés (jamais ses actions attendues) |
| `/groupes/:id/parametres` | Notifications du groupe, quitter le groupe (confirmation, dernier administrateur refusé) |
| `/groupes/:id/annonces[/:annonceId]` | Annonces en cours / archives, filtres niveau et projet, recherche, « Voir plus » ; détail avec le niveau annoncé en premier, « J'ai lu » idempotent |
| `/groupes/:id/agenda`, `/groupes/:id/evenements/:eventId` | Agenda groupé par mois (à venir / passés, filtres catégorie et projet) ; détail, réponse Je viens / Peut-être / Je ne viens pas avec nombre de personnes, places restantes, liste d'attente, participants selon la visibilité, itinéraire, « Ajouter à mon agenda » |
| `/groupes/:id/sondages[/:pollId]` | Sondages en cours / terminés ; détail : « Sondage indicatif », mode d'anonymat **avant** de répondre, question à choix (unique/multiple) ou dates (Oui / Si besoin / Non), modification jusqu'à la clôture, résultats (barres avec valeurs écrites, meilleure date en texte, masqués avec la raison, `SEALING_PENDING` avec « Réessayer ») |
| `/preferences-notifications` | E-mail : toutes / importantes / aucune, et par groupe |
| `/notifications` | Centre de notifications : ouvre annonce, événement, sondage, groupe, demandes (onglet Participants), accueil |

### Liens de notification (`lienUrl`)

Relevé des formes **réellement produites par l'API** (`grep lienUrl api/src`), toutes classées par `parseLienUrl` (`lib/domain/notification_link.dart`) et vérifiées par `test/notification_link_test.dart`, qui relit les sources de l'API : une nouvelle forme côté API fait échouer le test tant qu'elle n'est pas traitée.

| Forme | Destination |
| --- | --- |
| `/` | accueil |
| `/groupes/<g>` | page du groupe |
| `/groupes/<g>/membres` (et `/demandes`) | page du groupe, onglet Participants |
| `/groupes/<g>/annonces/<id>` | détail de l'annonce |
| `/groupes/<g>/evenements/<id>` (et `/invites`) | détail de l'événement |
| `/groupes/<g>/sondages/<id>` (et `/invites`) | détail du sondage |
| `/sujets/<id>` | page du sujet |
| `/sujets/<id>#argument-<id>` | page du sujet, défilement jusqu'à la raison d'être (chargée au besoin) et mise en évidence en texte |
| `/sujets/<id>/compte-rendu`, `/sujets/<id>/vote-final` | écran du compte rendu, écran du vote final |
| `/sujets/<id>/realisation` | page du sujet à la section « Réalisation » (le suivi des tâches reste sur le web) |
| `/groupes/<g>/sanctions`, `/taches/<id>` | non gérées par le mobile : centre de notifications |
| tout le reste (`https://…`, `//hôte`, `javascript:`, `..`, `%2F`, antislash, identifiant douteux, sous-page inconnue) | centre de notifications, **aucune redirection externe** |

Le chemin est lu à la main (pas de normalisation de `Uri`, qui réduirait `..` et décoderait `%2F`) ; seuls les paramètres sont ignorés et l'ancre `#argument-<id>` n'est reprise que si l'identifiant est sûr. Les routes internes qui en découlent sont `/sujets/<id>?argument=<id>`, `?section=realisation`, `/sujets/<id>/compte-rendu` et `/sujets/<id>/vote-final`.

## Débat sur mobile (tranche 16)

Aucune modification de `api/`, `web/` ni `openapi/` : tout le débat passe par des routes existantes. Aucune variable d'environnement nouvelle, aucun paquet ajouté.

| Route | Écran |
| --- | --- |
| `/sujets/:id` | Page du sujet adaptée à l'étape (en attente de validation, proposé, vote d'intérêt, pas retenu, refusé, débat, relecture, vote final, validé, refusé au vote, réalisation, terminé, statut inconnu) : statut en texte (« Étape 4 sur 9 : Débat »), échéance à l'heure de Paris, avis général, points d'accord, balance Pour / Contre (3 par camp, « Voir les N autres »), questions, problèmes, choix à faire, bouton **Participer** |
| `/sujets/:id/raison/pour`, `/raison/contre` | Donner une raison d'être (200 caractères, détail 2000) ; case « Publier anonymement » seulement en mode Mixte, texte « publiée sous Membre N » en mode Anonyme |
| `/sujets/:id/question-nouvelle`, `/questions/:qid` | Poser une question ; question : « Je me pose aussi la question », réponses, « Cette réponse m'aide », retenir (auteur) |
| `/sujets/:id/probleme-nouveau`, `/problemes/:pid` | Signaler un problème ; avis rapide, solutions, « Me convient », amélioration, réponses |
| `/sujets/:id/choix-nouveau`, `/choix/:cid` | Proposer un choix (2 à 4 options) ; avantages et inconvénients, avis rapide, vote simple ou par approbation, résultats à la révélation |
| `/sujets/:id/vote-final` | Vote final secret : participation en texte, avertissement de faible participation, récapitulatif avant envoi, modification jusqu'à l'échéance ; résultat à la clôture seulement (verdict, répartition en chiffres, évolution des avis, commentaires dans l'ordre de l'API) ; 503 « dépouillement en cours » |
| `/sujets/:id/compte-rendu`, `/points-accord` | Compte rendu et autres points d'accord (lecture) ; signalement d'une erreur de section en relecture |
| `/projets/:id/sujet-nouveau`, `/groupes/:id/projet/nouveau` | Proposer un sujet (tout membre actif, projet non clos) ; créer un projet (administrateurs et modérateurs) |

**Anonymat.** Les noms viennent de `GET /groups/:id/members/names` ; la fonction pure `argumentAuthorLabel` (`lib/domain/debate_rules.dart`) est le miroir de celle du web (« Vous », « Vous (Membre N) », nom résolu, « Un membre du groupe », « Membre N », « Membre anonyme »). Aucune identité n'est déduite, aucun identifiant ni lien de fiche n'est affiché. Les questions, problèmes, solutions et leurs réponses sont nominatifs pour tous les modes, comme sur le web.

**Secret des votes.** La valeur d'un vote (final, d'intérêt, de choix) n'est jamais écrite sur le disque, journalisée ni placée dans une URL : elle n'existe que dans l'état de l'écran, libéré à la sortie (`test/secret_static_test.dart`, `test/vote_final_test.dart`). La répartition n'est affichée que si l'API la renvoie.

**Hors ligne.** Aucun mode hors ligne : un contenu déjà affiché reste avec « Connexion perdue : informations chargées à 14:32 » et « Réessayer » ; le texte saisi est conservé en mémoire le temps de l'écran. Une création n'est jamais renvoyée automatiquement : après un échec réseau, « Vérifier » relit la liste avant tout « Renvoyer ».

**Temps réel.** L'événement SSE `contribution` affiche un bandeau « N nouvelles contributions · Afficher » sans rien insérer sous les yeux ; `ready` et le retour au premier plan relisent l'état.

**Ce qui reste sur le web** : réalisation (tâches, responsables), fiche d'un membre, modération (centre de modération, sanctions), suivi/historique du sujet, prolongation du débat, démarrage anticipé du vote d'un choix, retrait de lignes du compte rendu et approbation, changement du mode d'anonymat d'un sujet.

**Contre une API locale** (Windows) : voir plus bas ; pour l'émulateur Android, `--dart-define=API_BASE_URL=http://10.0.2.2:3001`.

## Dépendances ajoutées (tranche 13)

| Paquet | Pourquoi |
| --- | --- |
| `share_plus` | Transmettre le fichier `.ics` d'un événement au calendrier du téléphone par la feuille de partage du système (Android, iOS, **Windows** : le partage de fichiers y est pris en charge). Si la feuille de partage est indisponible ou fermée sans choix, un message honnête est affiché (« Partage annulé » n'est jamais présenté comme « prêt »). Le fichier est écrit dans un dossier temporaire dédié (`laccord_ics_*`), avec un nom nettoyé (accents translittérés), puis **supprimé après le partage** (Windows, Linux, macOS) ; sur Android et iOS la suppression est différée (le destinataire peut lire le fichier plus tard) : au démarrage, l'application supprime les dossiers `laccord_ics_*` de plus d'une heure. |
| `url_launcher` | Ouvrir le lien « Itinéraire » dans le navigateur (adresse **https** uniquement, sans identifiants). |
| `integration_test` (dev, SDK Flutter) | Parcours de bout en bout de l'application réelle sur Windows (voir plus bas). |

Aucun paquet de fuseaux horaires : `lib/core/paris_time.dart` calcule l'heure de Paris (règle européenne du dernier dimanche de mars/octobre à 01:00 UTC). Aucune génération de code, aucune dépendance lourde.

## Vérifier

```bash
flutter analyze                         # zéro message attendu
flutter test                            # unitaires + widgets (fakes en mémoire, aucun réseau)
flutter build windows --debug           # compilation Windows (plugins compris)
flutter build web --debug               # preuve de compilation (cible non supportée)
```

Contenu des tests (`test/`) :
- **Contrat** : `openapi_contract_test.dart` confronte chaque DTO (`lib/data/dto_*.dart`, déclarés par des `Spec` dans `lib/data/contract.dart`) à `openapi/openapi.json` : champs, types, nullables, énumérations, jamais plus strict que l'API ; génère des réponses conformes (complètes, avec nulls, minimales) et vérifie que le client les lit ; un champ obligatoire manquant donne une `FormatException`, donc un `InvalidResponseFailure`, jamais un crash. Une **valeur d'énumération inconnue** (API plus récente) ne casse jamais un écran : seul ce test de dérive est strict (`strictEnumValidation`) ; à l'exécution, les énumérations d'affichage retombent sur une valeur neutre (catégorie « Autre », niveau « Information », statut « à vérifier »…) et celles qui pilotent une action (réponse d'événement, valeur de réponse d'un sondage, format du sondage) écartent seulement l'élément concerné de la liste.

- **Dépôts HTTP** (`http_community_repositories_test.dart`, `api_client_extra_test.dart`) : chaque route avec client simulé — requête conforme au contrat (chemin, méthode, corps, paramètres), succès, 401/403/404/409/429/503 (`Retry-After`, `SEALING_PENDING`), JSON invalide, réseau coupé.
- **Domaine** : heure de Paris et passage à l'heure d'été/hiver, regroupement par mois, indicateur (priorité actions > nouveautés, « 99+ »), fusion temps réel de l'accueil, `lienUrl`, extraction du code d'invitation.
- **Débat (tranche 16)** : règles pures (auteurs, mode d'anonymat effectif, droits, échéances Paris), limites de saisie relues dans `openapi.json`, dépôts HTTP (PATCH, refus typés, énumérations inconnues, secret du vote), puis un fichier de tests de widgets par écran (page sujet à chaque étape, vote d'intérêt et avis, création en Nominatif / Anonyme / Mixte, réactions, réponses, modification, précision, retrait, signalement, questions, problèmes, choix, points d'accord, compte rendu, vote final, propositions, administration, temps réel, hors ligne), chacun aussi à 200 % de police sur 320 dp avec `a11yProblems` vide.
- **Widgets** : accueil (tous états, menu au clavier et au lecteur d'écran, SSE simulé, ordre au retour), page du groupe, annonces, agenda/événements, sondages, préférences, navigation depuis le centre de notifications.
- **Accessibilité** : `a11y_screens_test.dart` balaie CHAQUE nouvel écran à 100 % et 200 % de police (aucun débordement, aucun contrôle sans libellé, cibles ≥ 48 dp) ; `contrast_test.dart` calcule les ratios WCAG de toutes les couleurs ajoutées.

### Contre une API locale réelle

Deux vérifications utilisent une vraie API (jamais lancées par `flutter test` seul). Démarrer l'API avec `MAIL_DRIVER=console`, sa sortie redirigée vers un fichier (le code de connexion y est écrit), un Postgres de dev et des secrets de dev bidons d'au moins 32 caractères et différents entre eux (`AUTH_SECRET`, `SESSION_SECRET`, `POLL_BALLOT_KEY`, `PUBLIC_TOKEN_KEY`, `EMAIL_OPTOUT_KEY`, voir `api/src/env.ts`) :

```bash
# 1. Lecture de vraies réponses par chaque dépôt (DTO, erreurs typées, SSE `home`)
flutter test test_real_api/real_api_test.dart \
  --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
  --dart-define=LACCORD_API_LOG=/chemin/vers/api.log

# 1 bis. Le débat (tranche 16) : chaque route avec les vrais dépôts, dans les trois modes d'anonymat
#    (LACCORD_API_LOG accepte plusieurs journaux séparés par une virgule si plusieurs
#    instances de l'API partagent la même file d'envoi). Compter 4 connexions par exécution :
#    l'API limite à 10 demandes de code par adresse et par heure (compteur en mémoire).
flutter test test_real_api/debate_real_api_test.dart \
  --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
  --dart-define=LACCORD_API_LOG=/chemin/vers/api.log

# 1 ter. Vote final RÉVÉLÉ : l'échéance est avancée dans la copie jetable (scripts/dev-expire-vote-final.mjs
#    refuse toute base qui n'est pas laccord_copy_*) ; DATABASE_URL = URL de cette copie, dans l'environnement
flutter test test_real_api/vote_final_revealed_real_api_test.dart   --dart-define=LACCORD_API_URL=http://127.0.0.1:3201   --dart-define=LACCORD_API_LOG=/chemin/vers/api.log   --dart-define=LACCORD_EXPIRE_SCRIPT=/chemin/absolu/scripts/dev-expire-vote-final.mjs

# 2. L'application Windows réelle pilotée de bout en bout (fenêtre visible)
flutter test integration_test/app_real_api_test.dart -d windows \
  --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
  --dart-define=LACCORD_API_LOG=/chemin/vers/api.log
```

Ces tests **refusent tout hôte qui n'est ni `127.0.0.1` ni `localhost`** (ils sont ignorés et un test échoue explicitement, sans émettre la moindre requête). Les adresses sont en `@example.test` ;
 le cookie de session reste en mémoire pendant ces tests (le coffre de l'utilisateur n'est pas touché) et n'est jamais affiché.

## Architecture

```
lib/
  core/          configuration (API_BASE_URL, horloge), thème (charte), heure de Paris
  domain/        modèles, Result<T> sealed + AppFailure sealed, interfaces de dépôts,
                 validation de lienUrl, libellés de dates (Paris), textes d'état
  data/          ApiClient (cookie, erreurs typées, Retry-After), contrat (Spec) et DTO,
                 dépôts HTTP, parseur SSE, client SSE (reconnexion), stockage de session
  presentation/  providers Riverpod, contrôleurs (accueil, notifications), routeur
                 go_router, écrans, widgets
test/support/    fakes en mémoire (dépôts fidèles au contrat, flux temps réel, annonceur,
                 actions externes), lecture d'openapi.json, contrôle d'accessibilité
```

Règles clés : aucun appel ne lève d'exception vers l'interface (résultat typé) ; 401 renvoie à la connexion et efface la session (un 401 tardif d'une ancienne session ne déconnecte pas la nouvelle) ; 403/404 n'affichent aucune donnée résiduelle ; une génération numérote chaque lecture de l'accueil (la plus récente gagne) ; les réponses d'événement et de sondage sont idempotentes côté client (double appui ignoré, état optimiste remplacé par la réponse du serveur) ; le flux SSE n'est ouvert que tant qu'un écran l'écoute et la session est active ; les dates sont toujours affichées à l'heure de Paris, l'horloge est injectée (`clockProvider`).
