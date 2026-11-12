# Generator State — Tranche 17 (rôles et administration d'un groupe), itération 1

## Réalisé, par priorité

| Priorité | Contenu | Où |
|---|---|---|
| **P1 A** | `PATCH /groups/{groupId}/members/{userId}/role` (corps `{role}`, réponse `{userId, role, previousRole}`). Administrateur actif seulement ; cible active seulement ; idempotent ; R-03 ; journal `ROLE_MODIFIE` dans la MÊME transaction | `api/src/routes/groups.ts`, `api/src/domain/groupService.ts`, `api/src/domain/rolePolicy.ts` (règles pures), `api/src/repositories/prismaGroupRepo.ts` (`runLockedRoleChange`) |
| **P1 B** | `POST /groups/{groupId}/transfer-administration` (`{userId}`) : cible administrateur, appelant modérateur, une entrée de journal, atomique | idem |
| **P1 C** | Fiche d'un membre : section « Rôle dans le groupe » (fieldset/legend, trois radios décrits par `aria-describedby`), page de confirmation `/groupes/:id/membres/:userId/role?role=…`, retour `role="status"`, erreurs `role="alert"`, tout en GET/POST natifs (sans JavaScript) ; lien « Gérer le rôle de X » par membre actif dans Participants (administrateurs) | `web/src/lib/components/RoleForm.svelte`, `web/src/routes/groupes/[id]/membres/[userId]/**`, `web/src/routes/groupes/[id]/+page.svelte` |
| **P1 D** | Zone sensible des paramètres, `/groupes/:id/parametres/transfert` (liste de choix `MemberChoiceList`), `/transfert/confirmer` ; liens « Désigner un autre administrateur » sur les pages « quitter » et « suppression » (un lien par groupe bloquant, `groups: [{id, name}]` ajouté de façon additive à la réponse 409 `LAST_ADMIN`) ; journal lisible (« Alice a nommé Marie modérateur. », « Alice a transféré l'administration à Paul et a pris le rôle Modérateur. ») | `web/src/lib/components/MemberChoiceList.svelte`, `web/src/lib/journalRole.ts`, `web/src/routes/groupes/[id]/parametres/**`, `…/quitter`, `…/parametres/donnees/suppression`, `…/moderation` |
| **P2 E** | Ordre de Participants inchangé ; aucun doublon ni non-actif ; l'ancien administrateur perd les écrans réservés avec un 403 lisible (vérifié dans le navigateur : paramètres, transfert, inviter, membres, anonymat, noms exigés), la carte « Prochaines étapes » disparaît pour lui ; aucune nouvelle notification | vérifié par le parcours navigateur |
| **P3 F mobile** | Recherche dans `mobile/lib` : aucune mention de `LAST_ADMIN` ni de « dernier administrateur » (le mobile n'a ni départ ni suppression de compte) : **aucune modification de `mobile/`** | — |
| **G docs** | `doc/gestion-des-groupes.md` (§3.1 + note de tranche 17), `doc/interface-page-groupe.md` (§5.4), `doc/fiche-membre-et-decouverte.md` (A.3), `doc/donnees-personnelles.md`, `doc/specification-fonctionnelle-v1.md` (note en bas), `README.md` | `doc/`, `README.md` |

Au-delà de la demande : le journal affichait `ADMINISTRATEUR_DESIGNE_AUTO` (tranche 15) sans libellé et une valeur inconnue en JSON brut (identifiants) ; il affiche désormais un libellé pour la première et une phrase neutre « Action enregistrée dans le journal. » pour une valeur inconnue (jamais de plantage, jamais de JSON brut).

## Décisions (points à trancher du spec, valeurs par défaut retenues, à confirmer par l'utilisateur)

- **Rôle de l'ancien administrateur après un transfert : MODERATEUR** (constante `ROLE_AFTER_TRANSFER`).
- **Plusieurs administrateurs autorisés**, aucun plafond.
- **Aucune notification ni e-mail** pour l'intéressé ; l'accueil est invalidé (événement SSE `home`, via `homeInvalidator`, pour la cible et l'appelant ; rien si la demande est sans effet).
- **Confirmation du transfert** : page explicite, sans saisie du nom du groupe.
- **Cible en suppression de compte** : promotion en administrateur refusée (409 `TARGET_DELETION_PENDING`), autres changements permis ; un transfert vers un administrateur déjà administrateur reste valide.
- **Journal du transfert : UNE seule entrée** `ROLE_MODIFIE` avec `transfert: true`, `auteurAvant`, `auteurApres` (plutôt que deux entrées). Résumé d'un changement simple : `{userId, avant, apres}` ; jamais d'adresse, de nom ni d'identifiant d'adhésion.
- **Codes d'erreur de la route de rôle** : 403 `FORBIDDEN` (non administrateur, suspendu, en attente, parti, non-membre ET groupe inconnu : même corps), 404 `NOT_FOUND` (cible inconnue ou d'un autre groupe : même corps), 409 `NOT_ACTIVE`, 409 `LAST_ADMIN`, 409 `TARGET_DELETION_PENDING`, 400 `INVALID_INPUT` / `INVALID_JSON` ; transfert vers soi : 400 `SELF_TARGET`. Le compte en `ACCOUNT_DELETION_PENDING` est refusé par le garde existant (403).
- **Contrôle avant verrou** : un appelant qui n'est pas administrateur actif est refusé AVANT de prendre le verrou ; le contrôle est refait sous verrou avant toute écriture (relecture de l'appelant, de la cible, de la suspension éventuelle, de la suppression de compte demandée, comptage des autres administrateurs actifs).
- **`lastAdminGroups` renvoie désormais `{id, name}`** (interface `AccountDeletionRepository`) et `request()` renvoie un échec `LAST_ADMIN` enrichi de `groups`. Le message de refus ne dit plus « ou quittez-le une fois vide » (un administrateur seul ne peut pas quitter, voir (b)).
- **Pas de bump de `API_VERSION`** (changement additif ; le test de version exige `0.12.x`).

## Vérifications demandées par le spec (A)

- **(a) Lectures de `Membership.role`** : aucune mise en cache. `findMembership` relit la base à chaque requête ; `/me`, `/accueil`, la fiche, la liste des participants, les notifications et les services (annonces, événements, sondages, modération, étapes du créateur) lisent les adhésions à chaque appel. Effets d'une rétrogradation : une annonce programmée dont l'auteur n'a plus le droit de la publier est retirée à l'heure dite (`ANNONCE_RETIREE_SYSTEME`, `announcementService.retireForLostRights`) ; un sondage programmé dont l'auteur n'est plus administrateur ni modérateur n'envoie plus de notification de publication (`pollNotifier`, le sondage reste) ; les droits des événements sont relus à chaque action (`eventLifecycle`). Rien de nouveau n'a été inventé : comportement existant, non modifié.
- **(b) `leaveGroup` quand l'administrateur est seul** : `leaveMembershipUnlessLastAdmin` refuse (409 `LAST_ADMIN`) même si personne d'autre n'est dans le groupe (aucun autre administrateur ACTIF). Il n'y a pas d'issue « quitter un groupe vide » ; par contre la suppression de compte est acceptée (aucun autre membre actif : `lastAdminGroups` ne le liste pas). Comportement conservé tel quel (flux de départ intact), testé sur Postgres.
- **(c) `requireAuth` face à un compte en `ACCOUNT_DELETION_PENDING`** : refus 403 `ACCOUNT_DELETION_PENDING` partout sauf état/annulation (garde `deletionGuard`) ; testé sur la route de rôle (unitaire et navigateur).
- **(d) Invalidation de l'accueil** : `homeInvalidator.invalidate({groupId, onlyUserIds})` après validation de la transaction, filtré aux membres actifs ; la cible (et l'appelant) relisent `GET /accueil` à l'événement SSE `home`.

## Tests ajoutés

- API : `rolePolicy.test.ts` (15, matrice complète rôle x statut x cible x rôle demandé), `groupRoles.test.ts` (17, service sur dépôts mémoire dont la course sérialisée, le retour arrière), `groupRolesRoutes.test.ts` (13, statuts HTTP, validation, fuites, IDOR, `LAST_ADMIN` enrichi, suppression débloquée après transfert), `prismaSlice17Roles.integration.test.ts` (18 sur Postgres réel).
- Web : `tests/slice17Actions.test.ts` (24), `tests/component/slice17.test.ts` (27).
- Totaux `scripts/ci.sh` : API 166 fichiers / **2014** tests (baseline 1951), web **371** (347), composants **318** (290), mobile **1514** (1514) ; `flutter analyze` : aucun message ; `svelte-check`, `vite build`, audit, rejeu des migrations : verts ; sortie 0.
- **Sensibilité des tests de course vérifiée** : sans la ligne `lockGroupMembership` dans `runLockedRoleChange`, 7 tests d'intégration échouent (zéro administrateur actif, doublons de journal).
- Courses sur Postgres réel : rétrogradations croisées entre deux administrateurs (15 essais), trois administrateurs en rétrogradations croisées (8), rétrogradation contre départ (20), rétrogradation contre anonymisation du compte de l'autre administrateur (10), transferts simultanés vers deux cibles + un doublon (10), transfert contre rétrogradations (10), deux appels identiques (un seul journal). Aucun deadlock. Transaction unique rôle + journal : retour arrière testé (auteur de journal inexistant, le rôle ne change pas).

## Migration (plan et vérifications)

- `api/prisma/migrations/20261101100000_slice17_journal_role_modifie/migration.sql` : `ALTER TYPE "ModerationJournalType" ADD VALUE IF NOT EXISTS 'ROLE_MODIFIE';` (additive, aucune réécriture de données, même forme que la tranche 15). **Plan de déploiement** : `prisma migrate deploy` avant le redémarrage de l'API ; aucune étape manuelle.
- Rejeu depuis base vierge : `node scripts/replay-migrations.mjs` OK (`migrate diff` vide), aussi dans `scripts/ci.sh`.
- Application sur une copie de l'état actuel de `laccord_dev` (`laccord_copy_s17`, jetable) : 43 migrations appliquées avant, 53 après (la base de dev avait 10 migrations de retard, dont celles des tranches 15 : sans rapport avec cette tranche), 410 644 lignes avant et après, **aucune table dont le nombre de lignes change**, deux `migrate deploy` de suite (le second : « No pending migrations »), le SQL de la migration rejoué deux fois à la main : une seule occurrence de la valeur, `prisma migrate diff` vide. `laccord_dev` n'a pas été modifiée.

## Vérifié dans un vrai navigateur (Chrome sans interface via Playwright, profil temporaire, mon propre processus)

106 contrôles verts sur une API et un web lancés par moi (API 3201 sur la base jetable `laccord_copy_s17`, web 3200, `MAIL_DRIVER=console`, secrets bidons). Le détail est dans `gan-harness/slice-17-captures/e2e-result.txt` ; captures à 375 px et 640 px (= 200 % sur 1280) dans le même dossier. Parcours : permissions négatives par requêtes réelles (modérateur, membre, suspendu, en attente, ancien membre, non-membre, groupe inconnu, IDOR, cible inconnue, cibles non actives, cible en suppression, rôle hors énumération, JSON mal formé, corps vide, NUL), nommer un modérateur depuis Participants puis la fiche, vérifier ses droits à la requête suivante (création de projet 403 -> 201, centre de modération), le rétrograder (403 sans erreur 500), seul administrateur (message et refus relayés en `role="alert"` avec focus), quitter et suppression refusés avec liens, transfert (choix, confirmation, journal), ancien administrateur sans accès aux écrans réservés (403), quitter puis suppression de compte acceptée puis annulée, groupe à deux administrateurs puis seul administrateur refusé. Un seul `h1`, `main`, aucun débordement horizontal à 375, 320 et 640 px, cibles >= 44 px (mesurées) sur les nouvelles pages.
- Invariant SQL après le parcours sur la base jetable : 0 groupe du jeu de test avec des membres actifs mais sans administrateur actif (la copie hérite de 7 981 groupes de test de la base de dev qui sont dans ce cas depuis avant cette tranche ; non causés par elle).

## Limites honnêtes / non vérifié

- **Aucun lecteur d'écran réel** ; l'accessibilité repose sur la structure (fieldset/legend, `aria-describedby`, rôles ARIA testés en jsdom et dans Chrome), pas sur un test avec NVDA/VoiceOver. Contrastes : **aucune couleur ajoutée** (jetons existants : `--color-accent`, `--color-warning-*`, `--color-error*`, `--color-ink-soft`), donc pas de nouveau calcul ; les options désactivées (seul administrateur) sont atténuées à 60 % d'opacité (contrôles inactifs).
- **Zoom 200 %** simulé par une fenêtre de 640 px de large (équivalent d'un écran de 1280 px à 200 %), pas par le zoom du navigateur lui-même.
- **Fenêtre bénigne** : la vérification « cible en suppression de compte demandée » est faite sous le verrou du groupe, mais la demande de suppression elle-même ne prend pas ce verrou. Une demande qui arrive entre la lecture et l'écriture peut donc aboutir à un administrateur dont la suppression est ensuite demandée ; sans conséquence sur l'invariant (l'anonymisation désigne un héritier sous le même verrou, testé en course).
- Un administrateur dont une **suspension (sanction)** est en cours compte comme administrateur ACTIF dans le comptage des « autres administrateurs » (comme pour le départ et l'exclusion existants : `hasOtherActiveAdmin` lit le statut stocké, pas les sanctions). Il ne peut pas lui-même gérer les rôles pendant sa suspension.
- Un administrateur seul dans son groupe ne peut pas le quitter (comportement existant conservé, voir (b)) ; aucun écran n'offre de supprimer ou d'archiver le groupe (hors périmètre, aucun faux bouton).
- Le libellé du journal d'un nom introuvable (ancien membre ayant quitté) dit « un ancien membre » ; l'auteur affiche, comme avant, l'identifiant si le nom n'est pas dans la liste (comportement existant de la page, non modifié).
- Mon environnement de test a une file pg-boss héritée de la base de dev (anciens e-mails de test envoyés dans la console de l'API) : aucun envoi réel (`MAIL_DRIVER=console`).
- Pas de lien « Gérer le rôle » sur les cartes d'un membre dans d'autres écrans (seulement Participants et fiche), comme demandé.

## Nouvelle variable d'environnement

**Aucune.**

## Dev Server

Aucun serveur n'est laissé en marche à la livraison (mes instances de test sur les ports 3200 et 3201 ont été arrêtées par leur PID ; la base jetable `laccord_copy_s17` est supprimée). Pour rejouer : `node scripts/copy-dev-db.mjs create laccord_copy_x`, appliquer `prisma migrate deploy` sur la copie, lancer l'API (3201) et le web (3200) avec `MAIL_DRIVER=console` et des secrets bidons de plus de 32 caractères différents.

## Corrections après évaluation 001 (81/100 provisoire)

| # | Point | Correction | Preuve |
|---|---|---|---|
| 1 | **R-03 cassée avec un administrateur suspendu par sanction** | Source unique : `hasOtherActiveAdmin(tx, groupId, exceptId, now)` ne compte que les administrateurs au statut Actif SANS Sanction(SUSPENSION) non expirée à `now` (index `(userId, niveau, expireAt)`). Utilisée par le changement de rôle, le transfert, le départ (`leaveMembershipUnlessLastAdmin(id, now)`), l'exclusion et `updateMembershipStatus`. `lastAdminGroups(userId, now)` (suppression de compte) et l'anonymisation (autre administrateur, héritier : membre actif non suspendu, à défaut le plus ancien actif) utilisent la même notion. `applySanction(SUSPENSION)` sur un administrateur prend le verrou du groupe (`withMembershipLock`, verrou d'abord, jamais l'inverse) et refuse (409 `LAST_ADMIN`) de suspendre le dernier administrateur effectif ; la suspension et le changement de rôle sont donc sérialisés | `prismaSlice17Suspension.integration.test.ts` : suspension puis auto-rétrogradation (409), puis départ, puis exclusion, expiration, suspension refusée du dernier administrateur, course suspension / rétrogradation (15 essais), héritier non suspendu, suppression de compte bloquée puis libérée |
| 2 | Perdant d'une course : refus générique | Message dédié « Vos droits d'administrateur ont changé pendant l'opération : rechargez la page. » (403 `FORBIDDEN`), relayé par le web en `role="alert"` | `slice17Corrections.test.ts` |
| 3 | Verrou tenu longtemps (P2028 -> 500) | `app.onError` : code Prisma `P2028` -> 503 `BUSY` + `Retry-After: 2`, jamais 500 ; documenté dans openapi (503 sur les deux routes) | test dédié (route de rôle et de transfert) |
| 4 | Message révélant la suppression de compte | Texte public : « Cette personne ne peut pas devenir administrateur pour le moment. » (code interne `TARGET_DELETION_PENDING` conservé) | test |
| 5 | Fiche : succès via `?role=` | Message passé par un cookie à usage unique (`laccord_flash_role`, posé par l'action, lu puis supprimé par la fiche, montré à un membre actif seulement) ; `?role=` n'affiche plus rien ; garde `isRole` sur le libellé ; section « Rôle » remplacée par une explication pour une personne suspendue (champ additif `suspended` de la fiche) | `slice17Actions.test.ts`, composants |
| 6 | Transfert | Les autres administrateurs ne sont plus proposés (note explicative) ; `targetRole` inutilisé retiré | tests |
| 7 | `role="alert"` rendu au chargement | Message focalisé (`tabindex=-1` + focus), relié au groupe par `aria-describedby` | composant |
| 8 | Description openapi du PATCH | Corrigée (400 : rôle/corps/JSON/NUL ; identifiant inconnu : 404) ; `openapi.json` régénéré ; mobile (contrat) vert | `flutter test` des deux tests de contrat |
| 9 | Cibles tactiles | Liens de fiche de Participants et liens de saut du centre de modération à 44 px ; cases radio à 24 px | non remesuré dans un navigateur après correction (voir limites) |
| 10 | Administrateur suspendu non compté | Participants indique « suspendu » (champ additif `suspended`), choix de transfert désactivé avec explication en texte, fiche explicative | tests |

Nouvelle variable d'environnement : **aucune**. Contrat : champs additifs `suspended` (participants, fiche) et réponse 503 documentée.

**Non fait / non vérifié** : le parcours navigateur complet n'a pas été rejoué après ces corrections (cookie à usage unique, focus de l'erreur, tailles de cibles : couverts par tests unitaires et de composants seulement). Le contrôle « dernier administrateur effectif » refuse aussi de suspendre un administrateur quand les autres sont suspendus ; un administrateur déjà suspendu qui quitte ou est exclu est encore traité comme actif par `leaveMembershipUnlessLastAdmin` (conservateur : au pire un refus `LAST_ADMIN`).
