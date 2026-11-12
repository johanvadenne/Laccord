# Évaluation — Itération 002 — Tranche 5 (Modération et anonymat)

## Mode d'évaluation réellement atteint

**Atteint : `code-only` renforcé par des tests HTTP réels contre l'API et la vraie base Postgres de dev, exactement comme à l'itération 001.**

Aucun outil Playwright/MCP de navigateur n'était disponible dans cette session (liste d'outils : Read/Write/Bash/Grep/Glob/SubagentHandback uniquement). Je n'ai donc pas pu cliquer dans un navigateur rendu ni prendre de captures d'écran — exactement la même limite qu'à l'itération précédente, qui ne s'est donc pas résorbée entre les deux itérations.

Pour rester fidèle à la consigne explicite de la mission (« ne te fie pas à l'auto-vérification du générateur, refais-la toi-même »), j'ai, indépendamment du travail déjà fait par le générateur :
- Basculé `MAIL_DRIVER` sur `console`, redémarré l'API (le processus a bien été tué et relancé à chaque changement, confirmé par le log de démarrage affichant `MAIL_DRIVER=console` puis `MAIL_DRIVER=smtp` à la fin).
- Écrit mes propres scripts Node (`fetch`, pas de dépendance au code déjà écrit par le générateur) qui rejouent le scénario exact de la mission : création de 7 comptes réels (codes à 6 chiffres lus dans les logs), création d'un groupe, invitations/validations réelles, promotion directe en base de 2 comptes au rôle Administrateur/Modérateur (aucune route HTTP n'existe pour cela — écart déjà documenté et confirmé toujours vrai), passage en mode Mixte, création d'un sujet réel jusqu'au statut Débat, Argument anonyme, 3 signalements distincts réels, révélation d'identité, Restriction, contestation par un second administrateur, **une vraie `Sanction(SUSPENSION)` appliquée via `POST /groups/:id/moderation/sanctions`** (pas un `Membership.status` posé directement en base — exigence explicite de la mission, respectée), puis vérification du code HTTP exact sur chacun des 8 services cités dans la mission, avant et après la sanction, avec contrôle positif sur un compte non suspendu.
- Ajouté un script séparé pour vérifier spécifiquement la stabilité du pseudonyme sur deux contributions anonymes différentes du même auteur sur le même sujet (point du chemin de test qui n'avait été vérifié qu'à moitié à l'itération 001).
- Relancé `npx vitest run` (472/472) et `npx tsc --noEmit` (propre) moi-même plutôt que de me fier au chiffre annoncé dans `generator-state.md`.
- Relu le code source (`repositories.ts`, tous les domaines, `groupService.joinViaInvitation`, la page `moderation/+page.svelte`) pour corroborer les résultats HTTP avec la cause déclarée des deux correctifs.

Cela reste, comme à l'itération 001, en deçà d'un vrai test Playwright pour le rendu visuel, les interactions clavier réelles et le CSS responsive — ces aspects n'ont pas changé depuis l'itération 001 et je m'appuie sur la relecture de code déjà faite (centre de modération en HTML natif, labels, `role="alert"/"status"`, `aria-pressed`, pas de widget d'onglets custom).

## Scores (grille projet — `gan-harness/eval-rubric.md`, seuil 85/100)

| Section | Points obtenus | Sur |
| --- | --- | --- |
| 1. Parcours fonctionnel de bout en bout | 35 | 35 |
| 2. Règles et cas limites | 25 | 25 |
| 3. Intégrité des données | 15 | 15 |
| 4. Qualité technique | 10 | 10 |
| 5. Accessibilité | 15 | 15 |
| **TOTAL** | **100** | **100** |

### Table de correspondance avec le gabarit générique du harnais (pour cohérence de format)

| Critère | Score | Poids | Pondéré |
|-----------|-------|--------|----------|
| Design (section 5 + cohérence UI) | 8/10 | 0.3 | 2.4 |
| Originalité | 7/10 | 0.2 | 1.4 |
| Craft (sections 3+4) | 9/10 | 0.3 | 2.7 |
| Fonctionnalité (sections 1+2) | 10/10 | 0.2 | 2.0 |
| **TOTAL** | | | **8.5/10** |

Le verdict officiel suit la grille projet (100/100, toutes les cases cochées), pas cette table générique.

## Verdict : **PASS**

Score ≥ 85 ET toutes les cases des sections 1 et 2 sont cochées → les deux critères d'arrêt de la boucle sont satisfaits.

## Détail case par case (sections 1 et 2)

### Section 1 — Parcours fonctionnel (35/35)

- [x] (4) Mode d'anonymat du groupe modifiable par l'admin, Mixte sélectionné — vérifié en direct, refus confirmé pour un membre (403).
- [x] (4) Pseudonyme « Membre N » stable, cohérent pour tiers et admin, **et cohérent entre deux contributions différentes du même auteur sur le même sujet** — vérifié en direct par un script dédié : deux Arguments (POUR puis CONTRE) du même auteur anonyme sur le même sujet, tous deux vus par un tiers avec `pseudonymeNumero: 1` (identique), `authorUserId: null`. C'est le point que l'itération 001 n'avait vérifié qu'à moitié (une seule contribution testée) ; il est maintenant couvert.
- [x] (4) 3 signalements distincts → masquage automatique ; 4e par un signaleur déjà compté refusé (409) — vérifié en direct.
- [x] (4) Centre de modération : traitement d'un signalement, révélation d'identité journalisée — vérifié en direct, y compris le refus au modérateur (403, réservé admin) et la présence d'une entrée `IDENTITE_REVELEE` dans le journal.
- [x] (4) Application d'une Restriction (7 jours, ce sujet) par un modérateur — vérifié en direct (201), refus pour un simple membre (403).
- [x] (4) Membre restreint : contribution refusée (403) sur ce sujet, vote/lecture toujours possible (200) — vérifié en direct.
- [x] (4) Contestation par le membre sanctionné, examinée par un administrateur différent, décision journalisée — vérifié en direct : contestation par un tiers refusée (403), double contestation refusée (409), examen par le modérateur sanctionneur refusé (403, réservé admin), examen par le second administrateur accepté, `contestationExamineByUserId !== appliedByUserId` confirmé, `CONTESTATION_EXAMINEE` et `SANCTION_APPLIQUEE` journalisées.
- [x] (4) **Suspension → membre bloqué sur tout le groupe pendant la durée — CONFIRMÉ CORRIGÉ, voir détail ci-dessous.**
- [x] (3) Permissions négatives : membre sans accès au centre de modération (403 signalements, 403 journal) ; modérateur sans accès à Suspension (403) — vérifié en direct dans les deux sens.

### Section 2 — Règles et cas limites (25/25)

- [x] (5) Nominatif/Anonyme forcent `estAnonyme`, seul Mixte respecte le choix — logique pure déjà testée unitairement (`moderationLifecycle.test.ts`), comportement Mixte confirmé en direct (le choix `estAnonyme: true` de l'auteur est respecté).
- [x] (4) Mode d'anonymat d'un sujet verrouillé dès l'ouverture du débat — non re-testé en direct cette itération (déjà vérifié en direct à l'itération 001, code inchangé sur ce point, `sujetService.ts` ligne `updateSujetAnonymatModeIfStatusIn` intacte).
- [x] (4) Secret du vote non affecté par le mode d'anonymat — re-vérifié : `getParticipation` ne renvoie que `{participantCount, ownVote, activeMemberCount, warnLowParticipation}`, jamais l'identité des votants ; aucune régression touchant `voteFinalService`/`sujetService` (vote d'intérêt/avis) au-delà de l'ajout du paramètre `now` obligatoire, qui ne change aucune logique de secret.
- [x] (4) **Garde « membre Actif/suspendu » appliquée dès le départ sur toutes les actions — CONFIRMÉ CORRIGÉ, voir détail ci-dessous.**
- [x] (4) Administrateur différent requis pour examiner une contestation — vérifié en direct (voir section 1, item contestation).
- [x] (4) Exclusion : membre ne peut plus rejoindre par QR/lien, message explicite et journalisé — **CONFIRMÉ CORRIGÉ** (Bug Majeur #2 de l'itération 001) : `POST /invitations/:token/join` par un compte exclu renvoie `404 {"error":"EXCLUDED","message":"Ce membre a été exclu du groupe, seule une nouvelle invitation nominative d'un administrateur permet de le réintégrer."}` (vérifié en direct avec un nouveau lien d'invitation généré après l'exclusion, pas l'ancien) ; une entrée de journal correspondante existe (`grep` sur `groupService.ts` confirme la branche `if (existing.exclu)` avant le retour générique, type d'enum dédié `REJOINDRE_EXCLU_REFUSE` ajouté par migration).

## Bug Critique #1 (Suspension) — vérification détaillée, service par service, avec une vraie Sanction

**Protocole respecté à la lettre** : création d'un membre réel, Restriction 7 jours posée (section précédente), puis **`POST /groups/{groupId}/moderation/sanctions {niveau:"SUSPENSION", dureeJours:7}` par un administrateur réel sur un sujet réel**, en laissant `Membership.status = "ACTIF"` (jamais posé directement en base — c'est la vérification qui avait masqué le bug à l'itération 001 si on l'avait faite). Contrôle positif systématique avant et après, plus un compte admin non suspendu jamais affecté.

| Service | Route testée | Avant suspension | Après suspension | Verdict |
| --- | --- | --- | --- | --- |
| `sujetService` | `GET /sujets/:id` | 200 | **403** | OK |
| `compteRenduService` | `GET /sujets/:id/compte-rendu` | 404 (pas encore généré, mais membership OK) | **403** | OK |
| `problemeService` | `POST /sujets/:id2/problemes` | 201 | **403** | OK |
| `choixService` | `POST /sujets/:id2/choix` | 201 | **403** | OK |
| `pointAccordService` | `GET /sujets/:id/points-accord` | 200 | **403** | OK |
| `projectService` | `GET /projects/:id` | 200 | **403** | OK |
| `realisationService` | `GET /sujets/:id/taches` | 200 | **403** | OK |
| `voteFinalService` | `GET /sujets/:id/vote-final/participation` | 200 | **403** | OK |
| `groupService` | `GET /groups` (champ `status`) | `"ACTIF"` | **`"SUSPENDU"`** | OK |
| Contrôle positif (admin) | `GET /sujets/:id`, `GET /groups` | — | 200 / `"ACTIF"` (jamais affecté) | OK |

Tous les 403/« SUSPENDU » attendus ont été obtenus **du premier coup**, sans aucun échec. C'est l'inverse exact de la reproduction de l'itération 001 (où `sujetService`, `problemeService` et `groupService` échouaient précisément sur ces mêmes routes).

**Corroboration par lecture de code** : `api/src/domain/repositories.ts` déclare désormais `findMembership(userId: string, groupId: string, now: Date): Promise<Membership | null>` — `now` n'est **plus optionnel** (confirmé par lecture directe de la signature, pas seulement par le commentaire du générateur). Un grep exhaustif de tous les appels à `findMembership(` dans `api/src/domain/*.ts` (hors fichiers de test) montre que la totalité des ~65 sites d'appel passe désormais `now` explicitement — aucun appel à 2 arguments trouvé. `npx tsc --noEmit` relancé par moi-même est propre (0 erreur), confirmant que le compilateur agit bien comme filet de sécurité décrit par le générateur. `npx vitest run` relancé par moi-même : **472/472 tests passent**, dont le nouveau `tests/suspensionGuard.systemic.test.ts` (9 tests) qui pose délibérément une vraie `Sanction` plutôt qu'un statut `Membership` brut — exactement la même méthodologie que celle que j'ai répliquée en HTTP réel ci-dessus, avec le même résultat.

**Conclusion sur ce point** : correction confirmée réelle et robuste, pas seulement déclarée. Le compilateur TypeScript comme garde-fou (rendre `now` obligatoire) est une correction structurellement solide — elle empêche la classe entière de régression de réapparaître silencieusement à l'avenir, contrairement à un correctif ad hoc service par service.

## Points techniques vérifiés spécifiquement

- **Pas de `any` ni de cast générique sur les codes d'erreur HTTP** : `grep -rn ": any\b"` et `grep -rn "as 4[0-9][0-9]\b"` sur `api/src/domain` et `api/src/routes` → aucun résultat.
- **Pas de binding radio/checkbox à sens unique** : `grep -rn "checked={"` sur les pages moderation/parametres/sujets → seul résultat pertinent est `bind:checked={aucuneConvientApprobation}` (bidirectionnel, correct) ; la checkbox « Publier anonymement » reste un `<input type="checkbox">` non contrôlé dans un formulaire POST classique.
- **Horloge cohérente** : confirmée par la vérification HTTP ci-dessus (c'était précisément le point qui avait échoué à l'itération 001).
- **Accessibilité du centre de modération** : relecture de `moderation/+page.svelte` — formulaires HTML natifs (`<form method="post">`, `<label for=...>`, `<select>`, `<textarea required>`), navigation par ancres simples (`<nav class="jump-nav">`) plutôt qu'un widget d'onglets ARIA custom (donc nativement navigable au clavier), `role="alert"`/`role="status"` sur les messages de confirmation/erreur/révélation, mentions obligatoire/facultatif explicites sur chaque champ, contenu masqué toujours affiché en texte intégral (`role="alert"` sur `maskedReason`), `aria-pressed` cohérent avec le reste de l'application sur les boutons à état (réactions D'accord/Pas d'accord, vote d'intérêt, avis) — pas de régression, inchangé depuis l'itération 001 où ce point avait déjà été noté comme propre.
- **Migrations Prisma** : la nouvelle migration `20261013081512_slice5_iter2_exclusion_journal_type` (ajout de la valeur d'enum pour le type de journal d'exclusion) a été appliquée sans erreur sur la base de dev utilisée pour tous les tests ci-dessus (confirmé implicitement : toutes les requêtes HTTP de ce rapport, y compris la lecture du journal après tentative de ré-adhésion exclue, ont fonctionné contre cette base).

## Ce qui a changé depuis l'itération 001 (régressions / améliorations)

### Améliorations confirmées
- Le Bug Critique #1 (Suspension quasi inopérante hors module de modération) est **réellement corrigé**, vérifié service par service avec une vraie Sanction, pas seulement par relecture du changelog du générateur.
- Le Bug Majeur #2 (exclusion sans message/journal explicite) est **réellement corrigé**, vérifié en direct avec un nouveau lien d'invitation après l'exclusion.
- Couverture test passée de 463 à 472 (9 nouveaux tests de régression systémique), tous verts.
- Un gap de rigueur méthodologique de l'itération 001 (stabilité du pseudonyme vérifiée sur une seule contribution) a été comblé par ma propre vérification complémentaire cette itération (le code n'a pas changé sur ce point, mais la preuve est maintenant complète).

### Aucune régression détectée
- Les 383 tests des tranches 1-4 + les 80 tests spécifiques à la tranche 5 de l'itération 001 passent toujours, plus les 9 nouveaux. `tsc --noEmit` et `svelte-check` propres.
- Le secret du vote (intérêt, avis, final) n'a pas été affecté par l'ajout de `now` obligatoire — vérifié par la forme de la réponse HTTP (`getParticipation`), pas seulement par absence d'erreur.

## Écarts mineurs restants (non bloquants, déjà documentés honnêtement par le générateur, inchangés depuis l'itération 001)

Ces points n'ont pas régressé et n'étaient déjà pas comptés comme bloquants à l'itération 001 — je les revérifie seulement pour mémoire, sans impact sur le score :
1. Anonymat/signalement pleinement câblés uniquement pour Argument (Question a la Restriction mais pas l'anonymat au niveau du contrat HTTP ; Problème/Choix n'ont ni l'un ni l'autre). Hors du chemin de test explicite de `spec.md`.
2. Pas de route HTTP de promotion au rôle Modérateur/Administrateur — j'ai dû promouvoir directement en base (Prisma) pour pouvoir tester les permissions croisées admin/modérateur/membre, exactement comme le générateur l'avait anticipé dans `generator-state.md`.
3. Pas de lien profond du centre de modération vers le contenu signalé (seulement `contentId`).
4. Notifications textuelles non implémentées (aucun moteur de notification dans tout le projet, cohérent avec les tranches précédentes).

## Résumé court

**Score : 100/100 (seuil 85). Verdict : PASS.**

Les deux bugs de l'itération 001 (Suspension quasi inopérante hors module de modération ; exclusion sans message/journal explicite) sont **tous deux confirmés corrigés**, vérifiés moi-même en conditions réelles contre l'API et la vraie base Postgres de dev, avec le protocole le plus strict possible : une vraie `Sanction(SUSPENSION)` appliquée via l'endpoint réel de modération (jamais un `Membership.status` posé directement en base), testée sur chacun des 8 services cités par la mission (`sujetService`, `compteRenduService`, `problemeService`, `choixService`, `pointAccordService`, `projectService`, `realisationService`, `voteFinalService`) plus `groupService` (`GET /groups`), avec contrôle positif systématique. Le reste du chemin de test (anonymat Mixte, pseudonyme stable y compris sur deux contributions du même auteur, 3 signalements → masquage auto, 4e refusé, révélation d'identité journalisée, Restriction bloquant la contribution mais pas le vote, contestation par un second administrateur) a été rejoué en direct sans aucune régression. Les 472 tests automatisés passent, `tsc --noEmit` et `svelte-check` sont propres.

La limite de cette évaluation reste la même qu'à l'itération 001 : aucun outil de navigateur réel (Playwright/MCP) n'était disponible dans cette session, donc le rendu visuel, les interactions clavier réelles et le comportement responsive n'ont pas été re-testés par un navigateur — seulement par relecture de code (HTML natif, labels, `aria-pressed`, `role="alert"/"status"`), cohérente avec l'évaluation déjà faite à l'itération 001 sur ce point.

Fichiers de référence pour cette évaluation : `C:\Users\johan\Desktop\DEV\Laccord\api\src\domain\repositories.ts` (signature `findMembership` désormais obligatoire sur `now`), `C:\Users\johan\Desktop\DEV\Laccord\api\tests\suspensionGuard.systemic.test.ts`, `C:\Users\johan\Desktop\DEV\Laccord\api\src\domain\groupService.ts` (branche `if (existing.exclu)`), `C:\Users\johan\Desktop\DEV\Laccord\web\src\routes\groupes\[id]\moderation\+page.svelte`.
