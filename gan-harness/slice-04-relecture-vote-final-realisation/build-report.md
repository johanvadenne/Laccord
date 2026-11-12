# GAN Harness Build Report — Slice 4 (Relecture, Compte rendu, Vote final, Réalisation)

**Brief :** Clôture du débat → compte rendu généré, relu, approuvé → vote final secret (quorum, majorité, égalité → prolongation) → résultat → désignation de responsable → tâches typées (Simple, Lieu, Bénévoles) avec "Je peux aider" → sujet Terminé.

**Résultat :** PASS. **Cette tranche complète tout le cycle de vie du sujet** (tranches 1, 2a, 3, 4) — la barre "MVP testable avec un vrai village" posée dans la fiche projet initiale est atteinte.

**Itérations du cycle GAN :** 1 (PASS fonctionnel à 95/100, FAIL car 1 bug critique) + 1 correction ciblée (97.5/100, PASS) + 1 passe de correction consolidée post-revues (13 points) + 1 vérification finale (PASS).

## Score par itération

| Itération | Objet | Score | Verdict |
| --- | --- | --- | --- |
| 1 | Scaffold initial + parcours complet | 95 / 100 | FAIL — vote final modifiable silencieusement ignoré (binding radio à sens unique) |
| 2 | Correction du bug critique + d'un défaut de compte rendu trompeur | 97.5 / 100 | PASS |
| 3 (post-revues) | Correction de 13 constats issus de 5 revues indépendantes | PASS | Confirmé en navigateur réel, y compris une tentative de contre-preuve bloquée par le classificateur de sécurité (comportement attendu) |

## Bug critique trouvé et corrigé pendant le cycle GAN (avant les revues)

**Vote final modifiable silencieusement ignoré** : les radios du formulaire de vote utilisaient `checked={...}` (binding Svelte à sens unique) au lieu de `bind:group` — un changement de vote pouvait être soumis avec le commentaire mis à jour mais l'ancienne valeur Pour/Contre/Abstention conservée, sans aucune erreur visible. Corrigé, et la revue a trouvé **la même classe de bug dans une page d'une tranche antérieure jamais touchée** (`choix/[choixId]`, vote d'un Choix à faire) — confirmé indépendamment par 3 revues, corrigé par la même méthode.

## Revues effectuées avant clôture (Gate 2) — 13 constats

1. **[CRITIQUE, prouvé empiriquement]** Survente d'un créneau Bénévoles — race condition reproduite de façon déterministe par la revue base de données (deux sessions Postgres contrôlées). Corrigée via `SELECT ... FOR UPDATE`.
2. **[HAUTE, confirmée 3×]** Bug de binding radio sur `choix/[choixId]` (voir ci-dessus).
3. **[HAUTE]** `as never` dans le nouveau test de composant, contournant toute vérification de type.
4. **[MOYENNE-HAUTE, intégrité]** Protection "faits verrouillés" (R-92) du compte rendu incomplète — 4 sections sur 8 seulement protégées contre un retrait par l'administrateur (points d'accord validés, réponses/solutions/choix retenus).
5. **[MOYENNE]** Écriture non transactionnelle du résultat de vote dans le compte rendu (risque de "lost update").
6-13. Mineures : constante de quorum dupliquée, accessibilité (`aria-expanded`, libellés de bouton ambigus, type de tâche en enum brut, titre d'onglet générique, icônes 👍/👎 manquantes).

## Backlog différé (non bloquant)

- Dette de clés étrangères manquantes sur les colonnes `*UserId` — a encore crû de 14 colonnes (~39 au total désormais). Chantier dédié à programmer sérieusement.
- Contraintes `CHECK` manquantes en base pour `placesDisponibles`/`quantite` (défense en profondeur, validation applicative déjà présente).
- Duplication des helpers `statusForError`/`to403or404*` entre 3 fichiers de routes.

## Commits (17, sur `master`, après `b4dfd1b`)

Voir `git log --oneline b4dfd1b..HEAD`. Points notables : `ccc95ec`→`11542cc` (scaffold initial), `35df8db`/`8f60b3f` (corrections cycle GAN), `dfd0825` (race condition critique), `0603e59` (bug choix), `88f42ae` (protection R-92).

## Hors périmètre (voir gan-harness/spec.md)

Compte rendu de projet, export PDF/lien public, réunions physiques, reformulation phrase par phrase, niveaux de lecture à 3 niveaux, tâches typées Devis/Communication/Date/Matériel/Document, liste d'attente Bénévoles, vote pour choisir entre plusieurs lieux proposés, nouvelles avec photos.

## Comment tester localement

Identique aux tranches précédentes : `npm run dev` dans `api/` et `web/`. 383 tests API + 13 tests web.
