# GAN Harness Build Report — Slice 3 (Problème, Choix à faire, Points d'accord)

**Brief :** Problème à résoudre (solutions, soutien, améliorations, clôture par seuil), Choix à faire (2-4 options, avantages/inconvénients, vote simple/par approbation), Points d'accord (détection automatique sur les Arguments existants, validation manuelle).

**Résultat :** PASS
**Itérations du cycle GAN :** 1 (PASS dès le premier passage, 99/100) + 1 passe de correction consolidée post-revues + 1 vérification finale de non-régression (98.5/100).

## Score par itération

| Itération | Objet | Score | Verdict |
| --- | --- | --- | --- |
| 1 | Scaffold initial + parcours complet | 99 / 100 | PASS dès la première itération — les deux régressions les plus redoutées (balance à 0 élément, garde de permission manquante) n'ont pas été reproduites |
| 2 (post-revues) | Correction de 9 constats issus de 5 revues indépendantes | 98.5 / 100 | PASS confirmé, avec démonstration avant/après du correctif le plus critique |

## Revues effectuées avant clôture (Gate 2)

5 revues indépendantes : `code-reviewer`, `security-reviewer`, `typescript-reviewer`, `database-reviewer`, `a11y-architect`. 9 constats retenus :

1. **[HAUTE, intégrité] Camp Pour/Contre manipulable** — le camp d'une réaction se recalculait sur l'avis courant du membre plutôt que sur son avis au moment de la réaction ; un membre pouvait faire basculer rétroactivement ses anciennes réactions et faire valider **définitivement** un point d'accord sans consensus réel. Trouvé indépendamment par code-reviewer et security-reviewer (avec scénario d'exploitation concret). Corrigé en figeant le camp à la création de la réaction (nouveau champ `ArgumentReaction.camp`).
2. Incohérence d'horloge dans `pointAccordService.buildAllViews` — exacte classe de bug déjà corrigée en tranche 2a, réapparue ici.
3. Paramètre `now` mort dans `problemeService`.
4. N+1 séquentiel dans `pointAccordService.buildAllViews` (exécuté à chaque affichage de page).
5. Liens "Voir la contribution concernée" ambigus hors contexte, jusqu'à 3 occurrences identiques.
6. Lien vers les améliorations d'une solution non navigable (texte statique).
7. Colonnes Avantages/Inconvénients en texte simple au lieu de titres hiérarchisés.
8. Limite de taille manquante sur `optionIds` du vote.
9. Type `BalanceSide` dupliqué, devenu redondant.

## Ce qui a bien fonctionné dès le premier passage (leçons des tranches précédentes appliquées proactivement)

- Clé étrangère sur `Solution.parentSolutionId` déclarée dès la première migration (pas de correctif après coup, contrairement à `Argument.linkedFromArgumentId` en tranche 2a).
- Garde "membre Actif" appliquée dès le départ sur toutes les actions auteur-only (`startVote`, `addOption`).
- Logique de balance symétrique extraite en fonction générique réutilisable (`domain/balance.ts`), partagée entre Argument et Choix à faire sans réintroduire le bug "camp vide" corrigé deux fois en tranche 2a.
- Pas de cast générique `as <code>` sur les nouvelles routes.
- Accessibilité (clôture par liste de choix plutôt que champ UUID, `aria-pressed`, `fieldset`/`legend`) appliquée dès le départ.

## Commits (18, sur `master`, après `473cac6`)

Voir `git log --oneline 473cac6..HEAD`. Points notables : `51994af`→`429935c` (scaffold initial), `052d8c6` (correctif critique du camp Pour/Contre + horloge + N+1), `d52ff63`/`757122e`/`db5f12e` (corrections d'accessibilité).

## Backlog différé (non bloquant)

- Code HTTP 403 au lieu de 400 pour un rejet `INVALID_INPUT` sur le vote d'un Choix à faire (préexistant, pas introduit par cette tranche).
- Dette de clés étrangères manquantes sur les colonnes `*UserId` (a quasiment doublé depuis la tranche 2a — chantier dédié à programmer).
- N+1 mineurs sur le comptage de soutiens de solutions (`problemeRepo.countSupportBySolution`).

## Hors périmètre (voir gan-harness/spec.md)

Mécanismes de convergence avancés (familles de solutions, détection de doublons, transfert de soutien), transformation Problème↔Choix à faire (manuelle ou automatique), validation automatique des points d'accord à la clôture du débat (la clôture elle-même n'existe pas encore), réouverture, pièces jointes, anonymat, SSE.

## Comment tester localement

Identique aux tranches précédentes : `npm run dev` dans `api/` et `web/`. 271 tests automatisés (`npx vitest run` dans `api/`).
