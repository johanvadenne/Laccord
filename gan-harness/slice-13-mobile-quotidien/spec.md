# Tranche 13 — Application mobile : la vie quotidienne du groupe

Source : doc/interface-ecran-accueil.md, doc/interface-page-groupe.md, doc/annonces-evenements-sondages.md (§3 à §5, côté membre), doc/notifications-et-emails.md, doc/parametres-utilisateur.md (§4), doc/charte-graphique.md, doc/accessibilite-rgaa.md, `openapi/openapi.json` (contrat de l'API). L'application mobile Flutter (`mobile/`, tranche 7) est en **lecture seule** et pointe sur `https://api.vad-n.fr` ; l'API, elle, a avancé de 6 tranches (accueil agrégé, annonces, événements, sondages). Cette tranche **rattrape le retard côté membre** : consulter ET répondre.

**Aucune modification de `api/` n'est prévue.** Si un manque bloquant est trouvé dans l'API, le consigner dans `generator-state.md` (ne pas modifier l'API en silence). `web/` n'est pas touché non plus.

## Objectif : un membre vit son groupe depuis son téléphone

1. **Accueil** (`GET /accueil`) : blocs par groupe (initiale colorée, nom, ligne d'information, indicateur « N actions attendues » prioritaire sur « N nouveautés », « 99+ »), groupes épinglés d'abord, états (aucun groupe, demande en attente non cliquable avec annulation, demande refusée, erreur avec « Réessayer », chargement en squelette) ; menu du groupe accessible sans appui long : Marquer comme lu, Épingler/Désépingler, Monter/Descendre ; rejoindre un groupe par **code ou lien d'invitation** collé ; quitter un groupe depuis les paramètres du groupe avec confirmation (refus du dernier administrateur géré). Mise à jour en direct via l'événement SSE `home` (ordre appliqué au retour sur l'écran seulement).
2. **Page du groupe** : bloc « À la une » (annonce la plus importante, prochain événement, sondage) puis onglets **Projets / Projets clos / Participants** ; liens « Toutes les annonces » et « Agenda ».
3. **Annonces** : liste (en cours, puis archives) avec filtre niveau/projet et recherche ; détail avec le niveau annoncé en premier (« Annonce urgente : … ») ; bouton **« J'ai lu »** (idempotent) quand la confirmation est demandée ; les annonces programmées/retirées sont invisibles pour un simple membre.
4. **Événements** : agenda (liste groupée par mois, à venir puis « Passés », filtres projet et catégorie), détail (date/heure Europe/Paris, lieu en texte, lien « Itinéraire », statut Annulé/Complet/Liste d'attente), **réponse** Je viens / Peut-être / Je ne viens pas avec nombre de personnes, état et places restantes annoncés, participants selon la visibilité renvoyée par l'API ; **« Ajouter à mon agenda »** : télécharge le `.ics` authentifié et le transmet au calendrier du téléphone via la feuille de partage/ouverture du système (une dépendance légère et courante est acceptable ; sinon afficher un message honnête) ; propositions d'événements par un membre : **hors périmètre**.
5. **Sondages** : liste (en cours, terminés), réponse à une **question à choix** (unique/multiple) et à un **sondage de dates** (Oui / Si besoin / Non par date) avec la mention « Sondage indicatif » et le **mode d'anonymat affiché avant de répondre**, modification jusqu'à la clôture, résultats quand l'API les rend visibles (barres + valeurs textuelles, meilleure date en texte, message quand ils sont masqués ou en attente de scellement `SEALING_PENDING` 503).
6. **Préférences de notification** : écran général (e-mail : toutes / importantes / aucune) et par groupe (`/notifications/preferences`, `/groups/{id}/notifications/preference`).
7. **Notifications** : étendre la validation de `lienUrl` aux nouvelles destinations (annonce, événement, sondage, page du groupe, demandes d'adhésion). **Relever d'abord, dans le code de l'API (`api/src`), TOUTES les formes de `lienUrl` réellement produites** ; seules les formes connues et internes sont suivies, tout le reste retombe sur le centre de notifications (aucune redirection externe).

## Hors périmètre (ne pas implémenter)

- Créer/modifier/retirer annonces, événements, sondages, projets, groupes ; modération ; paramètres de groupe ; invitations d'extérieurs et liens publics ; propositions de membres.
- Participation au **débat** (arguments, questions, problèmes, choix, votes d'intérêt/final, réalisation) : tranche 14.
- Notifications push, QR code, cartes embarquées, mode hors ligne, connexion par lien magique/OAuth, cible web (reste non supportée), builds de release et stores.
- Génération automatique du client depuis OpenAPI (le client reste écrit à la main, mais **chaque DTO doit être vérifié contre `openapi/openapi.json`** par un test).

## Décisions techniques

- Réutiliser l'architecture existante : `data/` (client HTTP, DTO, dépôts) · `domain/` (modèles, `Result` sealed) · `presentation/` (écrans, contrôleurs Riverpod, go_router). Dépôts derrière des interfaces avec fakes en mémoire. Horloge injectée. Aucun `print`. Cookie de session jamais journalisé. HTTPS obligatoire en release (garde existante). Textes en français.
- **Contrat** : un test (ou script exécuté en test) compare les champs attendus de chaque DTO aux schémas de `openapi/openapi.json` (champs présents, types, nullables, énumérations) pour éviter la dérive silencieuse ; les champs inconnus de l'API sont ignorés, les champs obligatoires manquants donnent une erreur typée sans crash.
- **Erreurs typées partout** : 401 → retour connexion ; 403/404 → message clair sans donnée résiduelle ; 409/429/503 (`SEALING_PENDING`, `Retry-After`) → message adapté ; réseau → « Réessayer » ; jamais de trace brute.
- **Temps réel** : réutiliser le client SSE existant (resynchronisation à chaque `ready`, détection de flux mort, backoff) ; l'événement `home` déclenche un rafraîchissement ciblé et annoncé de façon discrète.
- Fuseau Europe/Paris pour l'affichage des dates (module commun, pas de `DateTime.now()` direct dans la logique).
- Aucune dépendance lourde ; toute nouvelle dépendance justifiée dans le README.

## Accessibilité (obligatoire, évaluée)

- Libellés sémantiques sur tous les contrôles (jamais d'icône muette), cibles ≥ 48 dp, lisible à 200 % de taille de police sans débordement (tests de widget avec `textScaler`).
- Niveau d'une annonce annoncé en premier ; statut d'un événement et état d'un sondage jamais portés par la couleur seule ; sondage de dates accessible (chaque cellule annoncée « Mardi 14 : Oui, sélectionné ») ; barres de résultats avec valeurs textuelles ; changements dynamiques annoncés discrètement (compteur, réponse enregistrée, rafraîchissement) sans déplacer le focus ; contraste conforme à la charte.

## Tests exigés

- Unitaires : DTO vs OpenAPI, dépôts avec client HTTP simulé (succès, 401/403/404/409/429/503, JSON invalide), regroupement par mois/jour (horloge injectée), validation de `lienUrl` pour chaque forme réelle, fuseau/DST, plafond « 99+ », priorité actions > nouveautés.
- Widget : accueil (états : vide, en attente, erreur, chargement, épinglés), menu du groupe au clavier/lecteur d'écran, annonce + « J'ai lu », réponse à un événement (états Complet/Liste d'attente/Annulé), sondage de dates et à choix, résultats masqués/visibles, préférences, mise à jour par SSE simulé ; chaque écran à 200 % de police.
- `flutter analyze` sans aucun message ; `flutter test` entièrement vert ; compilation Windows (`flutter build windows --debug`) ; exécution réelle de l'application sur Windows contre l'API locale si possible (voir la grille).
