# Tranche 10 — Événements et agenda

Source : doc/annonces-evenements-sondages.md §1, §2, §4 (R-1050 à R-1089, hors récurrence), §7, §8, §9 ; doc/notifications-et-emails.md ; doc/interface-page-groupe.md ; doc/charte-graphique.md ; doc/accessibilite-rgaa.md. En cas de contradiction, doc/specification-fonctionnelle-v1.md fait foi.

Les tranches 1 à 9 sont en production (VPS 1 vCPU, 2 Go) : pas de dépendance lourde, requêtes sobres (accueil à nombre de requêtes constant). Cette tranche **réutilise** ce que la tranche 9 a posé : rattachement `groupId` + `projectId?`, bloc « À la une » (ligne 📅 « prochain événement »), notifications avec déduplication par objet source et reprise après crash, publication différée pg-boss, droits par rôle, plafonds de débit, `FormErrorFocus`/`keepFocus`/`.standalone-link`, validation de texte (`textSafety.ts`). Étendre ces mécanismes plutôt que les dupliquer (ex. généraliser `announcementId` de la déduplication de notifications en une référence d'objet source).

## Objectif : organiser un événement, y répondre, ne pas l'oublier

1. Un administrateur ou modérateur crée un **événement** : titre, date et heure de début, fin (option), lieu en texte (adresse) avec lien « Itinéraire » (lien vers un service de cartes avec l'adresse encodée, pas de carte embarquée), description, catégorie (Fête, Réunion, Chantier collectif, Sortie, Autre), rattachement (groupe ou projet), inscription oui/non, visibilité des participants (liste visible par tous / nombre seulement ; défaut selon la catégorie).
2. Les membres actifs concernés sont **notifiés** ; l'événement apparaît dans l'**agenda du groupe**, sur la **page du projet** s'il y est rattaché, et dans le bloc « À la une » (prochain événement).
3. Un membre répond **« Je viens » / « Peut-être » / « Je ne viens pas »** avec un nombre de personnes (1 par défaut) ; la réponse est modifiable jusqu'au début de l'événement (ou jusqu'à la date limite de réponse si elle existe).
4. L'organisateur peut activer : **limite de places**, **date limite de réponse**, **liste d'attente** ; quand une place se libère, la première personne en attente est inscrite et **notifiée** (R-1057). Un événement avec date limite de réponse est une **action attendue** pour les membres qui n'ont pas répondu (R-1058).
5. Toute **modification** de date, d'heure ou de lieu notifie les « Je viens » / « Peut-être » avec ce qui a changé (« Nouvelle heure : 10 h ») ; un **événement annulé** reste visible avec « Annulé » et le motif, les participants sont notifiés (R-1070, R-1071).
6. La **veille** de l'événement, un **rappel** est envoyé aux « Je viens » / « Peut-être » (R-1066).
7. Bouton **« Ajouter à mon agenda »** : fichier de calendrier standard `.ics` valide (R-1065).
8. Un **membre simple propose** un événement (« En attente de validation », visible de lui et des admins/modérateurs) ; un admin/modérateur valide ou refuse avec **motif obligatoire** envoyé à l'auteur ; validé, le proposant devient l'organisateur (R-1087 à R-1089).
9. **Agenda du groupe** : liste chronologique groupée par mois (à venir d'abord, section « Passés »), vue calendrier mensuel sur le web (grille accessible), filtres par projet et catégorie ; n'affiche que ce que l'utilisateur peut voir (R-1080).

## Hors périmètre (ne pas implémenter)

- Événements récurrents (R-1081 à R-1086) : un événement = une date. Ne pas préparer de modèle de récurrence.
- Photos / images d'événement (R-1075, pas de stockage de fichiers), carte embarquée (R-1050 : adresse texte + lien Itinéraire seulement), bloc « On a besoin de vous » et tâches liées (R-1060 à R-1062), compte rendu de réunion (R-1076), co-organisateurs (R-1111 : un seul organisateur pour l'instant, documenter).
- Liens publics, invitations de personnes extérieures (tranche 12), sondages (tranche 11), sous-groupes, push mobile, application mobile (non modifiée).

## Données et API (vérifier le code existant avant d'ajouter)

- `Event` : id, groupId, projectId?, organisateur (`organizerUserId`), `createdByUserId`, titre, description?, catégorie (enum), `startsAt`, `endsAt?`, lieu texte (`lieu?`), `inscriptionActive`, `placesMax?` (null = illimité), `repondreAvant?`, `listeAttenteActive`, `visibiliteParticipants` (`LISTE|NOMBRE`), statut stocké (`PROPOSE|PUBLIE|REFUSE|ANNULE`), `motifRefus?`, `motifAnnulation?`, `annuleAt?`, createdAt, updatedAt, FK avec ON DELETE cohérent, CHECK (`endsAt > startsAt`, `placesMax >= 1`, longueurs). Statut affiché dérivé avec l'horloge injectée : à venir / en cours / terminé / annulé / en attente de validation / refusé.
- `EventResponse` : (event, user) unique, réponse (`VIENT|PEUT_ETRE|NE_VIENT_PAS|EN_ATTENTE`), `personnes` (1 à 20), `respondedAt` ; la liste d'attente est ordonnée par `respondedAt` (FIFO stable). Promotion de la liste d'attente **atomique** (verrou consultatif par événement) quand une place se libère (désistement, réduction du nombre de personnes, augmentation de la limite) ; jamais de dépassement de `placesMax` sous concurrence.
- Routes : créer / proposer / valider / refuser (motif) / modifier / annuler (motif) / lire / lister l'agenda (à venir, passés, mois, filtres projet et catégorie, pagination bornée) / répondre / liste des participants (selon visibilité) / `.ics` / « prochain événement » pour « À la une ». Gardes centralisées (`isActiveMember`, suspension), projet clos refuse la création rattachée, erreurs typées sans cast.
- Notifications (types ajoutés par migration d'enum rejouable) : événement publié, modifié (avec le détail du changement), annulé, rappel de la veille, place libérée / promotion depuis la liste d'attente, proposition à valider (admins), décision sur proposition (auteur). Émission via `notificationService.emit` ; **déduplication** par objet source et par type/occurrence (une modification identique rejouée n'envoie rien de plus) ; rappel : tâche pg-boss différée **idempotente** (événement annulé, déplacé ou passé → rien ; déplacé → le rappel suit la nouvelle date) ; reprise après crash comme en tranche 9.
- Accueil (`GET /accueil`, `homeLifecycle.ts`) : événement avec date limite de réponse non répondu = **action attendue** ; une proposition en attente de validation est une action pour les admins/modérateurs ; ligne d'information possible « Événement : … » ; événement SSE `home` aux bons destinataires ; **nombre de requêtes constant** (mesurer avec 1 puis 20 groupes).
- `openapi/openapi.json` mis à jour (`cd api && npm run openapi:print`).

## Règles à respecter

- Horloge `now: Date` injectée partout (début, fin, date limite, rappel de la veille, passé/à venir) ; tests aux bornes (`startsAt == now`, `repondreAvant == now`, minuit, changement d'heure d'été/hiver) ; fuseau du groupe : Europe/Paris, documenter.
- Droits : administrateur et modérateur actifs créent/modifient/annulent/valident ; l'organisateur modifie et annule le sien ; membre simple propose seulement ; un membre actif répond ; non-membre, membre en attente, suspendu refusés ; aucune fuite entre groupes ; les événements **proposés/refusés** ne sont visibles que de leur auteur et des admins/modérateurs ; événement **annulé** reste visible. Plafonds de débit comme en tranche 9 (création par auteur/heure).
- Visibilité des participants : `NOMBRE` ne révèle jamais les noms aux simples membres (ni via l'API, ni via les notifications, ni dans le HTML) ; les organisateurs voient tout.
- Texte utilisateur échappé, longueurs bornées, caractères de contrôle/NUL/surrogates refusés avec 400 typée (réutiliser `textSafety.ts`), identifiants validés côté web (`isValidId`) et chemins encodés, contrôle d'origine, aucune redirection ouverte. Le `.ics` : échappement RFC 5545 (virgules, points-virgules, retours à la ligne), `UID` stable, `DTSTAMP`, lignes ≤ 75 octets pliées, fuseau/UTC correct, `Content-Type: text/calendar`, nom de fichier assaini, pas d'injection de propriétés via le titre ou le lieu.
- Aucune régression : tests API (888), web (158) et composants (117) restent verts ; `npm run typecheck` (api, avec `typecheck:tests`) et `npm run check --workspace=web` propres ; migrations rejouables depuis une base vierge (vérifier le rejeu réel) ; index sur les FK et filtres (groupId + startsAt).

## Accessibilité (obligatoire, évaluée)

- Date, heure et lieu en texte lisible ; statut (« Annulé », « Complet », « Liste d'attente », « En attente de validation ») jamais porté par la couleur seule ; `h1` unique, fil d'Ariane `aria-current`, `<time datetime>` ; boutons de réponse en groupe radio (`role="radiogroup"` ou boutons `aria-pressed`) avec état annoncé, réponse confirmée via `role="status"` sans perdre le focus ; nombre de personnes : champ étiqueté, plage annoncée.
- Vue calendrier mensuel : vrai tableau accessible (en-têtes de colonnes/jours, `caption`, cellule annoncée « 15 novembre : Repas des anciens, 12 h »), navigation clavier mois précédent/suivant, alternative liste toujours disponible.
- Formulaire de création/proposition : champs étiquetés avec `(obligatoire)`, erreurs `role="alert"` avec focus, sélecteurs de date/heure utilisables au clavier ; confirmation d'annulation avec motif ; cibles ≥ 44 px, contraste ≥ 4,5:1, pas de débordement à 375 px, lisible à 200 %.

## Tests exigés

- Unitaires : statut dérivé selon l'horloge ; promotion de la liste d'attente (FIFO, désistement, réduction de personnes, hausse de limite) ; calcul des places restantes ; droits par rôle ; visibilité des participants ; détail du changement notifié ; calcul de la veille (Europe/Paris, DST) ; génération `.ics` (échappements, pliage, UID stable, injection) ; action attendue (date limite).
- Intégration (base réelle) : jamais plus de `placesMax` inscrits sous 50 réponses concurrentes ; promotion atomique ; rappel pg-boss idempotent (annulé, déplacé, rejoué) ; reprise après crash entre revendication et émission ; unicité (event, user) ; accueil à nombre de requêtes constant ; migrations rejouables ; aucune fuite inter-groupes ni de noms en mode `NOMBRE`.
- Composants web : formulaire (erreurs, focus, aria), boutons de réponse (état annoncé), agenda liste + grille calendrier (clavier, tableau), bloc « À la une » avec événement, états Complet / Liste d'attente / Annulé.
