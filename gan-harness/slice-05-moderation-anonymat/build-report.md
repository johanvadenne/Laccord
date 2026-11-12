# GAN Harness Build Report — Slice 5 (Modération et anonymat)

**Brief :** Mode d'anonymat (groupe/sujet/contribution, pseudonyme stable), signalement et masquage automatique, modération graduée à 4 niveaux (Avertissement, Restriction, Suspension, Exclusion), contestation, journal. Résolution assumée de la question ouverte Q-01 (révélation d'identité réservée aux admins, via signalement, journalisée).

**Résultat :** PASS. **Itérations du cycle GAN :** 1 (FAIL, 84/100, bug critique de suspension) + 1 correction systémique (PASS, 100/100) + 1 passe de correction consolidée post-revues (11 points) + 1 vérification finale (PASS, 100/100).

## Bug critique trouvé et corrigé pendant le cycle GAN (avant les revues)

**La Suspension ne bloquait presque rien** : le paramètre `now` de `findMembership` (point central de vérification d'appartenance active) était optionnel, et seuls 8 des ~48 appels dans le code le passaient réellement. Un membre suspendu pouvait continuer à tout faire dans ~9 services sur 12. Corrigé en rendant `now: Date` obligatoire partout, forçant le compilateur à signaler chaque site manquant — méthode qui a elle-même révélé une fissure (voir revues ci-dessous).

## Revues effectuées avant clôture (Gate 2) — 11 constats, dont 1 critique

1. **[CRITIQUE]** Migration non rejouable depuis une base vierge — ordre d'horodatage inversé entre les deux migrations de la tranche, jamais détecté car la base de dev n'avait été migrée qu'incrémentalement. Corrigée, vérifiée par un vrai rejeu sur base neuve.
2. **[HAUTE]** Sanction Restriction appliquée sur 4 actions seulement sur ~11 (réactions, réponses, soutiens, et tout Problème/Choix non couverts) — généralisée via un point central `isRestrictedOnSujet`, et la vérification en conditions réelles a révélé un bug supplémentaire (2 routes ne mappaient pas l'erreur vers 403).
3. **[HAUTE, confirmée 2×]** Le filet "now obligatoire" avait déjà une fissure dans la tranche même qui l'introduisait (double de test encore optionnel, fallback silencieux, tests non type-checkés). Corrigée ; le branchement du typecheck des tests a révélé 112 erreurs sur 14 fichiers, dont 7 préexistants aux tranches 1-4.
4. **[MOYENNE]** Signalement orphelin si l'argument signalé est retiré avant traitement — bloqué à la source (409).
5-9. Accessibilité : boutons non distinguables hors contexte, erreurs sans contexte sur la page sujet, `role="alert"` mal utilisé, étiquette masquée, ancres sans déplacement de focus.
10-11. Mineurs : commentaire obsolète, JSON brut dans le journal.

## Portée volontairement réduite (documentée, pas un oubli)

Anonymat et signalement pleinement câblés pour Argument, partiellement pour Question (Restriction oui, anonymat/signalement non), pas du tout pour Problème/Choix (champs en base, pas de routes/UI). Validé comme acceptable par l'évaluateur (la grille et le chemin de test n'exigent pas cette couverture).

## Commits (16, sur `master`, après `310f2e0`)

Voir `git log --oneline 310f2e0..HEAD`.

## Backlog différé (non bloquant)

- Dette de clés étrangères `*UserId` (a crû de 12, ~51 au total désormais) — chantier dédié à programmer sérieusement, signalé 3 tranches de suite.
- Index redondant sur `Signalement`, FK manquante `Sanction`→`Membership`.
- Aucun hook pre-commit/CI n'invoque encore le nouveau script `typecheck` — à automatiser.

## Hors périmètre (voir gan-harness/spec.md)

Escalade à la plateforme, page complète des paramètres du groupe (seules Confidentialité/Modération construites), questions d'entrée/sous-groupes à l'adhésion, restriction à l'échelle d'un projet entier, réouverture, pièces jointes, SSE.

## Comment tester localement

`npm run dev` dans `api/` et `web/`. 489 tests API + 13 tests web. Nouveaux scripts `npm run typecheck`/`typecheck:tests` à exécuter avant tout commit.
