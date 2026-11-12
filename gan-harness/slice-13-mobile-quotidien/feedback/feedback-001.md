# Evaluation tranche 13 (application mobile : vie quotidienne du groupe) - iteration 001

Mode atteint : **execution reelle** (API locale PORT=3201 demarree par l'evaluateur, `MAIL_DRIVER=console`, Postgres de dev jamais reinitialise, `api/.env` jamais lu, secrets de dev bidons differents, adresses `@example.test`). Application Windows reelle lancee via `integration_test` (le mode developpeur Windows est actif : compilation et execution OK). Aucun code applicatif modifie (deux fichiers de test temporaires crees par l'evaluateur puis supprimes).

## Verdict : PASS - 93/100 (seuil 85), aucune case des sections 1 et 2 non cochee

## Preuves des verifications

- `flutter analyze` : `No issues found!`. `flutter test` : `+768: All tests passed!`. `flutter build windows --debug` : `Built build\windows\x64\runner\Debug\laccord_mobile.exe` (exit 0).
- `git diff --stat 55be83c HEAD -- api web` : vide. `git grep "print(\|debugPrint" -- mobile` : vide. Dependances ajoutees : `share_plus`, `url_launcher` seulement, justifiees dans `mobile/README.md` (qui documente aussi les ecrans, le releve `lienUrl` et le lancement contre l'API locale).
- `flutter test test_real_api/real_api_test.dart` (contre mon API) : 14/14 verts. `flutter test integration_test/app_real_api_test.dart -d windows` : `All tests passed!` en 40 s (connexion par code, accueil, groupe, annonce + J'ai lu, evenement + reponse, sondages choix/dates + resultats, preferences, epingler, quitter).
- **Conformite du contrat, test independant** (utilisateurs, groupe nomme avec emoji et `<script>`, 3 annonces INFORMATION/IMPORTANT/URGENT de 4000 caracteres avec emoji/HTML, annonce programmee, annonce retiree, 4 evenements dont complet + liste d'attente, annule avec motif, a cheval sur la nuit DST du 25-26 oct. 2026 et sur mars/avril 2027, 4 sondages choix/dates nominatif/anonyme dont 10 dates) : chaque reponse passee dans `consumedRoutes[].parse` : **0 echec de parsing**. Champs de l'API ignores par le client (tous sans consequence) : `createdByUserId`, `retireeAt`, `createdAt/updatedAt`, `canEdit/canManage/canSeeReaders/vuPar`, `totaux.reponsesVient/PeutEtre/EnAttente`, `organizerUserId`, `desaccord`, `seuilDebatPct`, `debatSujetId`, `evenementId`, `canCreateDebate/Event` (tranche 14 / gestion). Aucun 500 provoque par ce que l'app envoie (les 400 rencontres venaient de mon propre script : mauvais noms de section, `personnesMax > placesMax`).
- Cas reels observes : annonce programmee/retiree -> `404` -> `NotFoundFailure` "Cet element n'existe pas..." ; reponse a un evenement annule -> 409 message FR ; personnes=21 -> 400 "Champs invalides : personnes" ; carla sur evenement a 2 places deja a 1 -> `maReponse = {EN_ATTENTE, 2, positionAttente 1}` correctement lu ; sondage apres cloture -> 409 "Ce sondage est termine" ; `.ics` recupere (`BEGIN:VCALENDAR`... `DTSTART:20261025T200000Z`), `.ics` annule `SEQUENCE:1`.
- **Secret des sondages anonymes** : API, sondage anonyme en cours (0, 1 puis 2 reponses) : `visible:false, raison:"A_LA_FIN", resultats:null, participantCount:null` ; apres cloture avec 2 repondants (< seuil 5) : `raison:"SEUIL", resultats:null`. Client : `results()` -> `view=false` dans tous les cas masques ; garde cote client documentee et testee (`polls_widget_test.dart`, `SEALING_PENDING` 503 : message, delai, Reessayer). Cas anonyme >= seuil non reproduit en reel (5 comptes necessaires), couvert par test de widget.
- **lienUrl** : `grep lienUrl api/src` -> 14 formes (`/`, `/groupes/<g>`, `/membres`, `/annonces/<id>`, `/evenements/<id>[/invites]`, `/sondages/<id>[/invites]`, `/sanctions`, `/sujets/<id>[#argument-|/compte-rendu|/vote-final|/realisation]`, `/taches/<id>`) toutes gerees avec la bonne destination (verifie par ma propre table de 58 cas). Hostiles tous -> `/notifications` : `javascript:`, `//evil.com`, `///evil`, `https://evil.com`, `/\evil`, `..%2f`, `/../x`, `%2e%2e`, `/./`, `data:`, `file:`, `intent:`, `laccord:`, `mailto:`, id de 65 et 100 000 caracteres, `/groupes/é`, espace, `／／` (barre pleine chasse), NUL, `<script>`, `;`, majuscules, emoji, `%00`, `/groupes//g1`, `/annonces/<id>/invites` (hors forme). Seule tolerance : un NBSP/U+2028 en tete ou en queue est elague par `trim()` (`" /groupes/g1"` -> groupe g1), sans risque.
- **Securite client** : cookie jamais journalise (aucun `print`), `flutter_secure_storage`, `requireHttps: !kDebugMode` + garde d'URL, `followRedirects=false` (HTTP et SSE) -> `RedirectFailure`, cookie accepte seulement d'un 2xx de la route de connexion, 401 tardif ignore si la session a change. `itineraireUrl` : `safeExternalUri` (https, hote, sans identifiants). `.ics` : valide, nom de fichier assaini (`[a-z0-9-]`, 40 car.).
- **Dates** : `lib/core/paris_time.dart` sans dependance (dernier dimanche de mars/octobre 01:00 UTC, relu et correct pour 25/10/2026 et 28/03/2027), `ParisWall`, horloge injectee (`DateTime.now()` seulement dans `systemClock`). Evenements 25-26 oct. 20:00Z-03:00Z et 31 mars-1er avril 2027 lus sans erreur.
- **Accessibilite** : `test/a11y_screens_test.dart` balaie 13 ecrans (accueil, page du groupe, parametres, annonces, annonce a confirmer, agenda, evenement, evenement annule, sondages, sondage a choix, sondage de dates + resultats, preferences, rejoindre) a 100 % et 200 % : aucun debordement, aucun controle sans libelle, cibles >= 48 dp, avec defilement. `contrast_test.dart` calcule les ratios WCAG (>= 4.5 texte, >= 3 fond) clair et sombre.

## Grille

### 1. Parcours fonctionnel (35)
- [x] 5/5 Connexion + accueil reel (integration Windows + test reel : blocs, indicateurs, epingles, menu, rejoindre colle, quitter, dernier admin refuse)
- [x] 4/4 Page du groupe (A la une, onglets, liens)
- [x] 5/5 Annonces (niveau, J'ai lu idempotent, programmees/retirees = 404)
- [x] 5/6 Evenements (reponse, liste d'attente, annule, participants selon visibilite, `.ics` recupere). -1 : la feuille de partage reelle de `share_plus` sous Windows n'a pas ete declenchee (faux `ExternalActions` en test) ; transmission du `.ics` non prouvee en reel.
- [x] 6/6 Sondages (choix/dates, anonymat avant reponse, masque/`SEALING_PENDING`, jamais de resultat anonyme avant la fin)
- [x] 4/4 Preferences + centre de notifications
- [x] 4/5 Permissions negatives : 401/403/404/409/429/503 typees, jamais de trace brute. -1 : 429/503 et projet clos/suspendu verifies seulement par tests unitaires/widgets, pas provoques sur l'API reelle.
Sous-total 33/35

### 2. Regles et cas limites (25)
- [x] 5/5 `lienUrl`
- [x] 5/5 DTO conformes (0 echec de parsing sur reponses reelles, `openapi_contract_test` vert)
- [x] 4/5 Temps reel : SSE `home` reel recu (test reel), generation REST/SSE, flux ferme (`onCancel` annule timers, subscription, `client.close()`). -1 : aucune mesure de fuite en execution reelle (analyse de code seulement).
- [x] 5/5 Dates
- [x] 4/5 Pas de secret journalise, stockage securise, HTTPS release, api/web intacts. -1 : le `.ics` est ecrit dans `%TEMP%\laccord_ics_*` et **n'est jamais supprime** (voir M1).
Sous-total 23/25

### 3. Integrite et architecture (15) : 14/15
- 5/5 couches data/domain/presentation, interfaces + fakes ; 5/5 generations REST/SSE, 401 tardif ; 4/5 idempotence (`_submitting` sondage, double appui ignore, "meme reponse = aucune requete") : -1 pour l'absence de test de latence reelle (non reproduit sur l'API).

### 4. Qualite technique (10) : 10/10
- 4/4 analyze ; 4/4 768 tests verts + build Windows ; 2/2 README.

### 5. Accessibilite (15) : 13/15
- 4/4 libelles, cibles 48 dp (balayage des 13 ecrans) ; 3/4 200 % : tests de widget seulement, pas d'agrandissement reel de la police Windows ; 3/4 niveau/statuts en texte, annonces dynamiques discretes : aucun lecteur d'ecran (Narrator) utilise, menus/dialogues (menu du groupe, confirmations) absents du balayage ; 3/3 contrastes calcules.

**Total : 33 + 23 + 14 + 10 + 13 = 93/100**

## Bugs par gravite

### Critique
Aucun.

### Majeur
Aucun.

### Mineur
- **M1 - Fichier `.ics` sensible laisse dans le dossier temporaire.** `lib/presentation/external_actions.dart`, `shareCalendar` : `Directory.systemTemp.createTemp('laccord_ics_')` puis jamais de suppression (le commentaire "le systeme le nettoie ensuite" est faux sous Windows). Le fichier contient titre, lieu, UID et identifiant de groupe. Reproduction : appuyer sur "Ajouter a mon agenda" sur Windows, ouvrir `%TEMP%`, le dossier `laccord_ics_*` persiste. Correctif : supprimer le dossier apres retour de `SharePlus.share` (ou au demarrage suivant) dans un `finally`.
- **M2 - Enumerations strictes : une valeur inconnue casse toute la page.** `EnumSpec` dans `contract.dart` rejette tout code non liste (ex. nouvelle `categorie` d'evenement, nouveau `niveau`) : la liste entiere devient `InvalidResponseFailure` au lieu de degrader l'element. Reproduction : test `contract_spec_test` (valeur inconnue -> `FormatException`). Correctif : valeur `inconnu` de repli pour les enums d'affichage (categorie, statut affiche), erreur stricte seulement pour les enums de securite (visibilite des resultats).
- **M3 - Parcours reel non couvert** : feuille de partage Windows, 429/503 reels, texte a 200 % reel, lecteurs d'ecran. Menu du groupe et dialogues de confirmation hors du balayage `a11y_screens_test`.
- **M4 - `trim()` de `parseLienUrl`** accepte un NBSP/U+2028 en tete/queue ; sans risque, a durcir (`raw != lienUrl` -> repli) si l'on veut une validation stricte.
- **M5 - Reponse a un evenement avec liste d'attente** : l'API renvoie `complet=false` alors qu'une reponse de 2 personnes est en attente avec 1 place restante ; l'ecran affiche donc "1 place restante" a cote d'un rang d'attente (comportement de l'API, a verifier en UI).

## Ce qui a ete laisse dans la base de dev
Utilisateurs `ev13-<timestamp>-{alice,bob,carla}@example.test` (une execution de mon test independant, deux premieres executions partielles avec des groupes sans evenements), groupes "Eval 13 ..." avec annonces, evenements, sondages (dont clotures), notifications et reponses ; plus les donnees des runs `real_api_test` (`gen13-*@example.test`) et `integration_test`. Aucune suppression ni reinitialisation. Pas d'e-mail reel (console uniquement).
