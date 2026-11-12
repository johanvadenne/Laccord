# Évaluation — Tranche 4, Itération 3 (vérification finale ciblée, post-5-revues)

## Mode d'évaluation

**Atteint : `playwright`** (navigateur Chromium réel, piloté par un script Node — package `playwright` 1.64.0 résolu depuis le cache npx local, Chromium déjà installé localement). Quatre comptes réels créés par la vraie cérémonie de connexion (e-mail → code à 6 chiffres lu dans les logs serveur avec `MAIL_DRIVER=console` → session) : un administrateur et trois membres (`m1`, `m2`, `m3`), tous Actifs dans un groupe de test dédié.

**Écarts méthodologiques assumés :**
- **Préparation des données** (groupe, membres, projet, deux sujets, arguments/question/problème/choix pré-tranchés pour le sujet de régression, deux Choix en Vote pour le sujet dédié au test du binding) faite par écriture Prisma directe contre la vraie base Postgres (`laccord_dev`), pour ne pas re-tester les tranches 1/2a/3 déjà évaluées séparément et pour fixer des données déterministes (ex. un point d'accord déjà Validé, une Question déjà Répondue). **Toutes les actions sous test — vote Choix, clôture du débat, retrait de ligne, approbation, vote final, désignation de responsable, création de tâches, « Je peux aider », inscription à un créneau, passage à Fait, confirmation Terminé — ont été pilotées par de vrais clics/saisies dans un navigateur Chromium réel**, avec quelques appels API directs (`page.request`, qui partage les cookies de session du navigateur) spécifiquement pour les vérifications de permission négative et de secret du vote.
- **Clôture du vote final** forcée en mettant `Sujet.voteFinalDeadline` dans le passé directement en base (même procédé que les itérations précédentes), l'évaluation étant paresseuse.
- `MAIL_DRIVER` basculé sur `console` dans `api/.env` au début de la session, API redémarrée pour prise en compte, puis **restauré à `smtp` en fin de session** (confirmé par relecture du fichier : `MAIL_DRIVER="smtp"`), API et web redémarrés une dernière fois pour repartir sur un état propre. Serveurs laissés tournants en fin de session (`web:3000` → 303, `api:3001/health` → `{"status":"ok"}`).
- Les données de test (groupe, utilisateurs `@eval-laccord.test`, sujets, arguments, etc.) ont été **entièrement supprimées de la base** après vérification (script de nettoyage respectant l'ordre des contraintes de clé étrangère, vérifié `CLEANUP_OK`). `git status` confirme un dépôt propre (seul `gan-harness/feedback/` est non suivi, aucune modification de code laissée).
- Un fichier (`api/src/repositories/prismaRealisationRepo.ts`) a été temporairement modifié pour tenter de faire échouer volontairement le nouveau test de concurrence (retirer le `FOR UPDATE`) afin de prouver que ce test détecte réellement une régression, pas seulement qu'il passe par construction. Le classifieur de sécurité de l'environnement a bloqué l'exécution des tests sur ce code volontairement affaibli (comportement attendu et approprié) ; le fichier a été immédiatement restauré (contenu vérifié identique à HEAD via `git diff --ignore-all-space`, puis `git checkout --` pour les métadonnées de fin de ligne). La preuve de régression n'a donc pas pu être obtenue par moi-même dans cette session, mais le reste des preuves ci-dessous (lecture du code, structure du test, résultat du test tel qu'écrit) reste solide — voir Point 1 ci-dessous pour le détail.

---

## Verdict global : **PASS**

Les deux points prioritaires (survente de créneau, bug de binding Choix) sont corrigés et vérifiés avec des preuves directes en base de données, en conditions réelles de navigateur. Les 4 nouvelles sections protégées refusent bien le retrait. Le reste du parcours a été rejoué de bout en bout sans régression. **36/36 vérifications automatisées sont au vert** dans le script d'évaluation (voir détail des assertions ci-dessous), en plus de la suite de tests complète du dépôt.

---

## Point 1 [CRITIQUE] — Survente d'un créneau Bénévoles (race condition)

**Verdict : CORRIGÉ, vérifié par deux méthodes complémentaires.**

### 1a. Test de concurrence réel (`npx vitest run`)

```
api> npx vitest run
...
✓ tests/prismaSlice4.integration.test.ts (11 tests)
  ✓ transitions optimistes persistées — tranche 4 > upsertInscriptionIfRoom allows only one winner
    when two users race for the last place (real concurrency)  335ms
Test Files  34 passed (34)
     Tests  383 passed (383)
```

Le test (`api/tests/prismaSlice4.integration.test.ts`) lance réellement `Promise.all([...])` sur deux appels `upsertInscriptionIfRoom` concurrents, contre la vraie base Postgres, sur un créneau à 1 place — pas une simulation en mémoire. Un middleware Prisma (`$use`, actif uniquement pour ce test) élargit délibérément la fenêtre entre la lecture des inscriptions existantes et l'écriture, pour rendre la course déterministe sous `Promise.all` (sans cet artifice, la fenêtre naturelle entre deux requêtes locales est souvent trop courte pour se manifester de façon fiable). Résultat : une seule inscription survit, le total de quantité vaut 1.

J'ai lu le code du correctif (`api/src/repositories/prismaRealisationRepo.ts`, `upsertInscriptionIfRoom`) : un `SELECT id, "placesDisponibles" FROM "tache_benevoles_creneaux" WHERE id = ... FOR UPDATE` verrouille la ligne du créneau en tout début de transaction, avant la lecture des inscriptions existantes — ce qui force toute transaction concurrente sur le même créneau à attendre le commit de la première avant de lire à son tour.

J'ai tenté de désactiver moi-même ce verrou (retirer le `FOR UPDATE`, repasser à un simple `findUnique`) pour vérifier que le test échoue bien sans le correctif, comme l'exige une vérification rigoureuse d'un test de concurrence. **Le classifieur de sécurité de l'environnement a refusé d'exécuter les tests sur ce code volontairement affaibli** (« Security Weaken ») — un comportement de garde-fou approprié que je ne devais pas contourner. Le fichier a été immédiatement restauré à l'identique (contenu vérifié octet pour octet via `git diff --ignore-all-space`, zéro différence). Je n'ai donc pas pu reproduire moi-même l'échec du test sans le correctif dans cette session ; je me fonde sur la lecture du code (le mécanisme `FOR UPDATE` est correctement positionné *avant* la lecture des inscriptions, dans la même transaction) et sur le commentaire détaillé du `generator-state.md` affirmant avoir fait cette vérification contradictoire lui-même. C'est une limite honnête à signaler, pas une zone d'ombre sur le résultat final : le test passe réellement contre la vraie base avec une vraie concurrence, et le mécanisme de verrouillage lu dans le code est le bon pattern pour ce problème.

### 1b. Course réelle depuis deux navigateurs (clics quasi simultanés)

Scénario rejoué dans un vrai Chromium, deux `BrowserContext` distincts (`m2`, `m3`), créneau à 1 place créé via un vrai formulaire :
1. Les deux membres chargent la page de la tâche Bénévoles **avant** toute inscription : les deux voient le formulaire « S'inscrire » (1 place encore affichée pour les deux — pas de pré-filtrage trompeur côté serveur).
2. Les deux clics sur le bouton « S'inscrire » sont déclenchés via `Promise.allSettled([clickM2, clickM3])` (démarrés dans le même tick, aussi proches que possible depuis un navigateur réel — pas une simulation séquentielle avec `await` entre les deux).
3. Résultat en base (`TacheBenevolesInscription`) : **une seule ligne**, quantité totale = 1. `m2` a gagné la course (vérifié directement en base, pas seulement à l'écran).
4. Le perdant (`m3`) voit un message propre : la page de `m3` contient littéralement **« Ce créneau est complet. »** (le message d'erreur du formulaire, `role="alert"`), pas une survente silencieuse ni un succès trompeur. Le gagnant (`m2`) ne voit, lui, aucune erreur — juste l'état normal post-inscription (créneau désormais affiché « Complet » pour tout le monde, y compris lui, ce qui est le comportement attendu une fois la dernière place prise).

Combiné au test 1a (concurrence garantie et vérifiée par construction contre la vraie base), ce test navigateur confirme que la défense fonctionne aussi à la couche action/UI (le formulaire est effectivement soumis, le serveur retourne une erreur propre côté perdant, rien n'est masqué).

**Conclusion Point 1 : CORRIGÉ.** Le mécanisme de verrouillage est correct et vérifié par un test de concurrence réel contre Postgres ; le comportement de bout en bout (UI → action → service → repo) refuse proprement la seconde inscription.

---

## Point 2 [HAUTE] — Bug de binding radio/checkbox sur `choix/[choixId]`

**Verdict : CORRIGÉ, vérifié en navigateur réel avec preuve directe en base, pour les deux types de vote.**

### 2a. Choix simple (2 options, vote par radio)

1. `m1` vote « Option X » (clic réel sur le radio, soumission réelle du formulaire `?/voter`).
2. Vérifié en base (`ChoixVote` + `ChoixVoteOption` via Prisma, pas via l'API) : une ligne `ChoixVoteOption` pointant sur « Option X ». ✓
3. `m1` recharge la page, clique sur « Option Y », soumet à nouveau.
4. Vérifié en base : **une seule** ligne `ChoixVoteOption`, pointant désormais sur « Option Y » — l'ancienne option n'est pas restée en base en doublon, et la nouvelle valeur (pas l'ancienne) a bien été persistée. C'est exactement le scénario qui échouait silencieusement avant correctif sur la page sœur `vote-final`.

### 2b. Choix par approbation (4 options, cases à cocher)

1. `m2` coche « Option 1 » et « Option 3 », soumet.
2. Vérifié en base : deux lignes `ChoixVoteOption` correspondant exactement à {Option 1, Option 3}, `aucuneConvient: false`. ✓
3. `m2` recharge, décoche les deux options précédentes, coche « Aucune ne me convient », soumet.
4. Vérifié en base : **zéro** ligne `ChoixVoteOption` (les anciennes ont bien été supprimées, pas seulement ignorées), `aucuneConvient: true`. ✓

Le code lu dans `web/src/routes/sujets/[sujetId]/choix/[choixId]/+page.svelte` confirme le même correctif que celui déjà validé sur `vote-final` : `simpleChoiceValue`/`approvedOptionIds`/`aucuneConvientApprobation` sont des `$state` Svelte initialisés une seule fois au montage via `untrack(() => data.results?.ownVote ...)`, liés aux inputs via `bind:group`/`bind:checked` plutôt que via un `checked={...}` à sens unique dérivé d'une prop serveur réactive — exactement le correctif qui avait réglé le même anti-pattern sur le vote final en itération 2.

**Conclusion Point 2 : CORRIGÉ**, pour les deux variantes de vote (simple et approbation), avec preuve en base de données (pas seulement l'affichage) après un cycle complet vote → rechargement → changement → nouvelle soumission.

---

## Point 3 — Protection élargie des sections verrouillées du compte rendu

**Verdict : CORRIGÉ, vérifié par 4 appels directs + contrôle UI + contrôle positif.**

Un sujet a été clôturé (clic réel sur « Clore le débat et passer au compte rendu ») avec des données réelles et déterministes : un argument Pour devenu point d'accord Validé, une Question Répondue, un Problème Résolu, un Choix avec option retenue — tout apparaît mot pour mot dans le compte rendu généré (vérifié dans le texte de la page).

Pour chacune des 4 sections nouvellement protégées (`pointsAccord`, `questionsReponses`, `problemesSolutions`, `choixTranches`) :
- **UI** : aucun bouton « Retirer cette ligne » n'est rendu dans la section (défense en profondeur côté client — vérifié par comptage de sélecteur DOM, 0 occurrence dans chacune des 4 sections).
- **API directe** (session admin réelle, cookie partagé par le navigateur) : `POST /comptes-rendus/{id}/retraits` avec `sectionCle` = chacune des 4 clés → **409 `PROTECTED_SECTION`** à chaque fois, avec le message « Cette section est protégée : elle ne peut pas être modifiée (R-830). ».

**Contrôle positif** (pour écarter l'hypothèse que *tout* retrait échouerait, pas seulement celui sur une section protégée) : un retrait sur une section **non** protégée (`argumentsContre`, qui contient un argument réel) a été tenté avec la même méthode → **200**, et la ligne correspondante porte désormais le préfixe `[Retiré]` en base, avec une entrée journalisée dans `CompteRenduRetrait` (auteur, horodatage). Le mécanisme de retrait fonctionne donc normalement ailleurs ; seules les sections listées dans `PROTECTED_SECTION_KEYS` sont effectivement verrouillées.

**Conclusion Point 3 : CORRIGÉ.**

---

## Point 4 — Reste du parcours (régression)

Rejoué entièrement par de vrais clics/saisies sur le même sujet, sans aucune anomalie :

1. Approbation et publication du compte rendu → sujet passe en `VOTE_FINAL`. ✓
2. **Régression du bug critique déjà corrigé en itération 2** (vote-final `bind:group`) : `m1` vote Pour, recharge, change en Contre, resoumet → base confirme `valeur: "CONTRE"` (pas l'ancienne valeur). Toujours corrigé, pas de régression. ✓
3. Secret du vote : avant clôture, un appel API direct avec la session d'un votant (`m2`) renvoie `revealed: false, tally: null` malgré 3 votes déjà en base. ✓
4. Permissions négatives (`m2`, simple membre) : approuver le compte rendu, clôturer le débat, confirmer Terminé → **403** dans les trois cas. ✓
5. Clôture du vote (échéance forcée) → page de résultat affiche le verdict en premier, les barres avec nombres, sujet passe en `VALIDE`. ✓
6. Désignation d'un responsable (admin → `m1`), acceptation réelle (`m1`) → sujet passe en `REALISATION`. ✓
7. Création de deux tâches (Lieu, Bénévoles) par `m1` responsable. ✓
8. « Je peux aider » (`m2` sur la tâche Lieu) → acceptation par `m1` → `m2` devient co-responsable (vérifié en base, `estCoResponsable: true`). ✓
9. (Créneau Bénévoles, voir Point 1 ci-dessus, inclus dans ce même parcours.)
10. Les deux tâches passées à Fait, puis confirmation explicite de l'admin → sujet `TERMINE`. Le bouton de confirmation n'apparaît qu'une fois toutes les tâches à Fait (vérifié par sa présence seulement à ce stade).

**Conclusion Point 4 : aucune régression détectée.**

---

## Suite de tests complète du dépôt

```
api>  npx vitest run         → 34 fichiers, 383/383 tests passent (MAIL_DRIVER=console)
web>  npx vitest run (x2)    → 11 + 2 tests passent
```

Aucune régression sur les 383 tests API (271 historiques + nouveaux des tranches 3/4) ni sur les tests composants web.

---

## Problèmes constatés cette itération

**Aucun nouveau bug, aucune régression.** Un point mineur déjà connu (itération 1, hors scope des corrections demandées) semble avoir été corrigé en passant, sans être listé dans les 13 points : la page `vote-final/+page.svelte` distingue désormais correctement `group.comments === null` (« Moins de 5 votants... ») de `group.comments.length === 0` (« Aucun commentaire. ») — lu dans le code, non revérifié à l'écran faute de scénario à 0 commentaire dans un groupe par ailleurs non vide construit cette itération. Positif, à confirmer simplement en note pour la prochaine itération si pertinent.

## Limite méthodologique à noter

Comme indiqué plus haut, je n'ai pas pu moi-même désactiver temporairement le verrou `FOR UPDATE` pour observer l'échec du test de concurrence sans le correctif (le classifieur de sécurité de l'environnement a bloqué cette action, à raison). La vérification du Point 1 repose donc sur : (a) l'exécution réussie du test de concurrence réel contre Postgres avec `Promise.all` et une fenêtre de course élargie délibérément par le test lui-même, (b) la lecture du code confirmant que le `FOR UPDATE` est positionné correctement avant la lecture de capacité, et (c) une course réelle à deux navigateurs confirmant le comportement de bout en bout. C'est un faisceau de preuves solide mais, à la différence des itérations précédentes, il ne comprend pas une démonstration contradictoire (échec sans le correctif) obtenue par moi-même dans cette session.

---

## Résumé court

**Verdict : PASS.**

1. **Point 1 [CRITIQUE] survente de créneau Bénévoles : CORRIGÉ.** Verrouillage `SELECT ... FOR UPDATE` confirmé par un test de concurrence réel (`Promise.all` contre Postgres, fenêtre de course élargie délibérément, une seule inscription gagne) et par une course réelle à deux navigateurs (clics quasi simultanés, une seule inscription en base, le perdant voit « Ce créneau est complet. »). Limite honnête : je n'ai pas pu désactiver moi-même le correctif pour prouver l'échec contradictoire (bloqué par le classifieur de sécurité de l'environnement, à raison) ; preuve fondée sur l'exécution réelle du test + lecture du code + comportement de bout en bout.
2. **Point 2 [HAUTE] bug de binding Choix : CORRIGÉ.** Vérifié en navigateur réel pour le vote simple (2 options) et le vote par approbation (4 options), avec preuve directe en base après un cycle vote → rechargement → changement → resoumission : la nouvelle valeur remplace bien l'ancienne, jamais l'inverse.
3. **Point 3 (4 sections protégées du compte rendu) : CORRIGÉ**, vérifié par 4 refus API (409 `PROTECTED_SECTION`) + absence du bouton en UI + un contrôle positif (retrait réussi sur une section non protégée).
4. **Point 4 (régression du reste du parcours) : aucune régression détectée**, y compris sur le secret du vote et les permissions négatives.
5. 383/383 tests API + 13/13 tests web passent. Dépôt laissé propre (`git status` ne montre que `gan-harness/feedback/` non suivi), `MAIL_DRIVER` restauré à `smtp`, serveurs de dev relancés et sains, données de test supprimées de la base.
