# Évaluation — Tranche 17 (Rôles et administration d'un groupe) — Itération 001 — RAPPORT PARTIEL

Mode atteint : `playwright` (playwright-core + Chrome sans interface, profil temporaire, mon propre processus), API 3201 / web 3200 lancés par moi sur la base jetable `laccord_copy_ev17` (MAIL_DRIVER=console, secrets bidons distincts). `laccord_dev`, `api/.env` et la production n'ont pas été touchés.

Ce rapport est partiel : les points « non évalué » sont listés en bas. Le score est provisoire.

## Verdict provisoire : FAIL (bloquant R-03 reproduit)

Score provisoire : environ 80/100 avant correction du bloquant. Seuil 85 et aucune case non cochée aux sections 1 et 2. La case « R-03 » ne peut pas être cochée.

## Défauts

### Critique (bloquant selon la grille)

**C1. R-03 : un administrateur suspendu par sanction compte comme « autre administrateur actif ».**
Le dernier administrateur effectif peut se rétrograder et le groupe se retrouve sans administrateur utilisable. `hasOtherActiveAdmin` lit le statut stocké `ACTIF`. Il ne tient pas compte des sanctions `SUSPENSION` en cours, alors que `readEffective` les prend bien en compte pour l'appelant et la cible.

Reproduction (base jetable, groupe « EV17 deux admins », adm1 et adm2 administrateurs actifs) :
1. adm1 : `POST /groups/{g}/moderation/sanctions {targetUserId: adm2, niveau:"SUSPENSION", motif:"x", dureeJours:7}`. Réponse 201.
2. adm1 : `PATCH /groups/{g}/members/{adm1}/role {"role":"MEMBRE"}`. Réponse **200** (attendu : 409 `LAST_ADMIN`).
3. État en base : adm1 MEMBRE, adm2 ADMINISTRATEUR/ACTIF mais suspendu pendant 7 jours (jusqu'à 30).
4. adm2 : `PATCH` du rôle d'un membre et `POST /transfer-administration` répondent tous deux 403 « Seul un administrateur actif du groupe peut gérer les rôles. »
Le groupe n'a aucun administrateur capable d'agir pendant la suspension. Aucun moyen de s'en sortir avant l'échéance.

Le transfert n'est pas touché (la cible doit être effectivement active). Le risque porte sur la rétrogradation de soi ou d'un autre administrateur. Le même comptage sert au départ et à l'exclusion, hérités. `generator-state.md` le documente comme limite, mais la grille le classe bloquant.

Correction attendue : `hasOtherActiveAdmin` doit exclure les administrateurs ayant une sanction `SUSPENSION` non expirée (même condition que `hasActiveSuspension`), et avoir un test Postgres pour ce cas. Il faut aussi trancher le comportement de `leaveMembershipUnlessLastAdmin` et de l'exclusion, qui partagent le défaut.

### Majeur

**M1. Perdant d'une course entre deux rétrogradations croisées : message trompeur.** Le perdant reçoit 403 `FORBIDDEN` « Seul un administrateur actif du groupe peut gérer les rôles. », alors que la rétrogradation lui a été infligée par l'autre administrateur. Il n'y a pas de `LAST_ADMIN`. L'invariant est sauf, mais la grille demande un « message clair relayé (aussi quand la course l'emporte) ». Message à reformuler pour ce cas (« Vos droits d'administrateur ont changé entre-temps »).

### Mineur

- Les liens « (ouvrir la fiche) » de Participants mesurent 24 px de haut (cible < 44 px). Ce sont des liens de la tranche 15, pas de la tranche 17. Les nouveaux liens « Gérer le rôle de X » respectent 44 px.
- Les radios de rôle sont des `input` de 22x22 px. Le libellé voisin, cliquable, couvre la ligne (min-height 44 px), donc c'est acceptable.
- Les liens Signalements/Sanctions/Journal du centre de modération mesurent 24 px (antérieur à la tranche).
- Une personne dont le compte est en cours de suppression et qui est membre du groupe reçoit `ACCOUNT_DELETION_PENDING` en essayant de changer un rôle : comportement attendu (garde existant).
- La fiche d'un membre suspendu (200) est accessible à un administrateur et la page de confirmation répond 200. L'action échoue ensuite en 409 `NOT_ACTIVE`, déjà relayé en erreur. Je n'ai pas vérifié si la section « Rôle » est masquée pour un non-actif.

## Constats positifs vérifiés par requêtes réelles

- **Permissions négatives** : modérateur, membre, suspendu, en attente, ancien membre, non-membre, membre d'un autre groupe → 403 `FORBIDDEN` au corps identique. Groupe inconnu et non-membre sont indiscernables. Sans cookie : 401.
- **IDOR et identifiants invalides** : `userId` d'un autre groupe, utilisateur inconnu et non-membre → 404 identiques. UUID mal formé → 404. NUL dans `userId` ou `groupId` (y compris en suffixe) → 400 typé. Le NUL dans le corps (`role`, `userId`) → 400. Aucun 500.
- **Corps** : rôle hors énumération, minuscule, nombre, `{}`, corps vide, JSON mal formé, tableau, `null` → 400 typés. Champs en trop : ignorés (200 idempotent).
- **Cibles** : suspendue, en attente, partie → 409 `NOT_ACTIVE` (même pour le transfert). Promotion en administrateur d'une cible en suppression de compte → 409 `TARGET_DELETION_PENDING` (autres rôles permis). Transfert vers soi → 400 `SELF_TARGET`. Rétrogradation du seul administrateur → 409 `LAST_ADMIN`. Même rôle → 200 idempotent.
- **Concurrence (API réelle, Postgres réel, 0 anomalie)** :
  - rétrogradations croisées entre deux administrateurs, 20 essais : 15 fois 200/403 et 5 fois 403/200, jamais 200/200 ;
  - trois administrateurs, rétrogradations circulaires plus rétrogradations de soi, 20 essais : journal égal au nombre d'administrateurs perdus ;
  - rétrogradation contre départ, 20 essais ;
  - deux départs contre une rétrogradation, 12 essais ;
  - transferts croisés et en double, 20 essais ;
  - transfert contre rétrogradations, 20 essais ;
  - 8 appels identiques → 8 réponses 200 et **1 seule** entrée de journal.
  Jamais zéro administrateur ACTIF (statut stocké), aucun deadlock, aucun doublon de journal.
- **Journal** : « Evadm1 a nommé Evmem1 modérateur. » (libellé lisible, pas de JSON brut, visible dans le centre de modération). Une seule entrée par changement effectif ; aucune pour une demande sans effet (vérifié avec les 8 appels identiques).
- **Migration** : `prisma migrate deploy` sur la copie de l'état actuel de `laccord_dev` OK (migration `ADD VALUE IF NOT EXISTS`), second déploiement « No pending migrations », `migrate diff` vide, `scripts/replay-migrations.mjs` OK depuis base vierge.
- **openapi** : `npm run openapi:print` ne produit aucune différence avec `openapi/openapi.json` committé. `git diff HEAD~12 -- mobile` est vide : mobile non modifié.
- **Parcours web (JavaScript activé, 375 px)** :
  - Participants → lien « Gérer le rôle de X » (nom complet, 44 px) → fiche avec `fieldset`/`legend`, trois radios décrits, rôle actuel dit en texte ;
  - page de confirmation (un `h1`, consignes en clair, « Confirmer : rôle Modérateur pour X », « Annuler, ne rien changer ») → redirection → `role="status"` « Le rôle a été modifié. Rôle actuel : Modérateur. » ;
  - base : rôle MODERATEUR ;
  - le seul administrateur sur sa propre fiche : avertissement et lien « Transférer l'administration » ; en forçant la confirmation, refus affiché en `role="alert"` avec le focus placé sur le message ;
  - `?role=` invalide ou absent → redirection vers la fiche ; UUID mal formé, NUL, autre groupe, groupe inconnu → 404 ;
  - aucun débordement horizontal, un seul `h1`, un seul `main`.
- **Non-régression API** : l'ensemble de la suite API a démarré sur la base de test dédiée (résultat complet non relevé, voir « non évalué »).

## Non évalué à ce stade (à compléter)

- Parcours web **sans JavaScript** (script `b2.mjs` prêt avec `NOJS=1`, non lancé).
- Transfert d'administration dans le navigateur (zone sensible, choix, confirmation), liens depuis « quitter » et suppression de compte, page paramètres de l'ancien administrateur.
- Zoom 200 %, clavier, contrastes (le générateur déclare qu'aucune couleur n'a été ajoutée).
- Test de la course rétrogradation contre anonymisation du compte (lecture du code : même verrou de groupe et héritier désigné sous verrou, non reproduit en direct).
- Invariant SQL global après les tests (vérifié groupe par groupe dans les scripts de course, pas de balayage de toute la base).
- Trois exécutions complètes de la suite API, suites web et composants, `svelte-check`, `flutter analyze` et `flutter test`, `scripts/ci.sh` complet.
- Rollback transaction rôle + journal (testé par le générateur, non rejoué).

## Pistes pour l'itération suivante

1. Corriger C1 (exclure les administrateurs suspendus par sanction du comptage), ajouter le test Postgres correspondant, et vérifier le départ et l'exclusion avec le même comptage.
2. Message distinct pour le perdant d'une course (M1).
3. Rejouer le parcours complet avec et sans JavaScript, puis le transfert.

## Compléments (fin d'évaluation)

- Parcours web **sans JavaScript** : mêmes résultats qu'avec JavaScript. Confirmation, redirection, `role="status"` « Le rôle a été modifié. », refus du seul administrateur en `role="alert"` avec lien vers le transfert. Pas de focus automatique sans JavaScript, ce qui est normal. Aucun débordement à 375 px.
- Suite API (1 exécution, base de test dédiée) : 166 fichiers sur 166 verts. Une seule exécution sur les trois demandées.
- Reste non évalué : transfert dans le navigateur, zoom 200 %, contrastes, suites web, composants et mobile, `scripts/ci.sh`, course contre l'anonymisation en direct.

## Score provisoire (/100)

| Section | Points | Remarque |
|---|---|---|
| 1. Parcours fonctionnel (35) | 28 | R-03 (4 pts) : 0 à cause de C1 ; reste du parcours vérifié, transfert non vu dans le navigateur |
| 2. Règles et cas limites (25) | 21 | permissions, validation et concurrence solides ; M1 |
| 3. Intégrité des données (15) | 13 | migration et journal bons ; invariant SQL global non balayé |
| 4. Qualité technique (10) | 7 | suite API verte, openapi identique, mobile intact ; CI complète non rejouée |
| 5. Accessibilité (15) | 12 | structure et cibles bonnes ; zoom et contrastes non vérifiés |
| **Total provisoire** | **81/100** | FAIL : sous 85 et bloquant R-03 (C1) |
