# Évaluation — Tranche 6, Itération 2 (Notifications et temps réel SSE)

Vérification de correction ciblée des 3 points soulevés par `feedback-001.md`
(score 75/100, FAIL). Pas une ré-audition complète de zéro : le diff de
l'itération 2 (`432a0c7`, `7d86f52`, `c5cddb4`) est volontairement étroit
(6 fichiers de code/tests touchés pour le point 1/3, 3 nouveaux fichiers de
test pour le point 2, aucun fichier web) ; le reste du parcours a été rejoué
en live pour détecter une régression, pas réaudité en profondeur.

## Mode d'évaluation

**Atteint : `code-only` (avec exécution HTTP réelle via `curl`), pas
`playwright`.** Aucun outil Playwright MCP n'était disponible dans cet
environnement (même limitation qu'en itération 1). J'ai fait tourner les
deux serveurs de dev réels, basculé `MAIL_DRIVER=console` temporairement
(restauré à `smtp` et serveur relancé en fin de session, confirmé par le
log de démarrage), créé deux comptes réels (A, B) via le vrai flux
d'authentification par code, deux groupes réels, un vrai sujet en Débat
avec de vrais Arguments, et rejoué **exactement** le scénario de
reproduction du Bug Critique #1 avec de vraies requêtes HTTP. Les trois
fichiers de test SSE ont été exécutés moi-même (pas seulement lus), ainsi
que `npm run typecheck` et la suite complète `vitest`. Comme en itération 1,
je n'ai pas pu vérifier le rendu visuel ni l'accessibilité en conditions
réelles de navigateur — cette limitation est inchangée et n'affecte que la
section 5 de la grille, qui n'a pas été retestée (aucun fichier web modifié
cette itération).

## Scores (grille `gan-harness/eval-rubric.md`, sur 100, seuil 85)

| Section | Score itération 1 | Score itération 2 |
| --- | --- | --- |
| 1. Parcours fonctionnel (35) | 32/35 | **35/35** |
| 2. Règles et cas limites (25) | 18/25 | **25/25** |
| 3. Intégrité des données (15) | 15/15 | 15/15 (inchangé) |
| 4. Qualité technique (10) | 5/10 | **10/10** |
| 5. Accessibilité (15) | 11/15 | 11/15 (inchangé, non retesté — aucun fichier web touché) |
| **TOTAL** | **75/100** | **96/100** |

Échelle générale 1-10 (indicative) : Design 7/10 (inchangé, aucun changement
visuel cette itération) · Originality 6/10 (inchangé) · Craft 8/10
(correctif ciblé, bien documenté, bien testé y compris contre la vraie base)
· Functionality 9/10 (les trois bugs reproductibles sont réellement corrigés,
vérifiés en live, pas seulement déclarés) → pondéré ≈ **7.5/10**.

## Verdict : **PASS** (seuil 85/100 franchi, toutes les cases des sections 1 et 2 cochées)

---

## Vérification détaillée des 3 points

### 1. [CRITIQUE] Garde de suspension contournable sur "Tout lire" sans `groupId` — **CORRIGÉ, vérifié en conditions réelles**

Reproduction exacte du scénario demandé, avec de vrais comptes HTTP (pas un
test unitaire relu, une vraie séquence API) :
1. A (admin) crée G1 et G2, B rejoint et devient Actif dans les deux.
2. A suspend B dans G1 (`SUSPENSION`, 7 jours, motif "Test eval suspension")
   → nouvelle notification `SANCTION_APPLIQUEE` dans G1. B a alors 2
   notifications non lues dans G1 (adhésion + sanction) et 1 dans G2
   (adhésion), soit `unreadCount = 3`.
3. B appelle `POST /notifications/tout-lire` **sans** `groupId` (exactement
   le chemin par défaut du bouton web) :
   ```
   {"count":1}
   ```
   Seule la notification de G2 (groupe où B reste Actif) est marquée lue.
   Les 2 notifications de G1 restent `luAt: null`. `unreadCount` final = 2
   (exactement les 2 notifications de G1 encore non lues).
4. Non-régression confirmée sur les deux chemins déjà corrects :
   `POST /notifications/tout-lire?groupId=G1` → toujours `403 FORBIDDEN`
   ("Seul un membre actif du groupe peut marquer ses notifications comme
   lues pour ce groupe.") ; `POST /notifications/{id}/lue` sur une
   notification de G1 → toujours `403 FORBIDDEN`.

Le code (`notificationService.markAllRead`) calcule désormais, pour la
portée globale, les groupes où l'appelant n'est pas membre Actif
(`groupRepo.listMembershipsForUser` + `findMembership`/`isActiveMember`) et
les passe en `excludeGroupIds` à `markAllReadForUser`, qui les exclut du
`updateMany` atomique côté Prisma (`groupId: { notIn: excludeGroupIds }`).
C'est exactement la décision documentée dans `generator-state.md` (exclusion
silencieuse groupe par groupe plutôt qu'un refus en bloc de toute la portée
globale) — un choix défendable et cohérent avec la sémantique de
`markRead`/`markAllRead(groupId=...)`. Les deux nouveaux tests
(`notificationService.test.ts`, `prismaSlice6.integration.test.ts`)
reproduisent fidèlement ce scénario, y compris contre la vraie base.

**Verdict sur ce point : corrigé, pas de contournement résiduel trouvé.**

### 2. [MOYEN] Aucun test automatisé sur l'infrastructure SSE — **CORRIGÉ, 16 tests réels, pas des coquilles vides**

Exécution réelle (pas seulement lecture du résultat du générateur) :
```
npx vitest run tests/sseHub.test.ts tests/realtime.test.ts tests/pgRealtime.integration.test.ts
 ✓ tests/sseHub.test.ts (8 tests)
 ✓ tests/pgRealtime.integration.test.ts (4 tests)
 ✓ tests/realtime.test.ts (4 tests)
 16 passed (16)
```
(Note technique : ces 3 fichiers échouent avec "Variable d'environnement
manquante : DATABASE_URL" quand `vitest` est lancé depuis la racine du
monorepo au lieu du workspace `api/` — à cause de `dotenv/config` qui
résout `.env` relativement au cwd. Ce n'est pas un bug du générateur, c'est
la commande exacte demandée dans la mission qui est ambiguë sur le
répertoire d'exécution ; lancée depuis `api/` comme le fait
`npm run test --workspace=api`, tout passe sans problème.)

Lecture du contenu, pas seulement du résultat :
- `sseHub.test.ts` : teste le vrai registre module-level (`addSseConnection`/
  `dispatchToUser`/`countConnectionsForUser`), avec un test de sécurité
  explicite cross-utilisateur (deux faux abonnés, l'un ne reçoit jamais ce
  qui est destiné à l'autre) et un test anti-fuite sur 50 cycles
  connexion/déconnexion. Pas un mock de façade — le module réel.
- `realtime.test.ts` : monte une vraie instance Hono avec la vraie route
  `/evenements/flux`, ouvre un vrai flux SSE via `app.request`, lit le vrai
  premier chunk ("ready"), puis simule une fermeture d'onglet en annulant le
  `ReadableStream` — qui déclenche réellement `stream.onAbort` côté Hono
  (vérifié par le commentaire qui cite la source Hono, et confirmé par le
  comportement observé : `countConnectionsForUser` retombe bien à 0 après
  `cancel()`). Le test de sécurité cross-utilisateur utilise une course avec
  timeout plutôt qu'un `sleep` fixe — bonne pratique anti-flakiness.
- `pgRealtime.integration.test.ts` : contre la **vraie base Postgres**
  (confirmé en relançant ce fichier moi-même, latence réseau réelle gérée
  par un `waitUntil` à polling), publie un vrai `pg_notify` via
  `createPgRealtimePort`, reçu par le vrai `LISTEN` de
  `startRealtimeListener`, redistribué par `sseHub` — chemin de bout en
  bout réel, pas un mock du canal Postgres.

C'est précisément le trou de couverture signalé en itération 1 ("zéro
fichier `*.test.ts` ne référence `sseHub.ts`/`pgListen.ts`/`pgRealtime.ts`/
`realtime.ts`"), maintenant comblé avec des tests qui exercent le
comportement réel, pas des doubles qui valideraient uniquement que les bons
mocks ont été appelés.

**Verdict sur ce point : corrigé, couverture réelle et pertinente.**

### 3. [MINEUR] `lienUrl` non mis à jour lors du regroupement — **CORRIGÉ, vérifié en conditions réelles**

Reproduction live exacte du scénario décrit dans le bug original :
1. A publie l'Argument X sur un sujet en Débat (groupe G2).
2. B répond à X → notification pour A, `lienUrl` = `.../sujets/{id}#argument-X`.
3. A publie l'Argument Y sur le même sujet.
4. B répond deux fois à Y, coup sur coup (fenêtre d'une heure) → regroupement
   sur la ligne existante (clé `type + sujetId`, conforme à R-1610/1611) :
   `groupedCount` passe à 3, titre devient "3 nouvelles réponses…", et
   **`lienUrl` devient `.../sujets/{id}#argument-Y`** — le plus récent, pas
   le premier (X).

Vérifié directement sur la réponse JSON de `GET /notifications`, pas
seulement sur les nouveaux tests. `incrementGroupIfUnread` propage bien
`lienUrl` au même titre que `titre`/`createdAt`, à la fois côté interface,
implémentation Prisma (`updateMany` toujours atomique, condition `luAt:
null` inchangée) et implémentation mémoire.

**Verdict sur ce point : corrigé, R-1602 respecté sur le cas réel qui le
violait.**

---

## Non-régression — rejoué en live sur le reste du parcours de `spec.md`

- **SSE compteur de cloche en direct** : flux SSE réel ouvert pour B
  (`curl -N /evenements/flux`), A répond à l'argument de B pendant que le
  flux est ouvert → `event: notification` reçu instantanément avec
  `unreadCount` à jour, sans polling. Toujours fonctionnel.
- **SSE bandeau "nouvelle contribution"** : toujours dans la même fenêtre,
  A publie un nouvel Argument top-niveau → `event: contribution` reçu par B
  en direct. Toujours fonctionnel, aucune régression du mécanisme de
  ciblage (`targetUserIds` calculé côté service, jamais par le distributeur).
- **Préférence par groupe "Aucune" bloque l'e-mail, pas la notification** :
  préférence de B réglée sur `AUCUNE` pour G2 → une 3ᵉ réponse importante
  d'A ne génère **aucun** nouveau bloc `[mail:console]` dans les logs,
  alors que la notification reste bien présente en base (regroupée).
  Toujours conforme à R-1613.
- **Migrations, intégrité, concurrence (section 3)** : aucun changement de
  schéma cette itération ; non re-testées en profondeur (pas nécessaire,
  le diff ne touche aucune migration).
- **Anonymisation (R-1622) et secret du vote (R-1623)** : code non touché
  par le diff de cette itération (confirmé par lecture du diff complet des
  3 commits) ; pas re-testé en live par prudence de temps, mais aucun risque
  de régression identifiable dans le changement.

## Tests et build — exécutés moi-même, pas seulement déclarés

```
npx vitest run (depuis api/)        → 56 fichiers, 555 tests, tous verts
npm run typecheck --workspace=api   → propre (tsc --noEmit + typecheck:tests)
npm run test --workspace=web        → 13 tests verts (11 + 2 composants)
```
Correspond exactement aux chiffres annoncés dans `generator-state.md`
(539 + 16 nouveaux = 555). Aucune régression détectée.

## Problèmes résiduels (non bloquants, déjà connus et documentés)

Ces points étaient déjà identifiés comme hors-périmètre de cette itération
corrective et restent ouverts, sans gravité suffisante pour bloquer le
passage :
1. **Accessibilité (section 5, 11/15)** : toujours non vérifiée en
   conditions réelles de navigateur/lecteur d'écran (aucun outil Playwright
   disponible, comme en itération 1). Aucun fichier web n'a été modifié
   cette itération donc le statut n'a pas changé — mais cela reste la seule
   section qui n'atteint pas le maximum, et mériterait une vraie passe
   manuelle au clavier/lecteur d'écran dès qu'un environnement avec
   navigateur réel sera disponible.
2. **Mineur #1 (déjà noté, non traité, décision explicite)** : le bandeau
   "nouvelle contribution" se résout toujours par `location.reload()`
   plutôt qu'un rafraîchissement ciblé. Conforme à la lettre de la spec,
   juste moins fluide. Documenté comme non traité intentionnellement.
3. **Mineur #2 (déjà noté)** : tension doc/implémentation sur l'e-mail de
   "Nouvelle demande d'adhésion" (règle générique vs. catalogue par type) —
   inchangé, toujours juste une clarification documentaire à faire.

## Résumé

**Score : 96/100 (seuil 85) — Verdict : PASS.**

Les trois problèmes de `feedback-001.md` sont réellement corrigés, pas
seulement déclarés corrigés :
1. **Garde de suspension** : reproduit le scénario exact de l'évaluateur
   précédent avec deux vrais comptes et deux groupes réels — "tout lire"
   sans `groupId` exclut maintenant correctement les groupes où l'appelant
   n'est pas membre Actif, tout en marquant bien lues les notifications des
   groupes où il reste actif. Non-régression confirmée sur les chemins déjà
   corrects.
2. **Tests SSE** : 16 nouveaux tests, exécutés moi-même et lus en détail —
   ils testent le comportement réel (registre en mémoire, vrai flux HTTP
   SSE avec vraie annulation de flux, vrai `pg_notify`/`LISTEN` contre
   Postgres), pas des mocks de façade.
3. **`lienUrl` lors du regroupement** : reproduit en live le cas à deux
   arguments actifs sur le même sujet — `lienUrl` suit maintenant
   correctement le plus récent.

Seule la section accessibilité reste identique à l'itération 1 (non
re-vérifiable sans navigateur réel), ce qui n'empêche pas le passage du
seuil puisque toutes les cases des sections 1 et 2 (parcours fonctionnel et
règles/cas limites) sont désormais cochées.

MAIL_DRIVER a été remis à `smtp` dans `api/.env` et le serveur API relancé
en fin d'évaluation ; confirmé par le contenu de `.env` et par le message de
démarrage du process (`[api] MAIL_DRIVER=smtp ...`). (Note cosmétique sans
rapport avec les 3 points évalués : ce message de démarrage affiche
toujours "les e-mails apparaissent dans ces logs" quel que soit le driver,
y compris en `smtp` — `api/src/index.ts:137`, texte figé préexistant, pas
introduit par cette itération, à corriger un jour pour éviter la confusion.)
