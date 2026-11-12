# Tranche 2a — Projet, cycle de vie du sujet, Argument, Question

Source : doc/specification-fonctionnelle-v1.md (document de référence v1.0, sections 4, 7, 8, 9, 18), doc/interface-page-sujet.md, doc/interface-page-sous-debat.md (sections 1 à 3). En cas de contradiction entre la spec et une fiche, la spec fait foi (règle explicite du document).

Cette tranche réutilise le socle de la tranche 1 (auth, groupes, membres, rôles) déjà en production dans `api/` et `web/`. Voir `gan-harness/slice-01-auth-groupes/` pour l'historique de cette tranche précédente.

## Objectif : un chemin de bout en bout

1. Un administrateur (déjà membre Actif d'un groupe Village, issu de la tranche 1) crée un **Projet**.
2. Un membre (pas admin) **propose un Sujet** dans ce projet → statut "En attente de validation".
3. L'administrateur **valide** la proposition → statut "Proposé".
4. L'administrateur **ouvre un vote d'intérêt** (plutôt qu'un débat direct) → statut "Faut-il en discuter ?".
5. Des membres votent Oui/Non ; la répartition reste cachée tant que le vote est ouvert.
6. Le vote d'intérêt est clos (seuil atteint + majorité Oui) → statut "Débat".
7. Dans le débat : un membre donne un **Argument** (Pour ou Contre), un autre réagit ("D'accord"/"Pas d'accord") et répond.
8. Un membre pose une **Question** ; un autre y répond ; l'auteur retient une réponse → la Question se clôture "Répondue".
9. La page sujet affiche la balance Pour/Contre et la liste des questions, à jour.

## Hors périmètre de cette tranche (explicitement, ne pas implémenter)

- **Problème à résoudre** et **Choix à faire** (Dilemme) — tranche 3.
- **Points d'accord** (R-640 à R-646, détection d'arguments consensuels) — tranche 3, car intimement lié aux mécanismes de clôture des sous-débats qui arrivent avec eux.
- **Relecture / compte rendu, vote final, réalisation** (étapes après "Débat") — tranche 4. Le statut "Débat" dans cette tranche reste ouvert indéfiniment en pratique (pas de clôture automatique à 21 jours ni de transition vers Relecture) ; on affiche juste l'échéance pour l'UI.
- **Pièces jointes** (photos, documents) sur sujets, arguments, questions — nécessite le chantier stockage S3, pas encore construit. Texte uniquement dans cette tranche.
- **Anonymat** (nominatif/anonyme/mixte) — toutes les contributions affichent le nom de leur auteur (mode Nominatif uniquement, comme c'est déjà le cas par défaut depuis la tranche 1). Pas de pseudonymisation.
- **Modération avancée** : signalement, masquage automatique, restriction de participation d'un membre, fusion de doublons — tranche modération dédiée (voir feuille de route originale).
- **Temps réel (SSE)**, bandeau "nouvelles contributions" — pas encore construit, rafraîchissement par rechargement de page uniquement.
- **Détection de contributions similaires** à la saisie (suggestion "quelqu'un a déjà dit quelque chose de proche") — recherche plein texte à construire plus tard, pas dans cette tranche.
- **Rappel automatique à l'auteur d'une Question** après 3 jours/3 réponses sans réponse retenue (R-728) — nécessite un moteur de notifications/rappels pas encore construit.
- **Sous-groupes et accès restreint à un projet** (R-31/R-32) — V1 seulement. Dans cette tranche, un projet est **toujours accessible à tout le groupe** ; tous les membres Actifs du groupe comptent dans les seuils et quorums.
- **Badge "Réponse de la mairie"** (R-725/726) — nécessite la certification de groupe (V2), jamais atteignable dans cette tranche.
- **3 groupes gratuits / palier payant** (R-21) — aucune limite de création de projet/sujet liée au modèle économique dans cette tranche.
- Les connexions Google/Apple/Microsoft/Infomaniak (R-10) restent hors périmètre (déjà hors périmètre tranche 1, toujours vrai).

## Permissions (doc §4.2, restreint aux actions de cette tranche)

| Action | Administrateur | Modérateur | Membre |
| --- | --- | --- | --- |
| Créer un projet | ✅ | ✅ | ❌ |
| Proposer un sujet | ✅ (publié directement, statut "Proposé") | ✅ (publié directement) | ✅ (statut "En attente de validation") |
| Valider ou refuser une proposition de sujet (motif obligatoire si refus) | ✅ | ✅ | ❌ |
| Ouvrir le vote d'intérêt OU ouvrir le débat directement (depuis "Proposé") | ✅ | ❌ | ❌ |
| Voter au vote d'intérêt (Oui/Non) | ✅ | ✅ | ✅ |
| Donner son avis général sur le sujet (Pour/Contre/Sans avis) | ✅ | ✅ | ✅ |
| Créer un Argument (Pour ou Contre), réagir, répondre | ✅ | ✅ | ✅ |
| Créer une Question, y répondre, soutenir une réponse, marquer "je me pose aussi la question" | ✅ | ✅ | ✅ |
| Retenir une réponse à sa propre Question | Auteur de la question uniquement |
| Clôturer une Question après le délai d'inactivité, avec une issue explicite | ✅ | ✅ | ❌ |

- R-01/R-02 de la spec s'appliquent toujours : seul un membre Actif peut contribuer/voter ; une personne = un compte = un vote.

## Modèle de données à ajouter (Prisma)

- `Project` (id, groupId, name, createdByUserId, createdAt). Les quatre questions du R-30 (Pourquoi/Quoi/Qui/Quand) : champs texte optionnels sur Project, pas de validation stricte dans cette tranche.
- `Sujet` (id, projectId, groupId (dénormalisé pour les requêtes), title, description, authorUserId, status, voteInteretOuvertAt, voteInteretDeadlineAt, debatOuvertAt, debatDeadlineAt, createdAt).
  - `status` enum complet reflétant le diagramme d'état de la spec §8 : `EN_ATTENTE_VALIDATION, PROPOSE, VOTE_INTERET, DEBAT, RELECTURE, VOTE_FINAL, VALIDE, REFUSE_AU_VOTE, REALISATION, TERMINE, PAS_RETENU, REFUSE`. Seules les transitions jusqu'à `DEBAT` (et `PAS_RETENU`/`REFUSE`) sont implémentées dans cette tranche ; le reste de l'enum existe pour que le schéma n'ait pas à être retouché à chaque tranche, mais aucune logique ne doit gérer `RELECTURE` et au-delà.
  - Refus (statut `REFUSE`) : champ `refusMotif` obligatoire quand ce statut est atteint.
- `SujetAvis` (sujetId, userId, valeur enum[POUR, CONTRE, SANS_AVIS], firstGivenAt, updatedAt) — unique (sujetId, userId). R-630 à R-634.
- `VoteInteret` (sujetId, userId, valeur enum[OUI, NON], createdAt, updatedAt) — unique (sujetId, userId).
- `Argument` (id, sujetId, authorUserId, orientation enum[POUR, CONTRE], text (≤200 car.), detail nullable, linkedFromArgumentId nullable (précision — R-658), withdrawnAt nullable, withdrawnTextCleared boolean, createdAt).
- `ArgumentReaction` (argumentId, userId, type enum[D_ACCORD, PAS_D_ACCORD], createdAt) — unique (argumentId, userId).
- `ArgumentReply` (id, argumentId, authorUserId, text (≤300 car.), createdAt).
- `Question` (id, sujetId, authorUserId, title, detail nullable, status enum[OUVERTE, REPONDUE, SANS_REPONSE], retainedResponseId nullable, closedAt nullable, closedByUserId nullable, closureComment nullable, createdAt).
- `QuestionInterest` (questionId, userId, createdAt) — unique (questionId, userId) ; "Je me pose aussi la question".
- `QuestionResponse` (id, questionId, authorUserId, text, createdAt).
- `QuestionResponseSupport` (responseId, userId, createdAt) — unique (responseId, userId) ; "Cette réponse m'aide".

## Règles précises à respecter

**Projet** (§7)
- R-30 : créé par Administrateur ou Modérateur uniquement.
- Accès : toujours tout le groupe dans cette tranche (pas de restriction).

**Cycle de vie du sujet** (§8, table de l'étape et diagramme Mermaid)
- Un Membre proposant un sujet → `EN_ATTENTE_VALIDATION`. Un Admin/Modo proposant → directement `PROPOSE`.
- `EN_ATTENTE_VALIDATION` → `PROPOSE` (validation par Admin/Modo) ou `REFUSE` (motif obligatoire, R-142).
- Depuis `PROPOSE`, un **Administrateur uniquement** choisit : ouvrir le vote d'intérêt (`VOTE_INTERET`, durée par défaut 7 jours — champ `voteInteretDeadlineAt`) ou ouvrir le débat directement (`DEBAT`, durée max 21 jours affichée via `debatDeadlineAt`, pas de clôture automatique implémentée dans cette tranche).
- `VOTE_INTERET` → `DEBAT` si, **à l'échéance** (`voteInteretDeadlineAt` dépassée), la participation (nombre de votants distincts / nombre de membres Actifs du groupe) atteint au moins 10 % **et** que les "Oui" sont majoritaires parmi les exprimés ; sinon → `PAS_RETENU`.
  - Évaluation **paresseuse** : la transition se calcule au moment où le sujet est lu ou qu'une action est effectuée après l'échéance (même mécanique que l'expiration du code d'auth en tranche 1), pas via une tâche planifiée. Exposer la fonction de décision comme une fonction pure testable unitairement avec une échéance injectée, pour que les tests n'aient pas besoin d'attendre 7 jours réels.
  - R-611 : le nombre de participants est visible pendant le vote, jamais la répartition Oui/Non, jusqu'à la clôture.
  - R-612 : un membre peut changer son vote jusqu'à l'échéance.
- R-40 : une fois `VOTE_INTERET` ou `DEBAT` atteint, les règles (durées, seuils) du sujet sont verrouillées (pas d'UI pour les modifier après coup dans cette tranche — elles sont fixées aux valeurs par défaut à la création).
- R-41 : conserver un historique des changements de statut (table d'événements simple, ou au minimum les timestamps déjà sur l'entité ; pas besoin d'un journal UI dédié dans cette tranche).

**Avis général sur le sujet** (§9.2 et interface-page-sujet §5.3)
- R-630/631 : Pour/Contre/Sans avis, facultatif, modifiable pendant tout le débat.
- R-632 : la répartition n'est visible à un membre qu'après avoir donné son propre avis.
- R-634 : l'avis individuel n'est jamais exposé à d'autres membres ; seuls les totaux agrégés le sont.

**Argument** (§9.1, interface-page-sujet §5.1 et §5.5)
- R-620/621 : élément le plus léger, pas de clôture propre (vit avec le débat) ; texte ≤ 200 caractères, détail facultatif.
- R-650/651 : balance Pour/Contre ; au départ, afficher le même nombre d'arguments de chaque côté (les 3 plus soutenus par camp) ; endpoint pour charger le reste ("voir les X autres").
- R-652/653/654 : compteur "D'accord" visible sur la carte, "Pas d'accord" visible au détail ; réactions binaires uniquement ; réactions individuelles jamais exposées (seuls les totaux).
- Réponses à un argument (R-655, "un seul niveau") : pas de réaction ni de réponse sur une réponse.
- R-656/657 : modifiable tant qu'aucune réaction ni réponse reçue ; verrouillé dès la première réaction ou réponse.
- R-658 : un argument verrouillé peut être "précisé" : crée un nouvel Argument avec `linkedFromArgumentId` pointant vers l'original ; l'original affiche un marqueur "précisé par" (texte à exposer côté API, le rendu exact de la mention reste côté web).
- R-659 : retrait d'un argument : si aucune réaction/réponse, suppression possible ; si des réactions/réponses existent, conserver la ligne avec `withdrawnAt` posé et `withdrawnTextCleared=true` (le texte n'est plus renvoyé par l'API, remplacé par un marqueur "Retiré par son auteur").
- R-670 : le vocabulaire "Argument" ne doit jamais apparaître dans le parcours web de création ("Donner une raison d'être pour/contre" — wording côté web uniquement, l'API peut garder les termes techniques).
- R-671/672 : publication directe (pas de file de modération a priori dans cette tranche) ; participer à un sujet (argument, question, réponse, réaction) doit déclencher un suivi implicite (table `SujetSuivi(sujetId,userId)` ou équivalent simple) — utile pour une future tranche notifications, mais pas d'UI de notification à construire ici, juste l'enregistrement du suivi.

**Question** (§9.1, interface-page-sous-debat §2 et §3)
- Avis rapide : "Je me pose aussi la question" (pas de 3-way comme Problème/Choix) → marque "intéressé" (R-713, R-720).
- R-722 : une réponse contient un texte (pièce jointe/lien hors périmètre ici).
- R-723/724 : soutien via "Cette réponse m'aide" ; tri par soutien, réponse retenue toujours en premier.
- R-727 : l'auteur de la Question retient une réponse ("Cette réponse me convient") → `Question.status = REPONDUE`, `retainedResponseId` posé, `closedAt` posé.
- Clôture par seuil (spec §9.1 table "Question") : 50 % des intéressés (ayant marqué "je me pose aussi la question" OU ayant répondu) soutiennent une même réponse, avec un minimum absolu de 3 soutiens → clôture automatique `REPONDUE`, cette réponse devient `retainedResponseId` (évaluation paresseuse comme pour le vote d'intérêt, fonction pure testable).
- R-780/781 : un modérateur ou administrateur peut clôturer manuellement une Question après le délai d'inactivité par défaut (7 jours sans contribution/soutien) avec une issue explicite (`REPONDUE` + choix d'une réponse à retenir, ou `SANS_REPONSE`) et un commentaire facultatif.
- R-700 : une fois clôturée, la Question passe en lecture seule côté API (toute tentative de répondre/soutenir après clôture doit être refusée).
- Après clôture, pas de réouverture dans cette tranche (R-782 différé).

## Contraintes générales

- TDD comme pour la tranche 1 : tests unitaires sur toute la logique de transition d'état (vote d'intérêt, clôture de question) avec horloge injectée, tests d'intégration sur les contraintes DB (unicité des votes/réactions/soutiens), tests de permissions.
- Les serveurs de dev (API `:3001`, web `:3000`) doivent continuer à fonctionner à la fin ; ne pas casser les 71 tests existants de la tranche 1.
- Commits séparés et logiques (`feat: ...`), pas de refactoring hors périmètre.
- Le web doit respecter les mêmes bases d'accessibilité que la tranche 1 (étiquettes de formulaire, focus clavier, `role="alert"` sur les erreurs, texte "(obligatoire)" sur les champs requis, pas d'information donnée uniquement par la couleur pour Pour/Contre/D'accord/Pas d'accord).

## Chemin de test pour l'évaluateur (navigateur réel)

1. Réutiliser le parcours de la tranche 1 pour obtenir deux comptes : un Administrateur (créateur du groupe) et un Membre Actif (adhésion validée).
2. Administrateur crée un Projet.
3. Membre propose un Sujet dans ce projet → vérifier qu'il apparaît "En attente de validation" et n'est visible que par l'auteur/admin/modo.
4. Administrateur valide le sujet → "Proposé".
5. Administrateur ouvre le vote d'intérêt.
6. Les deux comptes votent Oui/Non ; vérifier que la répartition reste cachée pendant le vote, visible seulement après avoir voté (participation visible, répartition non) ; vérifier qu'un vote est modifiable.
7. Pour vérifier la transition `VOTE_INTERET → DEBAT`/`PAS_RETENU` sans attendre 7 jours réels : s'appuyer sur les tests automatisés (horloge injectée) plutôt que d'attendre en navigateur ; si une tranche de test du générateur expose un moyen de forcer l'échéance en base pour une démonstration en conditions réelles (comme les tests d'intégration Prisma de la tranche 1), l'utiliser pour une vérification ponctuelle, sinon s'appuyer sur la suite de tests.
8. Dans un sujet en Débat (créé directement avec un sujet de test déjà en statut `DEBAT`, ou via l'étape précédente) : un membre donne un Argument Pour, l'autre réagit "D'accord" et répond ; vérifier le compteur, la balance, et qu'il ne peut plus être modifié après la réaction.
9. Un membre pose une Question, l'autre y répond et la soutient ; l'auteur retient la réponse → vérifier le bandeau "Répondue" et le passage en lecture seule.
10. Vérifier les permissions négatives : un Membre ne peut pas créer de Projet, ne peut pas valider une proposition, ne peut pas ouvrir un vote d'intérêt.
