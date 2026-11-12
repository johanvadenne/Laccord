# Tranche 8 — Navigation web et écrans Accueil, Groupe, Projet

Sources : doc/interface-ecran-accueil.md (R-200 à R-262), doc/interface-page-groupe.md (R-300 à R-361), doc/interface-page-projet.md (liste des sujets et accès), doc/charte-graphique.md, doc/accessibilite-rgaa.md, doc/gestion-des-groupes.md. En cas de contradiction, doc/specification-fonctionnelle-v1.md fait foi.

**Constat à l'origine de la tranche.** Un utilisateur réel a créé un groupe sur le site de test et n'a pas trouvé comment créer un projet : après la création, la page d'invitation n'avait qu'un lien « Revenir à mes groupes » ; la liste des groupes est un tableau de liens sans hiérarchie ; il n'y a pas de menu principal ni de fil d'Ariane ; une notification menait à une page introuvable (corrigé juste avant cette tranche). Cette tranche remplace le « squelette » web par les écrans décrits dans la documentation, **sans rien casser** des tranches 1 à 7.

Les tranches 1 à 7 sont en production sur un petit VPS (1 vCPU, 2 Go) : pas de dépendance lourde, requêtes sobres (pas de N+1), une seule requête agrégée pour l'accueil.

## Objectif : un parcours évident, de la connexion à la proposition d'un sujet

1. Après connexion, l'**Accueil** affiche « Mes groupes » sous forme de blocs (initiale colorée, nom, ligne d'information, indicateur) ; un clic ouvre le groupe.
2. Après la **création d'un groupe**, l'utilisateur arrive sur la **page du groupe** (onglet Projets, état vide invitant à créer un projet) et non plus sur une page d'invitation isolée ; l'invitation reste accessible depuis le groupe.
3. Dans la page du groupe, trois onglets : **Projets**, **Projets clos**, **Participants** ; bouton « + » (créer un projet pour un admin/modérateur ; proposer un sujet quand un projet est choisi, selon R-350 à R-360).
4. La **page d'un projet** liste ses sujets groupés par étape (à valider, vote d'intérêt, débat, relecture, vote final, réalisation, terminés/refusés) avec un chemin direct vers chacun, et le bouton « Proposer un sujet ».
5. Une **navigation globale** présente partout : en-tête (nom de l'application, « Mes groupes », cloche avec compteur de notifications non lues mis à jour en direct, avatar à initiales vers les paramètres), **fil d'Ariane** (Accueil > Groupe > Projet > Sujet), lien d'évitement « Aller au contenu », titre de page unique.
6. L'utilisateur voit en un coup d'œil, sur l'accueil, les **actions qui l'attendent** (voter, répondre à une désignation) et les **nouveautés**.

## Hors périmètre (ne pas implémenter)

- Sous-groupes et accès restreints par sous-groupe (R-330 à R-343), certification de groupe, types de groupe autres que « Village » (affichés désactivés avec « Bientôt disponible », R-250).
- Scan de QR code (R-201 : le web propose seulement la saisie d'un lien/code d'invitation), logos téléchargés (initiale sur fond coloré à la place), photo de profil (initiales, R-200).
- Réordonnancement par glisser-déposer (R-224) : seules les actions accessibles « Monter » / « Descendre » (R-225) sont construites. Palettes de couleurs personnalisées (R-260 à R-262) : une seule palette conforme au contraste.
- Mode hors ligne (bandeau seulement si trivial), recherche dans les projets clos au-delà d'un filtre simple sur le nom.
- Application mobile (Flutter) : non modifiée dans cette tranche.
- Annonces, événements, sondages, abonnements : tranches ultérieures.

## Données et API à ajouter (si absents — vérifier le code existant avant)

- **Épinglage de groupe** : table des épingles par utilisateur avec position (unique par utilisateur+groupe) ; routes pour épingler / désépingler / monter / descendre.
- **Clôture de projet** : statut du projet (en cours / clos) + date de clôture ; routes clore / rouvrir réservées administrateur et modérateur ; un projet clos est en lecture seule (R-320) : les routes d'écriture des sujets/contributions refusent avec une erreur claire (à vérifier route par route, central dans les gardes de `domain/permissions.ts`).
- **Quitter un groupe** (R-300, R-301) : confirmation côté web ; refus si c'est le dernier administrateur actif (message explicite). Vérifier ce qui existe déjà avant d'ajouter.
- **Annuler sa demande d'adhésion** en attente (R-8 « états particuliers »).
- **Résumé d'accueil** : une route agrégée (ex. `GET /accueil`) qui renvoie, pour chaque groupe de l'utilisateur : rôle, statut d'adhésion, épinglé/position, nombre de nouveautés (notifications non lues du groupe, R-232), nombre d'actions attendues, et la ligne d'information (action la plus urgente sinon dernier événement). Définition d'une **action attendue** (dérivée, pas stockée) : vote d'intérêt ouvert où l'utilisateur n'a pas voté ; vote final ouvert où il n'a pas voté ; désignation de responsable en attente de sa réponse ; demande d'adhésion à valider (si administrateur). Règle R-230 : un groupe avec actions et nouveautés n'affiche que l'indicateur d'action ; R-231 : « 99+ ». Aucune révélation du contenu d'un vote (R-80/R-1623).
- Mettre à jour `openapi/openapi.json` (`npm run openapi:print` dans `api/`).

## Règles à respecter

- Horloge `now: Date` injectée partout (échéances, « se termine demain »), jamais `new Date()` dans le domaine.
- Gardes centralisées (`isActiveMember`, suspension) sur toute nouvelle route ; erreurs typées, jamais de cast `as <code>` ; aucune fuite entre utilisateurs (l'accueil ne montre jamais un groupe dont l'utilisateur n'est pas membre, ni un compteur d'un autre).
- La navigation, les indicateurs et le compteur de la cloche restent à jour en direct via le flux SSE existant (`/notifications/sse`, tranche 6) ; un changement d'ordre en temps réel n'est appliqué qu'au retour sur l'écran (R-222).
- Les sujets d'un projet clos restent consultables ; une personne sans accès au projet ne le voit pas (R-311).
- Aucune régression : les 560 tests API et 16 tests web existants restent verts ; `npm run typecheck` (api) et `npm run check --workspace=web` propres.

## Accessibilité (obligatoire, évaluée)

- Repères (`header`, `nav` avec libellé, `main`, `footer`), un seul `h1` par page, fil d'Ariane en `nav aria-label` avec `aria-current="page"`, lien d'évitement fonctionnel au clavier.
- Menu « ⋯ » du groupe : bouton à libellé explicite (« Actions pour {nom} »), `aria-expanded`, fermeture à Échap, retour du focus, **toutes les actions atteignables sans appui long** (R-241) ; onglets du groupe avec le motif ARIA tabs ou une navigation par liens `aria-current`.
- Indicateurs jamais portés par la couleur seule : « 2 actions attendues », « 5 nouveautés » en texte accessible ; changements dynamiques annoncés discrètement (`role="status"`, temporisé), sans déplacer le focus.
- Cibles tactiles ≥ 44 px, contraste ≥ 4,5:1, lisible à 200 % de zoom, formulaires étiquetés avec `(obligatoire)` et erreurs en `role="alert"`.

## Tests exigés

- Unitaires : calcul des actions attendues et de la ligne d'information (horloge injectée, cas : aucune, vote d'intérêt ouvert, vote final bientôt terminé, plusieurs actions → la plus urgente, R-211/R-230/R-231), tri (épinglés d'abord, positions), monter/descendre aux bornes, dernier administrateur qui quitte, clôture/réouverture, projet clos en lecture seule sur chaque route d'écriture concernée.
- Intégration (base réelle) : unicité des épingles, concurrence sur monter/descendre, route d'accueil sans N+1 (compter les requêtes) ; migrations rejouables depuis une base vierge (vérifier le rejeu réel).
- Composants web : bloc de groupe et ses états (vide, en attente, erreur, chargement), menu « ⋯ » au clavier, fil d'Ariane, cloche en direct, onglets du groupe.
