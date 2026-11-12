# Évaluation — Tranche 4, Itération 1

## Mode d'évaluation

**Atteint : `playwright`** (navigateur Chromium réel, piloté par script Node — `npx playwright` CLI/`playwright` package résolus depuis le cache npx local, browsers Chromium déjà installés localement). Deux `BrowserContext` distincts (administrateur / membre), plus un troisième acteur ("helper", un membre actif supplémentaire créé pour pouvoir tester "Je peux aider" sans que le bouton soit masqué par `canManage`).

**Écarts méthodologiques assumés, à connaître avant de lire les résultats :**
- **Connexion** : la cérémonie de connexion réelle (e-mail → code lu dans les logs `MAIL_DRIVER=console` → session) a été vérifiée une fois de bout en bout avec une adresse neuve (voir capture logique dans les résultats). Pour les comptes admin/membre/helper utilisés dans le reste du parcours, la session a ensuite été **injectée directement** dans le `BrowserContext` via le cookie `laccord_session` déjà obtenu par un appel API (même cookie, même mécanisme de signature que celui posé par une connexion UI réelle — confirmé en lisant `web/src/lib/server/apiClient.ts` : le cookie est relayé tel quel entre API et web). Ceci a été fait pour éviter de heurter la limite de 5 e-mails/heure par adresse pendant les multiples itérations de débogage du script de test, **pas** pour contourner un test de permission : tous les boutons cliqués et tous les appels API directs ensuite passent par le même contrôle serveur qu'une session obtenue via l'UI.
- **Préparation du sujet en Débat** (arguments, question, problème, choix) a été faite par appels API directs authentifiés (mêmes comptes), pour ne pas re-tester les tranches 1/2a/3 déjà évaluées séparément. **Tout le reste — le cœur de cette évaluation (clôture du débat, compte rendu, vote final, réalisation) — a été piloté par clics/saisies réels dans le navigateur**, avec quelques vérifications ciblées par appel API direct (`context.request`, qui partage les cookies du navigateur) spécifiquement pour les tests de permission négative demandés par la consigne ("même par appel API direct avec la session d'un votant").
- `MAIL_DRIVER` basculé sur `console` dans `api/.env` au début de la session, **restauré à `smtp` en fin de session** (confirmé par `grep MAIL_DRIVER api/.env` → `"smtp"`). L'API a été redémarrée après chaque changement pour que la variable soit effectivement prise en compte (elle est lue une fois au démarrage, pas à chaque requête).
- Les serveurs de dev ont été redémarrés (nouvelle migration détectée, `prisma migrate deploy` confirmé "No pending migrations to apply" avant redémarrage) et sont laissés tournant en fin de session : API `:3001`, web `:3000`.

---

## Scores

| Critère | Score | Poids | Pondéré |
| --- | --- | --- | --- |
| 1. Parcours fonctionnel de bout en bout | 32/35 | — | 32 |
| 2. Règles et cas limites | 24/25 | — | 24 |
| 3. Intégrité des données | 14.5/15 | — | 14.5 |
| 4. Qualité technique | 10/10 | — | 10 |
| 5. Accessibilité | 14.5/15 | — | 14.5 |
| **TOTAL** | | | **95/100** |

## Verdict : **FAIL** (malgré le score numérique ≥ 85)

Le score brut (95/100) dépasserait le seuil de 85, mais la grille est explicite : **passage = score ≥ 85 ET aucune case non cochée dans les sections 1 et 2**. J'ai trouvé un bug reproductible et silencieux dans la case 1.5 de la section 1 ("Vote Pour/Contre/Abstention avec commentaire... vote modifiable") — voir Bug Critique #1 ci-dessous. Cette case reste **non cochée**. Je recommande de ne pas lire le 95/100 comme "quasiment prêt à livrer" : le bug touche directement l'intégrité d'un vote, qui est la fonctionnalité la plus sensible de toute l'application (secret + confiance).

### Grille détaillée (cases cochées/non cochées)

#### 1. Parcours fonctionnel de bout en bout (35 pts)

- [x] (4→3.5) Clôture du débat par l'admin → compte rendu généré avec les sections reflétant les données réelles, sujet → Relecture — **vérifié en UI** : tous les textes réels (arguments, réponse à la question, solution retenue, option de choix retenue) apparaissent mot pour mot dans `/sujets/{id}/compte-rendu`. Demi-point retiré pour le problème de section "Points de désaccord" décrit en Bug Majeur #1 (les données sont bien "réelles" mais la section les classe de façon trompeuse).
- [x] (3) Signalement d'un membre sur une section + réponse de l'administrateur (corrigé/non corrigé) — vérifié en UI dans les deux sens (membre signale, admin répond "Corrigé", le texte de la réponse et le badge apparaissent).
- [x] (3) Ajout d'une note signée, retrait d'une ligne non protégée, refus d'agir sur une section protégée — vérifié : note "Introduction" signée visible, retrait d'une ligne avec mention `[Retiré]`, **l'UI ne propose même pas le bouton de retrait sur les sections protégées** (bon réflexe défensif), et en forçant l'appel API directement sur la section protégée `pointsDesaccord` → 409 (refusé).
- [x] (4) Approbation et publication → sujet → Vote final, uniquement depuis la version approuvée — vérifié : après "Approuver et publier", statut du compte rendu passe à "Approuvé et publié", sujet passe à "Vote final". Le chemin négatif (tenter d'ouvrir le vote final depuis une version non approuvée) n'a pas été testé en direct — la machine à états ne propose structurellement aucune route pour cela (vérifié par lecture du code, pas par un appel direct qui aurait échoué).
- [ ] (4→2) Vote Pour/Contre/Abstention avec commentaire, résultats cachés pendant le vote, vote modifiable — **BUG CRITIQUE reproductible, voir détail plus bas.** Le secret du vote et la soumission d'un premier vote fonctionnent parfaitement. Mais **modifier** un vote déjà soumis peut échouer silencieusement : le commentaire se met à jour, la réponse (Pour/Contre/Abstention) reste celle d'avant, le serveur renvoie 200, aucune erreur n'est affichée à l'utilisateur.
- [x] (4) Clôture du vote → résultat affiché (verdict, barres avec nombres, quorum, validité) — vérifié, excellent : verdict annoncé en premier, barres avec nombre ET pourcentage pour les 3 réponses, texte de quorum, repère de majorité en texte.
- [x] (3) Évolution des avis affichée si ≥5 personnes qualifiées, masquée sinon — seul le cas "masqué" a été testé en direct (exactement ce que demandait la consigne de test avec seulement 2-3 comptes) : message "Pas assez de personnes... (minimum 5)" affiché correctement. Le cas "≥5, affiché" n'est couvert que par les tests unitaires du générateur (non re-testés en navigateur).
- [x] (4) Désignation d'un responsable, acceptation requise — vérifié en UI (désignation par l'admin, acceptation par le membre, transition du sujet vers "Réalisation").
- [x] (3) Création de tâche Lieu et Bénévoles, "Je peux aider" → acceptation → co-responsable — vérifié intégralement en UI, avec capture d'écran confirmant "Helper Eval S4 (co-responsable)" dans la liste des responsables de la tâche après acceptation.
- [x] (3) Sujet → Terminé uniquement quand toutes les tâches sont Fait ET confirmation explicite de l'admin — vérifié : le bouton de confirmation est absent de l'UI tant qu'une tâche n'est pas Fait ; une fois toutes Fait, le sujet reste en "Réalisation" (pas de clôture automatique) jusqu'au clic explicite sur "Confirmer que ce sujet est Terminé".

**Sous-total section 1 : 32/35, une case non cochée.**

#### 2. Règles et cas limites (25 pts)

- [x] (5) Quorum (20 %, abstentions comprises) et majorité simple des exprimés calculés correctement — vérifié précisément par appel API direct (ex. `participationRatio: 0.667`, `quorumRatio: 0.2`, `verdict: "VALIDE"`, `motif: "MAJORITE_POUR"` pour 2 Pour / 0 Contre / 3 membres actifs).
- [x] (4) Égalité exacte → une seule prolongation de 3 jours, puis Refusé si toujours égalité — **les deux branches ont été observées en conditions réelles** : 1 Pour / 1 Contre avec quorum atteint → `prolonge: true`, `voteFinalProlongeAt` posé, `voteFinalDeadline` repoussée de +3 jours, sujet reste en `VOTE_FINAL` (pas de clôture prématurée) ; et, lors d'une itération de débogage où le vote est resté égal après la prolongation (à cause du bug décrit plus bas, qui a eu le mérite d'exercer ce chemin), le service a bien renvoyé `verdict: "REFUSE_AU_VOTE"`, `motif: "EGALITE_PERSISTANTE"`, libellé "Sans conclusion".
- [x] (4) Secret du vote : aucune statistique < 5 personnes, pas de détail avant clôture même par appel API direct — vérifié avec la session du membre lui-même (`GET /sujets/{id}/vote-final/results` → `revealed: false, tally: null, verdict: null` alors que 2 votes existaient déjà en base).
- [x] (4→3.5) Commentaires de vote anonymes, ordre non chronologique, masquage direct par l'admin avec motif — masquage vérifié (admin → 200, membre → 403 sur la même route). L'ordre "non chronologique" (tri par hash stable) n'a pas pu être observé visuellement avec seulement 2 commentaires par camp (le seuil de 5 masque l'affichage individuel), donc vérifié par lecture de code (`sortByStableHash`) plutôt qu'à l'écran.
- [x] (4) Créneau Bénévoles complet refuse une inscription supplémentaire ("Complet") — vérifié en UI (le formulaire d'inscription disparaît même pour l'admin une fois le créneau complet) **et** par appel API direct forçant une seconde inscription → 409 `COMPLET`.
- [x] (4→3.5) Garde "membre Actif" appliquée dès le départ sur toutes les actions responsable-only — vérifié explicitement pour deux des trois actions citées : un responsable désigné passé `SUSPENDU` en base ne peut plus **accepter sa désignation** (403) ; un responsable passé `SUSPENDU` ne peut plus **changer le statut d'une tâche** (403). La troisième ("accepter une aide" avec un responsable suspendu) n'a pas été testée en direct faute de temps — seulement avec un responsable actif, où ça fonctionne.

**Sous-total section 2 : 24/25, toutes les cases cochées.**

> Note sur le critère d'arrêt : la section 2 est intégralement cochée, mais la section 1 a une case non cochée (vote modifiable) → **FAIL** confirmé par la grille elle-même.

#### 3. Intégrité des données (15 pts)

- [x] (5) Contraintes d'unicité en base — vérifiées dans `schema.prisma` : `VoteFinal @@unique([sujetId, userId])`, `Responsable @@unique([sujetId, userId])`, `TacheResponsable @@unique([tacheId, userId])`, `TacheAide @@unique([tacheId, userId])`, `TacheBenevolesInscription @@unique([creneauId, userId])`.
- [x] (5→4.5) Transitions d'état protégées contre une double-exécution concurrente — le pattern `updateXStatusIfCurrent`/`updateTacheStatutIfCurrent`/`upsertInscriptionIfRoom` est appliqué systématiquement (vérifié par lecture des quatre services). Pas de test de charge concurrente réel exécuté par moi (demi-point retenu), mais `prismaSlice4.integration.test.ts` (10 tests, vus passer) couvre ce point contre une vraie base.
- [x] (5) Migrations Prisma cohérentes et rejouables depuis une base vierge — **vérifié en live** : création d'une base Postgres neuve (`laccord_eval_fresh`), `prisma migrate deploy` → les 7 migrations s'appliquent sans erreur, base supprimée ensuite.

**Sous-total section 3 : 14.5/15.**

#### 4. Qualité technique (10 pts)

- [x] (4) Horloge injectée de façon cohérente — aucun `new Date()` en dur trouvé dans `compteRenduService.ts`, `voteFinalService.ts`, `realisationService.ts` ni les trois fichiers `*Lifecycle.ts` de la tranche (`grep` vérifié).
- [x] (3) Aucune régression sur les tests existants — **374/374 tests passent** (`npm test` dans `api/`, exécuté en direct), soit 271 préexistants + 103 nouveaux comme annoncé.
- [x] (3) Pas de `any`, codes d'erreur HTTP typés — `grep ": any\b|as any\b"` sur `api/src` → aucune occurrence. Le pattern `statusForError` + fonctions de narrowing (`to403or404or409`, etc.) est repris à l'identique du reste du code base pour les trois nouveaux domaines.

**Sous-total section 4 : 10/10.**

#### 5. Accessibilité (15 pts)

- [x] (4) Résultats du vote final : barres accompagnées de texte, jamais la couleur seule, verdict annoncé en premier — vérifié visuellement (capture d'écran) : `<h2>Résultat : Validé</h2>` apparaît avant toute barre, chaque barre a son libellé texte "Pour — 2 personnes (100%)" en plus de la couleur.
- [x] (4) Compte rendu structuré par titres hiérarchisés, mentions "Retiré"/"Verrouillé" lues comme texte — vérifié : `<h2>` par section, badge "Verrouillé" est du texte (pas une icône/couleur seule), ligne retirée préfixée `[Retiré]` en texte.
- [x] (4) Formulaires avec étiquettes visibles, champs obligatoires signalés — vérifié sur signalement, note, création de tâche, proposition de lieu, création de créneau, inscription : labels visibles + mention "(obligatoire)"/"(facultatif)" systématique.
- [x] (3→2.5) Navigation clavier complète sur les nouvelles pages — vérifiée par `Tab` successifs sur la page de détail d'une tâche de réalisation : ordre logique (lien retour → boutons de statut → zone de texte → bouton publier), focus visible (`outline` appliqué). Pas re-testée systématiquement sur la page compte-rendu ni la page réalisation principale (liste de tâches/responsables) faute de temps ; demi-point retenu pour cette couverture partielle plutôt que pour un problème constaté.

**Sous-total section 5 : 14.5/15.**

---

## Bugs reproductibles, classés par sévérité

### CRITIQUE #1 — Un vote peut être "modifié" silencieusement sans que la réponse change réellement

**Reproduction exacte (confirmée deux fois, avec et sans mon propre harnais de test) :**
1. Un membre vote une première fois (ex. Contre) sur `/sujets/{id}/vote-final`. Le vote est bien enregistré.
2. Il revient sur la page (`goto` vers la même URL) et, **avant que l'hydratation JS côté client ne soit terminée**, clique directement sur le radio-bouton "Pour" puis modifie le commentaire, puis soumet.
3. Le serveur répond 200 (succès apparent), le commentaire est bien mis à jour en base — **mais la colonne `valeur` reste "Contre"**.

Preuve en base (`VoteFinal` après l'interaction) :
```
valeur: "CONTRE",
commentaire: "Je change pour Pour (clic rapide).",
updatedAt: <mise à jour récente>
```//
Aucune erreur n'est affichée à l'utilisateur ; la page se recharge normalement, avec le bouton toujours étiqueté "Modifier mon vote".

**Cause probable** : `web/src/routes/sujets/[sujetId]/vote-final/+page.svelte` utilise `checked={results.ownVote === "POUR"}` (binding Svelte à sens unique) sur chaque `<input type="radio">`. Si l'utilisateur clique sur un radio **avant** que l'hydratation côté client n'ait pris le relais du rendu SSR, Svelte peut réappliquer l'état `checked` dérivé des données serveur (l'ancien vote) par-dessus le clic de l'utilisateur au moment de l'hydratation — le DOM "gagne" temporairement, puis Svelte le corrige dans le mauvais sens. Le `<textarea id="commentaire">`, lui, n'a **aucun** binding de valeur (`<textarea ...></textarea>` sans expression), donc il n'est jamais réécrit par l'hydratation : c'est exactement pour ça que le commentaire change mais pas le radio — c'est une signature assez caractéristique d'une course hydratation/interaction.

**Pourquoi c'est critique et pas juste "un test trop agressif" :** ce n'est pas un comportement exotique provoqué par un outil d'automatisation artificiel — n'importe quel utilisateur qui clique vite après le chargement de la page (ou qui change de vote au clavier avec Tab+Espace dès que le radio est visible, avant que la page soit interactive) peut être affecté. Le mode dev de Vite (modules non bundlés, dizaines de requêtes réseau avant hydratation complète) élargit sensiblement la fenêtre de risque par rapport à un build de production minifié, donc l'ampleur réelle en production reste à vérifier, mais le bug de fond (binding à sens unique sur un `checked` avec SSR) existe indépendamment du mode dev/prod. Sur une fonctionnalité de vote, une modification silencieusement ignorée est un des pires types de bug possible : aucun indice ne permet à l'utilisateur ou à l'administrateur de se rendre compte que le vote affiché ne correspond pas au dernier choix exprimé.

**Comment corriger** : remplacer les trois `<input type="radio" checked={...}>` par un `bind:group={valeur}` Svelte (lié à une variable d'état local initialisée depuis `results.ownVote`), qui gère correctement la réconciliation DOM/état sans réappliquer un ancien état serveur par-dessus une interaction utilisateur. À défaut, s'assurer que le formulaire n'est pas interactif tant que `page.navigating`/l'hydratation n'est pas terminée (spinner ou `disabled` temporaire), ou utiliser `use:enhance` pour éviter le cycle complet de rechargement de page à chaque vote (qui recrée la fenêtre de course à chaque fois).

### MAJEUR #1 — Section "Points de désaccord" du compte rendu trompeuse

Avec seulement deux arguments créés pendant le débat (un "Pour" avec 1 réaction D'accord et aucune Pas d'accord, un "Contre" avec 1 réaction Pas d'accord et aucune D'accord), **les deux se retrouvent listés mot pour mot dans la section "Points de désaccord"** du compte rendu — alors qu'aucun des deux n'a reçu de réactions contradictoires (l'un n'a que des D'accord, l'autre que des Pas d'accord : ce sont des arguments qui n'ont tout simplement pas encore assez d'engagement, pas des points de désaccord au sens où un lecteur l'entendrait). Capture d'écran `03-compte-rendu-admin.png` : les sections "Raisons d'être pour", "Raisons d'être contre" et "Points de désaccord" contiennent un contenu quasiment identique.

Le générateur avait honnêtement signalé ce choix d'interprétation dans `generator-state.md` ("écart honnête #1", faute de règle précise dans la spec) — ce n'est donc pas une surprise totale, mais le résultat concret est qu'un compte rendu officiel peut qualifier de "désaccord" un argument qui n'a reçu AUCUNE réaction opposée. Dans un vrai débat avec des dizaines d'arguments, cette section risque de devenir un quasi-doublon de tout ce qui n'a pas encore atteint le seuil de point d'accord, ce qui vide la section de son sens.

**Comment corriger** : n'inclure dans "Points de désaccord" que les arguments ayant reçu des réactions des **deux** types (au moins une `D_ACCORD` et au moins une `PAS_D_ACCORD`), ou comparer explicitement l'avis du camp Pour vs celui du camp Contre sur le même argument (cohérent avec la logique déjà posée pour les points d'accord, qui distingue les deux camps). Un argument qui ne fait l'objet d'aucune réaction contradictoire ne devrait simplement pas apparaître dans cette section.

## Problèmes mineurs (à corriger si le temps le permet)

1. **Libellé "Moins de 5 votants" affiché même pour un groupe à 0 commentaire** (`vote-final/+page.svelte`) : les sections "Contre (0)" et "Abstention (0)" affichent "Moins de 5 votants dans ce groupe : les commentaires ne sont pas affichés individuellement" alors qu'il n'y a tout simplement aucun commentaire dans ce groupe. → Distinguer `count === 0` ("Aucun commentaire.") de `0 < count < 5` ("Moins de 5 votants...").
2. **Chemin négatif non exercé pour "accepter une aide" avec un responsable suspendu** (seule la désignation-de-responsable et le changement-de-statut-de-tâche ont été testés avec un compte suspendu) — à vérifier par un test dédié, même si le pattern de garde est cohérent partout ailleurs dans le fichier.
3. **Vérification visuelle de l'ordre "non chronologique" des commentaires** non possible avec seulement 2-3 comptes (seuil de 5 pour l'affichage individuel) — recommande un test avec ≥5 comptes dans une itération future pour confirmer visuellement le mélange.

## Ce qui fonctionne très bien (à noter pour calibrer le retour)

- Le chemin heureux complet (clôture du débat → relecture → signalement/réponse → note → retrait → approbation → vote → clôture du vote avec égalité puis validation → désignation de responsable → tâches Lieu/Bénévoles → aide → co-responsable → créneau complet → confirmation Terminé) fonctionne de bout en bout, cliqué réellement dans un navigateur, sans accroc **en dehors** du bug de modification de vote.
- Défense en profondeur cohérente : l'UI masque les actions interdites (pas de bouton de retrait sur section protégée, pas de formulaire d'inscription une fois complet) **et** le serveur refuse en plus l'appel API direct correspondant — exactement le double verrou attendu.
- La garde `isActiveMember`/suspension est bien présente sur les actions "responsable-only" testées (leçon des tranches précédentes retenue, contrairement à ce que redoutait la consigne).
- Secret du vote rigoureusement respecté, y compris par appel API direct avec la session du votant lui-même.
- Accessibilité des pages de résultat et de compte rendu soignée (verdict en premier, texte redondant à la couleur, titres hiérarchisés).
- 374/374 tests, 0 `any`, migrations rejouables, pas de régression détectée.

## Suggestions concrètes pour la prochaine itération

1. **Corriger le bug critique de vote** en priorité absolue (remplacer les `checked={}` à sens unique par `bind:group` sur les 3 radios de `vote-final/+page.svelte`, ou neutraliser l'interaction avant hydratation complète). Ajouter un test automatisé (Playwright ou à défaut un test d'intégration qui simule un POST avec une valeur différente de l'état précédent juste après un premier POST) pour éviter une régression silencieuse à l'avenir — ce type de bug ne casse aucun test unitaire existant car la logique serveur elle-même est correcte (`castVote` a été vérifié indépendamment et fonctionne) : c'est uniquement le binding client qui est en cause.
2. **Revoir la définition de "Points de désaccord"** pour exiger une contradiction réelle (réactions des deux types) plutôt que "n'importe quel argument sous le seuil".
3. Ajouter un test de bout en bout avec ≥5 comptes (au moins pour une itération) pour vérifier visuellement l'évolution des avis et l'ordre mélangé des commentaires, actuellement invérifiables avec 2-3 comptes.
4. Petit correctif de copy sur les groupes de commentaires à 0 élément.

## Captures d'écran

Stockées localement dans le répertoire de scratch de cette session (non committées au dépôt) :
- `01-sujet-debat-admin.png` : sujet en Débat avec arguments/question/problème/choix réels.
- `03-compte-rendu-admin.png` : compte rendu généré, montre le problème de la section "Points de désaccord".
- `04-apres-signalement-membre.png`, `05-apres-reponse-signalement.png` : cycle signalement/réponse.
- `08-apres-approbation.png` : compte rendu approuvé et publié, note signée visible.
- `11-vote-final-resultat-admin.png` : résultat du vote final (verdict, barres, quorum, évolution des avis masquée).
- `16-tache-lieu-aide-acceptee.png` : co-responsable après acceptation d'une aide.
- `19-realisation-avant-confirmation.png`, `20-realisation-apres-confirmation.png` : confirmation explicite de fin de sujet.

---

## Résumé court

**Score : 95/100 — Verdict : FAIL** (une case non cochée en section 1, critère d'arrêt explicite de la grille).

Trois problèmes les plus importants :
1. **Bug critique reproductible** : modifier un vote déjà soumis peut silencieusement ne pas changer la réponse (Pour/Contre/Abstention) alors que le commentaire se met à jour et que le serveur répond succès — cause probable : binding Svelte `checked={}` à sens unique sur les radios du formulaire de vote, en course avec l'hydratation client.
2. **Section "Points de désaccord" du compte rendu trompeuse** : des arguments n'ayant reçu aucune réaction contradictoire (que des D'accord, ou que des Pas d'accord) y sont listés comme des "désaccords".
3. Le reste du parcours (compte rendu, clôture de vote avec gestion de l'égalité/prolongation, désignation de responsable, tâches Lieu/Bénévoles, créneaux complets, clôture explicite du sujet, gardes de permission) fonctionne très bien et a été vérifié en profondeur, y compris plusieurs appels API directs pour les permissions négatives demandées par la consigne.
