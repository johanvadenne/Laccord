# Tranche 3 — Problème à résoudre, Choix à faire, Points d'accord

Source : doc/specification-fonctionnelle-v1.md (§9.1, §9.3, §9.4, §10), doc/interface-page-sous-debat.md (sections 4, 5, 6, 7), doc/interface-page-sujet.md (section 5.4). En cas de contradiction, specification-fonctionnelle-v1.md fait foi.

Cette tranche réutilise les tranches 1 (auth/groupes) et 2a (Projet/Sujet/Argument/Question) déjà en production. Voir `gan-harness/slice-01-auth-groupes/` et `gan-harness/slice-02a-sujet-argument-question/` pour l'historique.

## Objectif : un chemin de bout en bout

1. Sur un sujet déjà en Débat (réutiliser le parcours des tranches précédentes), un membre signale un **Problème à résoudre** ("Comment protéger les enfants des piqûres ?").
2. Un autre membre propose une **solution** ; des membres la soutiennent ("Me convient").
3. Un membre propose une **amélioration** de cette solution (nouvelle solution liée) ; des soutiens s'y portent.
4. Le seuil de clôture est atteint (50 % des intéressés, min. 5 soutiens sur une solution) → le Problème se clôture "Résolu" avec la solution retenue.
5. Un membre pose un **Choix à faire** à 2 options ("Près du lac ou près de l'école ?") ; des membres ajoutent des avantages/inconvénients par option et réagissent.
6. Le vote s'ouvre (vote simple, 2 options) ; les membres votent ; à la clôture, l'option retenue est affichée.
7. Un membre pose un second Choix à faire à 3 options ; vote par approbation à la clôture.
8. Un **Argument** existant (tranche 2a) atteint le seuil de point d'accord (60 % D'accord dans chaque camp, min. 5 réactions/camp) → il apparaît automatiquement "En cours" ; un modérateur le valide manuellement.

## Hors périmètre de cette tranche (explicitement, ne pas implémenter)

- **Mécanismes de convergence avancés** : familles de solutions avec carte unique (R-747b), détection d'améliorations proches à la saisie (R-747c), transfert de soutien en un appui (R-747d), vote entre versions d'une famille (R-747e). Dans cette tranche, chaque amélioration est une solution indépendante listée séparément.
- **Suggestion automatique de transformation** Problème ↔ Choix à faire (R-748, R-749, R-759) — pas de détection automatique des conditions ("deux solutions à 30 % chacune pendant 3 jours", "aucune ne convient à 30 %").
- **Transformation manuelle** Problème ↔ Choix à faire (R-770 à R-774) — tranche dédiée "convergence" plus tard.
- **Fusion de doublons** (R-72, R-682) — modération avancée, tranche dédiée.
- **Validation automatique des points d'accord à la clôture du débat** (R-646) — la clôture du débat elle-même (transition DEBAT → RELECTURE) n'existe pas encore (tranche 4). Seules la détection, l'affichage "En cours", et la validation manuelle par un modérateur/administrateur (R-645) sont implémentées ici.
- **Réouverture** d'un Problème ou Choix à faire clôturé (R-782) — différé comme pour Question en tranche 2a.
- **Pièces jointes, anonymat, modération avancée (restriction de participation), temps réel (SSE)** — toujours hors périmètre, comme pour les tranches précédentes.
- **Rappel automatique**, détection de contributions similaires à la saisie — toujours différés (nécessitent un moteur de notifications / recherche plein texte, pas construits).

## Permissions (reprend la table de la tranche 2a, étendue)

| Action | Administrateur | Modérateur | Membre |
| --- | --- | --- | --- |
| Signaler un Problème, proposer un Choix à faire | ✅ | ✅ | ✅ |
| Proposer une solution, une amélioration, un avantage/inconvénient | ✅ | ✅ | ✅ |
| Soutenir une solution, réagir à un avantage/inconvénient, donner un avis rapide | ✅ | ✅ | ✅ |
| Voter à un Choix à faire | ✅ | ✅ | ✅ |
| Démarrer le vote d'un Choix à faire avant la date prévue | ✅ | ✅ | Auteur du Choix |
| Clôturer un Problème après le délai d'inactivité, avec issue explicite | ✅ | ✅ | ❌ |
| Valider un point d'accord avant la fin du débat | ✅ | ✅ | ❌ |

- R-01/R-02 toujours applicables : seul un membre Actif peut contribuer/voter/réagir ; la garde `isActiveMember` doit être appliquée à **toutes** les actions d'écriture, y compris les actions "auteur uniquement" (modifier/retirer/clôturer) — leçon explicite de la tranche 2a où cette garde avait été oubliée sur 4 méthodes.

## Modèle de données à ajouter (Prisma)

**Problème**
- `Probleme` (id, sujetId, authorUserId, title, detail nullable, status enum[OUVERT, RESOLU, NON_RESOLU], retainedSolutionId nullable, closedAt nullable, closedByUserId nullable, closureComment nullable, createdAt).
- `ProblemeAvis` (problemeId, userId, valeur enum[OUI, NON, JE_NE_SAIS_PAS], firstGivenAt, updatedAt) — unique (problemeId, userId). "Est-ce un vrai problème selon vous ?"
- `Solution` (id, problemeId, authorUserId, title, detail nullable, parentSolutionId nullable — amélioration d'une solution existante, createdAt).
- `SolutionSupport` (solutionId, userId, createdAt) — unique (solutionId, userId). "Me convient".
- `SolutionReply` (id, solutionId, authorUserId, text, createdAt) — un seul niveau, comme `ArgumentReply`/réponses à une Question.

**Choix à faire**
- `Choix` (id, sujetId, authorUserId, title, detail nullable, status enum[DISCUSSION, VOTE, OPTION_RETENUE, NON_DETERMINE], voteDebutAt (prévu dès la création), voteDeadlineAt nullable (posé à l'ouverture effective du vote), createdAt).
- `ChoixOption` (id, choixId, label, ordre, createdAt) — 2 à 4 options par choix (contrainte applicative, pas forcément en base).
- `ChoixAvantageInconvenient` (id, choixOptionId, authorUserId, type enum[AVANTAGE, INCONVENIENT], text, createdAt).
- `ChoixAvantageInconvenientReaction` (itemId, userId, type enum[D_ACCORD, PAS_D_ACCORD], createdAt) — unique (itemId, userId).
- `ChoixAvisRapide` (choixId, userId, optionId nullable, jeNeSaisPas boolean, firstGivenAt, updatedAt) — unique (choixId, userId) ; exactement un de `optionId`/`jeNeSaisPas` doit être renseigné. "Pour l'instant, vous penchez pour…".
- `ChoixVote` (id, choixId, userId, lesDeuxConvient boolean default false, aucuneConvient boolean default false, createdAt, updatedAt) — unique (choixId, userId).
- `ChoixVoteOption` (voteId, optionId, createdAt) — unique (voteId, optionId). Pour un vote simple à 2 options : au plus une ligne ET `lesDeuxConvient`/`aucuneConvient` à false si une ligne existe (un seul des trois états à la fois). Pour un vote par approbation à 3-4 options : zéro, une ou plusieurs lignes (toutes les options cochées), incompatible avec `aucuneConvient=true`.

**Points d'accord** (sur les `Argument` existants de la tranche 2a, pas de nouvelle table de contenu)
- Ajouter sur `Argument` (ou table séparée `PointAccord(argumentId unique, statut enum[EN_COURS, VALIDE], validatedAt nullable, validatedByUserId nullable)`) — préférer une table séparée pour ne pas alourdir `Argument` d'un enum rarement rempli.

## Règles précises à respecter

**Problème** (§9.1 table, interface-page-sous-debat §4)
- Avis rapide "Est-ce un vrai problème selon vous ?" Oui/Non/Je ne sais pas (R-710 à R-713, analogue à Question) : facultatif, modifiable, répartition visible seulement après avoir donné son propre avis (R-712/R-632), donner un avis fait de l'utilisateur un "intéressé" compté dans les seuils.
- R-740 : solution = titre court + détail facultatif.
- R-741 : soutien via "Me convient", un soutien par membre et par solution (contrainte unique en base).
- R-742 : jauge affichée en langage courant côté web ("Encore 3 soutiens pour la retenir") — calculée côté API à partir du seuil de clôture et du soutien actuel.
- R-743 : la solution la plus soutenue mise en avant (tri par nombre de soutiens, l'API doit exposer un ordre trié).
- R-744 : réponses à une solution sur un seul niveau (comme pour Argument/Question — pas de réaction ni réponse sur une réponse).
- R-745/746 : une amélioration crée une nouvelle `Solution` avec `parentSolutionId` pointant vers l'originale ; l'originale doit permettre de lister ses améliorations (relation inverse, comme `linkedFromArgumentId`/`precisedByArgumentId` en tranche 2a — **déclarer la clé étrangère dès la création du schéma cette fois**, ne pas répéter l'oubli corrigé après coup en tranche 2a).
- R-747 : les soutiens ne sont jamais transférés automatiquement entre une solution et son amélioration.
- Clôture (§9.1 table "Problème", spec) : seuil de soutien 50 % des intéressés avec un minimum absolu de 5 soutiens sur une même solution → clôture automatique "Résolu", cette solution devient `retainedSolutionId` (évaluation paresseuse comme pour Question en tranche 2a, fonction pure testable avec horloge/compteurs injectés). Clôture manuelle par modérateur/admin après délai d'inactivité (7 jours par défaut) avec issue explicite ("Résolu" + solution choisie, ou "Non résolu").
- R-700 (reprise de tranche 2a) : une fois clôturé, le Problème passe en lecture seule côté API.

**Choix à faire** (§9.1, §10, interface-page-sous-debat §5)
- Création : 2 à 4 options (validation applicative, pas forcément une contrainte DB stricte — mais refuser côté service si <2 ou >4).
- R-750/751 : date de passage au vote affichée dès la création ; peut démarrer plus tôt sur décision de l'auteur ou d'un modérateur/admin.
- R-752 à R-755 : avantages/inconvénients par option, réactions D'accord/Pas d'accord (comme pour Argument), même nombre affiché par option au départ (3 plus soutenus) — **réutiliser la même fonction de calcul de balance symétrique que la tranche 2a a corrigée 2 fois (`getBalance`), ne pas la réécrire indépendamment** ; attention particulière au cas où une option a 0 élément (bug corrigé en tranche 2a pour Argument : ne pas masquer les autres options si l'une est vide).
- R-756 : options modifiables/ajoutables par l'auteur ou un modérateur pendant la discussion, dans la limite de 4.
- Vote (R-756b/c, table §10) :
  - 2 options → vote simple : une option, OU "Les deux me conviennent", OU "Aucune ne me convient" (exactement un des trois).
  - 3-4 options → vote par approbation : cocher une ou plusieurs options (toutes acceptées), OU "Aucune ne me convient" (incompatible avec cocher une option).
- R-757 : résultats cachés jusqu'à la clôture du vote ; seule la participation est visible pendant le vote (comme pour le vote d'intérêt/vote final de tranche 2a).
- R-758 : vote modifiable jusqu'à l'échéance.
- R-760 : en vote simple, "Les deux me conviennent" ne compte pour aucune option dans le calcul du résultat mais apparaît dans les résultats ; en vote par approbation, cocher toutes les options compte pour chacune.
- R-761 : égalité → même règle que le vote final (prolongation puis "Sans conclusion" — si l'échéance de prolongation n'est pas gérée dans cette tranche, au minimum détecter l'égalité et marquer `NON_DETERMINE`, documenter la limite).
- Issue : "Option retenue" (la plus votée/approuvée) ou "Non déterminé".

**Points d'accord** (§9.3, interface-page-sujet §5.4)
- R-640 : un Argument devient point d'accord si ≥60 % de "D'accord" parmi les réactions des membres ayant donné un avis Pour sur le sujet **et** ≥60 % parmi ceux ayant donné un avis Contre, avec au moins 5 réactions dans chaque camp. Le "camp" d'un membre est déterminé par son `SujetAvis` (tranche 2a) au moment de la réaction — si un membre n'a pas donné d'avis Pour/Contre sur le sujet (ou a donné "Sans avis"), ses réactions ne comptent dans aucun camp pour ce calcul.
- R-641 : maximum 3 points d'accord affichés, les plus consensuels en premier (trier par le pourcentage minimum des deux camps, ou par total de réactions — documenter le choix) ; endpoint pour voir les autres.
- R-642 : le bloc n'apparaît pas tant qu'aucun argument ne remplit les conditions.
- R-644 : affichage automatique "En cours" dès que les conditions sont remplies (évaluation paresseuse à la lecture, fonction pure testable).
- R-645 : un modérateur/administrateur peut valider manuellement un point d'accord "En cours" avant la fin du débat. La spec mentionne "quand tous les participants du débat ont réagi" comme condition suggérée — dans cette tranche, ne pas bloquer la validation manuelle sur cette condition difficile à calculer (pas de notion claire de "tous les participants" sans un registre explicite) ; permettre la validation manuelle dès que le statut est "En cours", et documenter cette simplification.
- Une fois "Validé", le point d'accord ne doit plus changer même si les réactions évoluent par la suite (figer l'état au moment de la validation).

## Contraintes générales

- TDD comme pour les tranches précédentes : tests unitaires sur toute logique de seuil/transition avec horloge/compteurs injectés, tests d'intégration sur les contraintes DB, tests de permissions couvrant explicitement le cas "auteur suspendu/parti" pour toute action réservée à l'auteur (leçon de la tranche 2a).
- Réutiliser au maximum le code déjà établi : pattern `Result<T,E>`, `updateXStatusIfCurrent` (concurrence optimiste), fonction de balance symétrique, garde `isActiveMember`/`requireActiveMemberOfSujetGroup`, pattern BFF côté web, vocabulaire non technique côté UI (R-670 : jamais "Choix à faire"/"Dilemme" interchangés de façon incohérente — utiliser "Choix à faire" partout côté UI comme dans la tranche 2a).
- Ne pas casser les 179 tests existants des tranches 1 et 2a.
- Accessibilité : mêmes bases que les tranches précédentes ("(obligatoire)", `role="alert"`, jamais d'info par la seule couleur pour les avis/votes/réactions, `aria-pressed` + texte sur les boutons à état comme corrigé en tranche 2a — appliquer ce patron dès cette tranche, pas après coup).
- Commits séparés et logiques (`feat: ...`).

## Chemin de test pour l'évaluateur (navigateur réel)

1. Réutiliser deux comptes (Administrateur, Membre) et un sujet en Débat des tranches précédentes.
2. Un membre signale un Problème ; vérifier l'avis rapide Oui/Non/Je ne sais pas et la visibilité de la répartition seulement après avoir répondu.
3. Un membre propose une solution ; l'autre la soutient ("Me convient") ; vérifier la jauge.
4. Un membre propose une amélioration de cette solution ; vérifier le lien "💡 1 amélioration proposée" sur l'originale et la clé étrangère réellement déclarée en base (pas seulement calculée).
5. Forcer le seuil de clôture (via plusieurs soutiens ou en manipulant directement les compteurs en test) → vérifier la clôture automatique "Résolu" avec la bonne solution retenue.
6. Un membre propose un Choix à faire à 2 options ; l'autre ajoute un avantage et un inconvénient sur chaque option et réagit ; vérifier la balance symétrique (y compris le cas où une option a 0 élément).
7. Démarrer le vote (avant l'échéance, par l'auteur) ; voter avec les deux comptes (vote simple) ; vérifier les résultats cachés pendant le vote puis révélés à la clôture.
8. Un membre propose un second Choix à faire à 3 options ; vérifier le vote par approbation (cocher plusieurs options) et le calcul du résultat ("convient à X % des votants").
9. Sur un Argument déjà créé en tranche 2a, faire réagir suffisamment de membres Pour et Contre pour atteindre le seuil de point d'accord ; vérifier l'affichage automatique "En cours", puis la validation manuelle par l'administrateur et son verrouillage (le point d'accord ne change plus même si de nouvelles réactions arrivent).
10. Vérifier les permissions négatives : un membre ne peut pas clôturer manuellement un Problème ni valider un point d'accord ; un membre suspendu ne peut plus agir sur ses propres contributions (reprendre le test de la tranche 2a).
