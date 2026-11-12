# Tranche 9 — Annonces et bloc « À la une »

Source : doc/annonces-evenements-sondages.md §1 à §3, §7, §8, §9 (R-1000 à R-1046, R-1110), doc/notifications-et-emails.md (catalogue et niveaux d'envoi), doc/interface-page-groupe.md (bloc « À la une » au-dessus des onglets), doc/charte-graphique.md, doc/accessibilite-rgaa.md. En cas de contradiction, doc/specification-fonctionnelle-v1.md fait foi.

Les tranches 1 à 8 sont en production sur un petit VPS (1 vCPU, 2 Go) : pas de dépendance lourde, requêtes sobres. Cette tranche est la première des trois « vie quotidienne du groupe » ; **événements** (tranche 10) et **sondages** (tranche 11) suivront et réutiliseront le bloc « À la une », la table de lecture et le mécanisme de rattachement posés ici : concevoir ces éléments de façon générique quand c'est peu coûteux (ex. rattachement `groupId` + `projectId?`), sans implémenter événements ni sondages.

## Objectif : un administrateur publie, tout le monde est informé sans être noyé

1. Un administrateur (ou modérateur) ouvre « Toutes les annonces » du groupe (ou la page d'un projet) et publie une **annonce** : titre, texte, niveau d'importance (Information par défaut / Important / Urgent), rattachement (tout le groupe ou un projet), date de fin (proposée à 14 jours, modifiable ou supprimable), option « confirmation de lecture », publication immédiate ou **programmée**.
2. Les membres actifs concernés reçoivent une **notification** (centre de notifications + e-mail selon leurs préférences ; Information selon réglages, Important comme notification importante, **Urgent envoyé à tous même à ceux qui ont réduit leurs notifications**, R-1021).
3. Le **bloc « À la une »** s'affiche au-dessus des onglets de la page du groupe avec l'annonce en cours la plus importante (urgente, puis épinglée, puis importante, puis la plus récente) ; il disparaît s'il est vide ; les liens « Toutes les annonces » et « Agenda » sont toujours affichés (le lien Agenda est présent et mène à une page « Bientôt disponible » honnête tant que la tranche 10 n'existe pas).
4. Un membre ouvre une annonce, la lit ; avec **confirmation de lecture**, il clique « J'ai lu » ; tant qu'il n'a pas confirmé, l'annonce compte comme **action attendue** sur l'accueil (R-1042) ; l'auteur et les administrateurs voient « Vu par X personnes » et la liste de ceux qui n'ont pas confirmé.
5. Après sa date de fin, l'annonce quitte « À la une » et la page projet et rejoint les **archives** de « Toutes les annonces » (liste, filtres par projet et niveau, recherche par mot-clé).
6. Un administrateur peut **épingler**, **modifier**, **retirer** une annonce.

## Hors périmètre (ne pas implémenter)

- Images et pièces jointes des annonces (pas de stockage de fichiers encore) ; la description d'image sera traitée avec le stockage.
- Notifications push (mobile) : le niveau Important/Urgent se traduit par notification « important » + e-mail ; l'Urgent force l'envoi e-mail même si la préférence est « Aucune ».
- Sous-groupes et accès restreints par sous-groupe (R-1002) ; accès à un projet : tous les membres actifs du groupe y ont accès aujourd'hui, appliquer la même garde `isActiveMember` que les projets.
- Bouton « J'ai une question » (R-1046) : lien simple vers la création de sujet du projet de l'annonce si le projet existe ; pas de nouveau type d'objet.
- Événements, sondages, liens publics, invitations externes : tranches suivantes. Application mobile : non modifiée.

## Données et API (vérifier le code existant avant d'ajouter)

- `Announcement` : id, groupId, projectId?, auteur (`createdByUserId`), titre, texte, niveau (`INFORMATION|IMPORTANT|URGENT`), `epingleeAt?`, `publishAt` (immédiat = now), `endsAt?`, `readConfirmationRequired`, `retireeAt?`, `retireeParUserId?`, createdAt, updatedAt ; index (groupId, publishAt), (projectId). Statut dérivé à la lecture avec l'horloge injectée : programmée (`publishAt > now`), en cours, archivée (`endsAt <= now`), retirée.
- `AnnouncementView` (annonce, utilisateur, vuLeAt) et `AnnouncementReadConfirmation` (annonce, utilisateur, confirmé le) avec unicité (annonce, utilisateur) ; la « vue » est enregistrée à l'ouverture (upsert idempotent), jamais pour l'auteur ni un non-membre.
- Paramètres de groupe (R-1020, R-1022, R-1043, §8) : `moderateursPeuventPublierUrgent` (défaut non), confirmation de lecture par défaut par niveau (Info non, Important oui, Urgent oui), durée par défaut des annonces (14 jours) ; stockés sur le groupe ; exposés et modifiables par un administrateur sur la page paramètres existante ; compteur « annonces urgentes sur les 30 derniers jours » (R-1022).
- Routes : créer / lister (en cours + archives, filtres `projectId`, `niveau`, recherche `q`, pagination bornée) / lire / modifier / retirer / épingler-désépingler / confirmer la lecture / liste des non-confirmés et compteur de vues (admin/modérateur/auteur) / bloc « À la une » du groupe. Toutes avec gardes centralisées (`isActiveMember`, suspension) ; un **projet clos** refuse la création d'annonce rattachée à ce projet avec le même code d'erreur que les autres écritures.
- Notification : nouveau type `ANNONCE_PUBLIEE` (migration d'enum rejouable) ; émission via `notificationService.emit` existant (acteur exclu R-1614, regroupement) ; **option de forçage e-mail** pour l'Urgent qui ignore la préférence `AUCUNE`/par groupe mais jamais l'absence d'adresse e-mail ; une annonce programmée émet ses notifications **à l'heure de publication** (tâche pg-boss différée `startAfter`, idempotente — une annonce retirée ou déjà notifiée n'émet rien) ; un événement SSE d'invalidation `home` (mécanisme de la tranche 8) vers les membres concernés à la publication, au retrait, à la confirmation.
- Accueil (`GET /accueil`, `homeLifecycle.ts`) : une annonce avec confirmation de lecture non confirmée est une **action attendue** (R-1042) ; la ligne d'information peut afficher « Annonce urgente : … » ; ne pas dégrader le nombre constant de requêtes (mesurer avec 1 puis 20 groupes).
- Mettre à jour `openapi/openapi.json` (`cd api && npm run openapi:print`), y compris les nouvelles réponses d'erreur.

## Règles à respecter

- Horloge `now: Date` injectée partout (publication programmée, archivage, bornes de fin), jamais `new Date()` dans le domaine ; tests aux bornes (`endsAt == now`, `publishAt == now`).
- Qui peut publier : administrateur actif toujours ; modérateur actif pour Information et Important ; Urgent réservé aux administrateurs sauf paramètre du groupe (R-1020) ; membre simple jamais (décision à documenter : la doc ne prévoit pas de proposition d'annonce par un membre). Modifier/retirer/épingler : auteur ou administrateur ; un modérateur peut retirer ses propres annonces et épingler/retirer celles des autres (documenter).
- Confirmation avant publication d'une annonce urgente côté web : « Cette annonce sera envoyée à tous, même à ceux qui ont réduit leurs notifications. » (R-1021) ; côté API, le niveau URGENT exige un indicateur de confirmation explicite `confirmeUrgent: true` sinon erreur typée.
- Une annonce programmée est invisible (liste, « À la une », accueil, notifications) pour tout le monde sauf son auteur et les administrateurs, avec la mention « Programmée pour le {date} » (R-1035). Une annonce archivée ou retirée n'est plus affichée dans « À la une » ni sur la page projet ; l'archive reste consultable (retirée : seulement admin/auteur).
- Les annonces ne se commentent pas (R-1045). Aucune fuite entre groupes ; un non-membre et un membre en attente ne voient rien ; un suspendu est refusé.
- Texte utilisateur échappé à l'affichage (pas de `{@html}`), longueurs bornées (titre 1-120, texte 1-5000), recherche sans injection (requête paramétrée, `ILIKE` échappé ou plein texte).
- Aucune régression : les 710 tests API, 111 tests web et 68 tests de composants restent verts ; `npm run typecheck` (api) et `npm run check --workspace=web` propres. Migrations rejouables depuis une base vierge (vérifier le rejeu réel) ; index sur les nouvelles clés étrangères.

## Accessibilité (obligatoire, évaluée)

- Le niveau d'importance est annoncé en premier (« Annonce urgente : … ») et distingué par icône + libellé, pas par la couleur seule (R-1023, §9) ; contraste ≥ 4,5:1 ; cibles ≥ 44 px (classe `.standalone-link`) ; un seul `h1` par page ; fil d'Ariane (Accueil > Groupe > Annonces > Annonce) avec `aria-current`.
- Bloc « À la une » : région nommée (`aria-labelledby`), éléments dans une liste ; « J'ai lu » : bouton à libellé explicite, confirmation annoncée via `role="status"`, focus conservé ; formulaire de création : champs étiquetés avec `(obligatoire)`, erreurs `role="alert"` avec focus (composant `FormErrorFocus`), confirmation d'annonce urgente accessible au clavier (boîte de dialogue avec focus piégé et Échap ou page de confirmation).
- Pas de débordement horizontal avec un long texte ; lisible à 200 % de zoom.

## Tests exigés

- Unitaires : statut dérivé selon l'horloge (programmée / en cours / archivée / retirée), tri de « À la une » (urgente, épinglée, importante, récente), droits de publication par rôle et niveau, confirmation de lecture (idempotence), forçage e-mail Urgent vs préférence `AUCUNE`, durée par défaut et valeurs par défaut de la confirmation de lecture par niveau.
- Intégration (base réelle) : unicité des vues et confirmations sous concurrence, publication programmée via pg-boss (tâche idempotente, annonce retirée avant l'heure → rien envoyé), recherche et filtres, migrations rejouables, accueil sans N+1, aucune fuite inter-groupes ni vers un non-membre.
- Composants web : bloc « À la une » (vide/absent, ordre), formulaire de création (confirmation urgente, erreurs, focus), liste avec archives et filtres, bouton « J'ai lu ».
