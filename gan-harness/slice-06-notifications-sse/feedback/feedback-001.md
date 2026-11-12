# Évaluation — Tranche 6, Itération 1 (Notifications et temps réel SSE)

## Mode d'évaluation

**Atteint : `code-only` (avec exécution HTTP réelle via `curl`), pas `playwright`.**

Aucun outil MCP Playwright n'était disponible dans cet environnement (ni tool
Playwright exposé, ni paquet `playwright`/`@playwright/test` installé dans le
monorepo, ni navigateur headless accessible). Conformément à la consigne de
repli, je ne me suis pas contenté d'une relecture de code : j'ai fait tourner
les deux serveurs de dev réels et j'ai rejoué **tout** le parcours de test de
`spec.md` via l'API HTTP réelle (deux comptes réels créés par le vrai flux
d'authentification par code, vrais cookies de session, vrais flux SSE ouverts
avec `curl -N`, vraie base Postgres interrogée directement pour vérifier les
connexions LISTEN et les migrations). C'est donc une vérification fonctionnelle
et de sécurité réelle, pas une revue statique — mais je n'ai **pas** pu
vérifier le rendu visuel, le focus clavier réel, ni l'annonce effective par un
lecteur d'écran dans un vrai navigateur. Les points d'accessibilité ci-dessous
sont donc notés "vérifiés par lecture de code uniquement", pas par interaction
réelle, et je suis resté prudent sur leur score en conséquence.

## Scores

| Critère | Score | Poids | Pondéré |
| --- | --- | --- | --- |
| Design Quality | 7/10 | 0.3 | 2.1 |
| Originality | 6/10 | 0.2 | 1.2 |
| Craft | 6/10 | 0.3 | 1.8 |
| Functionality | 7/10 | 0.2 | 1.4 |
| **TOTAL** | | | **6.5/10** |

(Score indicatif sur l'échelle 1-10 de la méthodologie générale. Sur la grille
dédiée `gan-harness/eval-rubric.md`, sur 100, seuil 85 — voir détail ci-dessous :
**score détaillé estimé 75/100**.)

## Verdict : **FAIL** (seuil 85/100, et au moins une case non cochée en sections 1 et 2)

---

## Détail par section de `eval-rubric.md`

### 1. Parcours fonctionnel de bout en bout (35 pts) — 32/35

- [x] (4) Réponse à un Argument → notification pour l'auteur, jamais pour l'auteur de la réponse. **Vérifié en live** : B répond à l'Argument de A → A reçoit `REPONSE_CONTRIBUTION` ("Eval B a répondu à votre contribution sur « ... »."), B n'a rien reçu.
- [x] (4) Regroupement : 3 réponses dans l'heure → une seule notification, compteur incrémenté. **Vérifié** : 3 réponses consécutives sans lecture intermédiaire → une seule ligne, `groupedCount` passe de 1→2→3, titre pluralisé ("X nouvelles réponses…").
- [x] (4) SSE : compteur de la cloche augmente en direct sans recharger la page. **Vérifié par flux réel** (`curl -N` sur `/evenements/flux`) : `unreadCount` reçu en direct (1→2→3) à chaque notification émise, sans aucune requête de polling.
- [x] (4) SSE : bandeau "nouvelle contribution" en direct, sans insertion directe. **Vérifié par flux réel** : un nouvel Argument publié par A fait apparaître `event: contribution` instantanément sur le flux de B ; côté web, le gestionnaire ne fait qu'incrémenter un compteur affiché dans un bandeau (`role="status" aria-live="polite"`), jamais d'insertion DOM de la contribution elle-même. Le clic "Afficher" déclenche un `location.reload()` complet — fonctionnellement conforme à la spec mais un peu rustique (voir Mineurs).
- [x] (4) Centre de notifications : groupement par jour, ouverture + marquage lu, "Tout lire". Vérifié via l'API et lecture du code `+page.svelte`.
- [x] (4) Compte rendu approuvé → notification importante + e-mail. **Vérifié** : `cloturer-debat` (A, actrice exclue) émet `COMPTE_RENDU_A_RELIRE` pour B, avec e-mail reçu dans les logs `MAIL_DRIVER=console`.
- [x] (4) Préférence de groupe "Aucune" → pas d'e-mail, notification toujours présente. **Vérifié** : préférence groupe de B réglée sur `AUCUNE`, `approuver` le compte rendu (→ `VOTE_FINAL_OUVERT`) : notification bien créée et visible dans `/notifications`, **aucun** bloc `[mail:console]` émis pour cet envoi.
- [x] (4) Sanction → notification + e-mail avec motif. **Vérifié** : `AVERTISSEMENT` appliqué à B avec préférence par défaut → notification + e-mail reçus, motif exact reproduit dans le titre.
- [ ] (3) Permissions négatives, y compris flux SSE. **Partiellement vérifié, un bug trouvé** : les permissions négatives *ponctuelles* sont bonnes (B ne peut pas marquer la notification de A comme lue → 403 ; un utilisateur C totalement extérieur au groupe ne reçoit **rien** sur son flux SSE quand B/A agissent dans le groupe, confirmé avec trois comptes réels et trois flux SSE ouverts simultanément). **Mais** : la garde "membre Actif/suspension" n'est **pas** appliquée sur la route globale `POST /notifications/tout-lire` sans paramètre `groupId` — voir Bug Critique #1 ci-dessous. C'est une régression directe par rapport à l'exigence explicite de la spec ("toute nouvelle route doit bénéficier de la garde dès le départ, pas de régression").

### 2. Règles et cas limites (25 pts) — 18/25

- [x] (5) Préférence par groupe `DEFAUT` → repli sur préférence générale ; `IMPORTANTES`/`AUCUNE` priment. Vérifié par code (`resolveEffectiveCanalEmail`) et par observation live (bascule DEFAUT→email envoyé, AUCUNE→email bloqué, sur le même type de notification).
- [x] (4) E-mail envoyé seulement si TOUTES, ou IMPORTANTES+important — jamais si AUCUNE. Vérifié en live sur deux types distincts (`VOTE_FINAL_OUVERT`, `SANCTION_APPLIQUEE`).
- [x] (4) Aucune notification ne révèle le contenu d'un vote ni la position d'un votant. Vérifié par lecture de `renderTitre` (aucun décompte/valeur dans les gabarits `VOTE_FINAL_OUVERT`/`RESULTATS_DISPONIBLES`) et confirmé en live sur le titre réellement généré.
- [x] (4) Mode anonyme → "Un membre" au lieu du nom. **Vérifié en live** : groupe basculé en `ANONYME`, B répond à un Argument anonyme de A → titre reçu par A : "**Un membre** a répondu à votre contribution...".
- [ ] (4) Garde "membre Actif"/suspension appliquée sur les nouvelles routes — pas de régression. **NON coché, bug reproductible trouvé** (voir Bug Critique #1) : la route `POST /notifications/tout-lire` sans `groupId` (c'est-à-dire le bouton "Tout lire" par défaut du centre de notifications quand aucun filtre de groupe n'est actif — le cas d'usage le plus courant) ne vérifie **aucune** appartenance active. Un membre suspendu peut ainsi marquer comme lues ses notifications du groupe où il est suspendu via ce chemin, alors que la même action **est** correctement bloquée (403) pour une notification unique (`/notifications/{id}/lue`) et pour "tout lire" scopé à un groupe (`/notifications/tout-lire?groupId=...`).
- [x] (4) Sécurité SSE : session réelle vérifiée, pas de fuite cross-utilisateur/groupe. **Vérifié rigoureusement avec 3 comptes réels et 3 flux SSE simultanés** : un `contribution` publié pour le groupe de A/B n'atteint jamais le flux de C (outsider total, jamais connecté au groupe) ; l'acteur d'une action n'est jamais parmi ses propres destinataires (ni pour `contribution`, ni pour `notification`) ; le filtrage se fait bien à l'émission (`targetUserIds`), le distributeur `sseHub.ts` ne fait aucune décision d'accès lui-même — architecture saine et correctement implémentée pour ce qui a été testé.

### 3. Intégrité des données (15 pts) — 15/15

- [x] (5) Contrainte d'unicité `(userId, groupId)` sur `group_notification_preferences`. Confirmée dans `migration.sql` (`CREATE UNIQUE INDEX`).
- [x] (5) "Tout lire" protégé contre double exécution concurrente. **Vérifié en live** : deux requêtes `POST /notifications/tout-lire` envoyées en parallèle sur le même compte → une a renvoyé `{"count":3}`, l'autre `{"count":0}` (aucun double comptage), confirmé par l'implémentation `updateMany({ where: { luAt: null } })` atomique côté SQL.
- [x] (5) Migrations rejouables depuis une base vierge. **Vérifié moi-même** (pas seulement la déclaration du générateur) : création d'une base Postgres fraîche sur le même serveur, `prisma migrate deploy` → 10/10 migrations appliquées dans l'ordre chronologique correct, aucune erreur de FK. Base de test supprimée après vérification.

### 4. Qualité technique (10 pts) — 5/10

- [x] (4) Horloge injectée de façon cohérente pour le regroupement (fenêtre d'1h). Confirmé par lecture de `notificationLifecycle.ts`/`isGroupable` et par le comportement observé (le `now` injecté dans `emit()` gouverne la fenêtre).
- [x] (3) `typecheck`/`typecheck:tests` propres, 535 tests passent (489 + 46 nouveaux), aucune régression. **Vérifié moi-même** en relançant `npm run typecheck --workspace=api` (0 erreur) et `npx vitest run` dans `api/` (53 fichiers, 535 tests, tous verts). Côté web : `svelte-check` 0 erreur/0 avertissement, 13 tests passent.
- [ ] (3) Pas de fuite de connexion SSE ; pas de `any`/cast générique. **Partiellement coché.** La mécanique de connexion/déconnexion SSE elle-même est saine et vérifiée en live (voir "Ce qui a bien fonctionné"), mais deux problèmes de qualité pèsent ici :
  - **Aucun test automatisé ne couvre `lib/sseHub.ts`, `lib/pgListen.ts`, `lib/pgRealtime.ts` ni `routes/realtime.ts`** — zéro fichier `*.test.ts` les référence. C'est précisément l'infrastructure que la spec et cette évaluation demandent de scruter le plus ("sois particulièrement exigeant sur la sécurité de l'abonnement SSE"), et elle repose entièrement sur une vérification manuelle non reproductible automatiquement. Un futur refactor pourrait réintroduire une fuite de connexion ou un filtrage incorrect sans qu'aucun test ne le détecte.
  - **Bug de regroupement trouvé en live** (voir Bug Majeur #1) : `incrementGroupIfUnread` ne met pas à jour `lienUrl`, donc une notification groupée peut pointer vers une ancre obsolète (un ancien Argument) alors que les événements les plus récents concernent un autre Argument du même sujet.

### 5. Accessibilité (15 pts) — 11/15 *(vérifié par lecture de code uniquement, pas par interaction réelle — voir Mode d'évaluation)*

- [x] (4) Centre de notifications navigable au clavier. Par lecture de code : chaque notification est un `<button type="submit">` dans un `<form>`, le filtre de groupe est une liste de vrais liens `<a>` — tout est nativement focusable/activable au clavier sans `tabindex` artificiel. Non confirmé par un test Tab réel.
- [x] (4) Notifications non lues annoncées, pas seulement visuellement. `<span class="sr-only">(Non lue)</span>` dans le bouton, en plus du style visuel (bordure + fond). Correct dans l'intention, mais pas vérifié avec un lecteur d'écran réel.
- [x] (4) Bandeau "nouvelles contributions" annoncé sans déplacer le focus. `role="status" aria-live="polite"` sur le bandeau, aucun appel `.focus()` trouvé dans le composant — conforme à l'intention de R-683. Non vérifié avec un lecteur d'écran réel.
- [ ] (3) Préférences : étiquettes visibles, états actuels annoncés. Les étiquettes sont bien visibles (`<label for=...>`) et les valeurs actuelles sont correctement présélectionnées (`selected={...}`). **Mais** la confirmation après enregistrement (`role="status"`) suit une vraie navigation de page complète (`<form method="post">` classique, pas de `use:enhance`) : `role="status"` n'a d'effet d'annonce ARIA que lors d'une mutation DOM sans rechargement — ici le navigateur recharge intégralement la page, donc ce rôle est en pratique inerte et le lecteur d'écran se contente de lire la page comme une navigation normale (ce qui reste acceptable, mais ne correspond pas à ce que le code "prétend" faire). Non vérifié en conditions réelles, pénalité partielle par prudence.

---

## Bugs reproductibles (classés par sévérité)

### Critique #1 — La garde "membre Actif/suspension" est contournable sur le chemin UI le plus courant du centre de notifications

**Reproduction (via l'API réelle, deux comptes réels)** :
1. A (admin) suspend B dans le groupe G (`POST /groups/{G}/moderation/sanctions`, `niveau: SUSPENSION`).
2. A sanctionne B une seconde fois (`AVERTISSEMENT`) pour générer une notification fraîche non lue dans G → `unread-count` de B passe à 1.
3. B (suspendu dans G) appelle `POST /notifications/tout-lire` **sans paramètre `groupId`** (c'est exactement ce que fait le bouton "Tout lire" du centre de notifications web quand aucun filtre de groupe n'est actif — voir `web/src/routes/notifications/+page.server.ts`, action `toutLire`, qui passe `undefined` dès que le champ caché est vide).
4. Résultat observé : `HTTP 200 {"count":1}`. `unread-count` de B retombe à 0.

**Attendu** : la même garde que celle appliquée sur `markRead` (notification unique → 403 "Seul un membre actif du groupe peut...") et sur `tout-lire?groupId=...` (403 confirmé en live) devrait s'appliquer, au moins pour les notifications appartenant à un groupe où B n'est plus membre actif.

**Cause** : dans `notificationService.ts`, `markAllRead` ne vérifie `isActiveMember` que `if (groupId)` — c'est-à-dire seulement quand l'appelant precise un groupe. L'appel global (sans groupe, le cas par défaut du bouton web) traverse `notificationRepo.markAllReadForUser(requestingUserId, now, null)` sans aucune vérification de statut de membre, pour *tous* les groupes de l'utilisateur simultanément.

**Impact** : limité en gravité (cela ne fait que changer un état de lecture, pas de fuite de données ni d'action de contenu), mais c'est une violation directe et reproductible de l'exigence explicite de la spec ("Garde isActiveMember/suspension déjà généralisée en tranche 5 — toute nouvelle route doit en bénéficier dès le départ, pas de régression") et du principe de défense en profondeur attendu de ce projet (la garde existe, elle est juste appliquée de façon incohérente entre deux endpoints qui devraient avoir la même sémantique). C'est exactement le genre d'incohérence qu'un audit de sécurité signalerait.

**Comment corriger** : dans `markAllRead`, quand `groupId` est `null`, il faut soit (a) résoudre tous les groupes de l'utilisateur et exclure ceux où il n'est pas membre actif de la portée du "tout lire" global, soit (b) appliquer la garde par notification individuellement avant de les marquer lues (plus lent mais plus sûr), soit (c), le plus simple et cohérent avec le motif déjà documenté ailleurs dans le code ("le centre enregistre systématiquement l'événement... indépendamment des préférences"), documenter explicitement que "tout lire" global est volontairement permissif car il ne fait que changer un indicateur de lecture jamais exposé à un tiers — mais dans ce cas, il faut aussi retirer le commentaire trompeur de `markRead` qui laisse penser que c'est un principe général du module. En l'état, le code contredit sa propre documentation interne.

### Majeur #1 — `lienUrl` n'est pas mis à jour lors du regroupement inter-arguments (ancre obsolète)

**Reproduction** :
1. A publie l'Argument X sur un sujet en Débat.
2. B répond à X → notification "Eval B a répondu..." pour A, `lienUrl` pointe vers `#argument-X`.
3. A publie un second Argument Y **sur le même sujet**.
4. B répond deux fois à Y, coup sur coup.
5. Observé : les deux réponses sur Y sont regroupées avec la notification **existante** de l'étape 2 (la clé de regroupement est `type + sujetId`, pas `type + argumentId`, conformément à R-1610/1611 tel que rédigé dans la spec) → une seule notification, titre "5 nouvelles réponses...", mais `lienUrl` reste figé sur `#argument-X` (le tout premier argument), alors que les événements les plus récents concernent l'argument Y.

**Cause** : `prismaNotificationRepo.incrementGroupIfUnread` met à jour `titre`, `createdAt`, `updatedAt`, `groupedCount`, mais jamais `lienUrl`.

**Impact** : viole partiellement R-1602 ("un appui ouvre l'écran concerné") — l'utilisateur clique sur "5 nouvelles réponses" et est renvoyé vers le tout premier argument concerné, pas vers le plus récent, ce qui est trompeur une fois qu'un sujet compte plusieurs arguments actifs en parallèle (un cas d'usage parfaitement normal, pas un cas limite exotique).

**Comment corriger** : passer `lienUrl` à `incrementGroupIfUnread` et le mettre à jour en même temps que `titre`/`createdAt`, exactement comme c'est déjà fait pour ces deux champs.

### Mineur #1 — Le bandeau "nouvelle contribution" se résout par un rechargement complet de page

`afficherNouvellesContributions()` (page sujet) fait `location.reload()`. C'est conforme à la lettre de la spec (ne jamais insérer directement sous les yeux de l'utilisateur), mais c'est une solution plus rustique qu'un appel `fetch` ciblé qui préserverait le défilement et l'état du formulaire en cours. À améliorer dans une itération future, pas bloquant.

### Mineur #2 — Incohérence doc/implémentation sur l'e-mail de "Nouvelle demande d'adhésion"

Le catalogue de la spec (§4.4, ligne "Nouvelle demande d'adhésion (administrateurs, important)") ne porte pas l'étiquette "e-mail", contrairement à "Adhésion acceptée ou refusée". Pourtant, un e-mail est bien envoyé à l'administrateur dans mon test en live, parce que la règle d'envoi est générique (`important=true` + préférence par défaut `IMPORTANTES`) et ne distingue pas par type. Ce n'est pas un bug d'implémentation (la règle R-1613 générique est respectée à la lettre), mais la documentation du générateur n'explicite pas cette tension avec le catalogue source — à clarifier dans le prochain `generator-state.md`.

---

## Ce qui a bien fonctionné (vérifié en conditions réelles, pas seulement déclaré)

- **Architecture SSE correctement cloisonnée** : connexion `pg` dédiée pour `LISTEN` (une seule, confirmée par une requête directe à `pg_stat_activity`, stable après 80 cycles de connexion/déconnexion rapide), pool `pg` dédié distinct pour `pg_notify`, et connexions pg-boss clairement séparées (`application_name = 'pgboss'` visible dans `pg_stat_activity`). Le filtrage d'accès se fait exclusivement à l'émission (`targetUserIds` calculé par les services de domaine), jamais au niveau du distributeur — bonne séparation des responsabilités.
- **Aucune fuite cross-utilisateur/groupe constatée** sur 3 comptes réels testés simultanément (A, B membres du groupe ; C totalement extérieur) : C ne reçoit jamais rien, même pendant que A et B génèrent des événements dans leur groupe.
- **Pas de fuite de connexion SSE constatée** : mémoire du process API stable (+0,8 % après 30 cycles, négligeable) ; exactement 1 connexion `LISTEN laccord_events` en base avant et après 80 cycles de connexion/déconnexion rapide.
- **R-1614 (jamais de notification pour sa propre action)** centralisé correctement dans `emit()` et vérifié sur deux déclencheurs différents (réponse à un argument, clôture de débat).
- **R-1622 (mode anonyme → "Un membre")** vérifié en live avec un groupe réellement basculé en mode `ANONYME`.
- **R-1623 (pas de contenu de vote)** vérifié à la fois par lecture des gabarits et par observation du titre réel généré.
- **Concurrence "Tout lire"** correctement protégée par un `updateMany` atomique, vérifié par deux requêtes HTTP simultanées réelles.
- **Migrations** rejouées moi-même depuis une base vierge, 10/10 appliquées sans erreur.
- **535 tests API + 13 tests web** tous verts, `typecheck` propre des deux côtés — aucune régression détectée sur les tranches 1 à 5.

## Suggestions concrètes pour la prochaine itération

1. Corriger le Bug Critique #1 : appliquer la garde "membre Actif" sur `markAllRead` même sans `groupId` explicite (au minimum, exclure les notifications des groupes où l'utilisateur n'est pas membre actif du périmètre marqué lu), ou documenter et justifier explicitement pourquoi ce chemin est volontairement exempté — pas les deux à la fois comme c'est le cas actuellement.
2. Corriger le Bug Majeur #1 : propager `lienUrl` dans `incrementGroupIfUnread` au même titre que `titre`/`createdAt`.
3. Ajouter des tests automatisés dédiés à `lib/sseHub.ts` (enregistrement/désenregistrement, dispatch ciblé par `userId`, absence de fuite vers un autre utilisateur) — actuellement zéro fichier de test ne couvre ce module directement, seulement `notificationService.test.ts` qui vérifie que `realtime.publish` est appelé avec les bons `targetUserIds` via un mock, pas le comportement réel du hub/distributeur.
4. Remplacer le `location.reload()` du bandeau "nouvelle contribution" par un rafraîchissement ciblé (fetch + mise à jour du compteur de la liste) pour une expérience plus fluide.
5. Clarifier dans `generator-state.md` la tension entre le catalogue source (colonne "e-mail" par type) et la règle d'envoi générique implémentée (préférence + `important`), pour éviter toute confusion lors d'un futur ajout de déclencheur.

## Résumé

**Score estimé : 75/100 (seuil 85) — Verdict : FAIL.**

Les trois problèmes les plus importants :
1. **Garde de suspension contournable sur le chemin UI par défaut du "Tout lire"** (Bug Critique #1) — régression directe par rapport à l'exigence explicite de non-régression de la tranche 5, reproduite en live avec deux comptes réels.
2. **Aucun test automatisé sur l'infrastructure SSE elle-même** (`sseHub`/`pgListen`/`pgRealtime`/route `realtime.ts`) — la sécurité et l'absence de fuite ont été vérifiées manuellement par moi dans cette évaluation, mais rien ne protège ce comportement contre une régression future.
3. **`lienUrl` non mis à jour lors du regroupement inter-arguments** (Bug Majeur #1) — une notification groupée peut renvoyer l'utilisateur vers le mauvais argument dès qu'un sujet a plusieurs arguments actifs, cas d'usage courant et non exotique.

Le reste du parcours fonctionnel (notifications, regroupement, SSE temps réel pour le compteur et le bandeau, préférences, anonymisation, non-fuite de contenu de vote, intégrité des migrations et de la concurrence) est solide et a été vérifié en conditions réelles, pas seulement sur la base des déclarations du générateur.
