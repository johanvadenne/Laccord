# Tranche 5 — Modération et anonymat

Source : doc/specification-fonctionnelle-v1.md (§14, §15, §16), doc/gestion-des-groupes.md (sections 3, 4). En cas de contradiction, specification-fonctionnelle-v1.md fait foi.

Cette tranche réutilise les tranches 1 à 4 déjà en production (auth/groupes, Sujet/Argument/Question, Problème/Choix/Points d'accord, Relecture/Compte rendu/Vote final/Réalisation).

## Question ouverte résolue pour cette tranche (Q-01)

La spec laisse Q-01 explicitement ouverte : « en mode anonyme, les administrateurs et modérateurs peuvent-ils connaître l'identité d'un auteur en cas d'abus ? ». **Décision prise pour cette tranche** (option 2 de la question, la plus prudente) : un administrateur peut révéler l'identité réelle de l'auteur d'une contribution anonyme, mais **uniquement dans le cadre du traitement d'un signalement** sur cette contribution précise, et cette révélation est **inscrite au journal de modération** (auteur de la révélation, date, contribution concernée). Aucune autre voie de révélation n'existe. À confirmer/ajuster par l'équipe produit ; documenté ici comme une décision assumée, pas une certitude de la spec.

## Objectif : un chemin de bout en bout

1. Un administrateur passe le mode d'anonymat du groupe à **Mixte**.
2. Un membre crée un Argument en choisissant de publier **anonymement** → affiché comme « Membre 3 » (pseudonyme stable pour ce sujet) plutôt que son nom.
3. Un autre membre **signale** cet argument (motif « Propos insultants »).
4. Un deuxième, puis un troisième membre signalent le même argument → **masquage automatique** (seuil par défaut : 3 signalements).
5. Un modérateur ouvre le **centre de modération**, onglet Signalements, voit l'argument masqué automatiquement, et **révèle l'identité réelle** de l'auteur dans le cadre du traitement de ce signalement (action journalisée).
6. Le modérateur applique une **sanction de niveau 2 (Restriction)** : le membre ne peut plus publier sur ce sujet pendant 7 jours, mais peut toujours voter.
7. Le membre sanctionné **conteste** la sanction ; un **autre administrateur** examine la contestation et la maintient.
8. Un administrateur suspend un membre récidiviste (niveau 3, 7 jours) : il ne peut plus accéder au groupe pendant la suspension.
9. Le journal de modération liste toutes ces actions avec auteur, date, motif, avant/après.

## Hors périmètre de cette tranche (explicitement, ne pas implémenter)

- **Signalement/anonymisation sur les sous-entités** : réponses (ArgumentReply, QuestionResponse, SolutionReply), avantages/inconvénients de Choix, solutions de Problème. Seuls les 4 contenus "racine" d'un débat (Argument, Question, Problème, Choix) sont signalables et peuvent être publiés anonymement dans cette tranche.
- **Restriction à l'échelle d'un projet entier** (R-696 mentionne "ce sujet, ou tout le projet") — seule la restriction par sujet est implémentée.
- **Escalade vers l'équipe de la plateforme** (R-1265, R-133) — nécessite une console d'administration de la plateforme, explicitement "à concevoir", pas construite.
- **Page complète des paramètres du groupe** (gestion-des-groupes.md §3 liste ~12 sections) — seules les sections "Confidentialité" (mode d'anonymat) et "Modération" (seuil de masquage automatique, accès au centre de modération) sont construites. Pas de Général, Adhésion, Règles par défaut, Annonces, Comptes rendus, Modèles, Certification, Abonnement, Zone sensible.
- **Questions d'entrée à l'adhésion, affectation aux sous-groupes, plusieurs QR codes nommés** (R-1228 à R-1231b, R-1222) — fonctionnalités d'adhésion avancée, pas le thème de cette tranche.
- **Noms et prénoms exigés par l'administrateur** (R-1242) — différé.
- **Rattachement de groupe (V2)**, **certification** — hors périmètre V1/MVP de toute façon.
- **Pseudonymat affiché aux administrateurs en mode Mixte pour les contributions nominatives** — sans objet, seules les contributions marquées anonymes par leur auteur affichent un pseudonyme ; le reste reste nominatif normalement.

## Permissions (étend la table des tranches précédentes)

| Action | Administrateur | Modérateur | Membre |
| --- | --- | --- | --- |
| Changer le mode d'anonymat du groupe | ✅ | ❌ | ❌ |
| Changer le mode d'anonymat d'un sujet (avant ouverture du débat) | ✅ | ❌ | ❌ |
| Choisir anonyme/nominatif à la création d'une contribution (mode Mixte) | — | — | ✅ (l'auteur lui-même) |
| Signaler un contenu | ✅ | ✅ | ✅ |
| Masquer/rétablir un contenu signalé, ignorer un signalement | ✅ | ✅ | ❌ |
| Révéler l'identité réelle d'un auteur anonyme (dans le cadre d'un signalement) | ✅ | ❌ | ❌ |
| Appliquer un Avertissement ou une Restriction | ✅ | ✅ | ❌ |
| Appliquer une Suspension ou une Exclusion | ✅ | ❌ | ❌ |
| Contester une sanction | Membre sanctionné uniquement, une fois par sanction |
| Examiner une contestation | Un administrateur **différent** de celui qui a sanctionné (ou le même s'il n'y en a qu'un) | ❌ | ❌ |
| Consulter le journal de modération | ✅ | ✅ | ❌ |

- R-01/R-02 toujours applicables ; garde `isActiveMember` sur toute action d'écriture.

## Modèle de données à ajouter (Prisma)

- Étendre `Group` : `anonymatMode` enum[NOMINATIF, ANONYME, MIXTE] default NOMINATIF, `seuilMasquageAuto` Int default 3.
- Étendre `Sujet` : `anonymatMode` enum[NOMINATIF, ANONYME, MIXTE] nullable (hérité du groupe à la création, modifiable par un admin **uniquement** tant que le statut est `EN_ATTENTE_VALIDATION`/`PROPOSE`, verrouillé dès `VOTE_INTERET`/`DEBAT`).
- `SujetPseudonyme` (sujetId, userId, numero Int, createdAt) — unique (sujetId, userId). Attribué au premier besoin (première contribution anonyme de cet utilisateur sur ce sujet), numéro incrémental par sujet.
- Étendre `Argument`, `Question`, `Probleme`, `Choix` : `estAnonyme` Boolean default false (ignoré si `Sujet.anonymatMode = NOMINATIF`, forcé à true si `ANONYME`, respecté si `MIXTE`), `masqueAt` nullable, `masqueMotif` nullable, `masqueAutomatique` Boolean default false, `masqueByUserId` nullable.
- `Signalement` (id, contentType enum[ARGUMENT, QUESTION, PROBLEME, CHOIX], contentId, groupId (dénormalisé), reporterUserId, motif enum[INSULTE, HORS_SUJET, INFO_FAUSSE, DONNEES_PERSO, AUTRE], commentaire nullable, createdAt, statut enum[EN_ATTENTE, TRAITE], traiteAt nullable, traiteByUserId nullable, actionPrise enum[MASQUE, RETABLI, IGNORE] nullable, identiteReveleeAt nullable, identiteReveleeByUserId nullable) — unique (contentType, contentId, reporterUserId) : un membre ne signale qu'une fois le même contenu.
- `Sanction` (id, groupId, userId, niveau enum[AVERTISSEMENT, RESTRICTION, SUSPENSION, EXCLUSION], motif, dureeJours nullable (Restriction/Suspension), sujetId nullable (portée de la Restriction), expireAt nullable, appliedByUserId, createdAt, contestationCommentaire nullable, contestationStatut enum[AUCUNE, EN_ATTENTE, MAINTENUE, REDUITE, ANNULEE] default AUCUNE, contestationAt nullable, contestationExamineByUserId nullable, contestationReponse nullable).
- `ModerationJournalEntry` (id, groupId, type enum[SIGNALEMENT_TRAITE, SANCTION_APPLIQUEE, CONTESTATION_EXAMINEE, IDENTITE_REVELEE, PARAMETRE_MODIFIE], authorUserId, resumeJson Json, createdAt) — un seul journal couvrant toutes les actions de modération de cette tranche et les modifications de `anonymatMode`/`seuilMasquageAuto`.

## Règles précises à respecter

**Anonymat**
- R-120/§14 : mode choisi par l'administrateur pour le groupe (nouveau défaut), modifiable par sujet avant ouverture du débat, puis verrouillé.
- Affichage : en mode `ANONYME`, toute contribution d'un des 4 types affiche systématiquement « Membre N » (pseudonyme stable, voir `SujetPseudonyme`) au lieu du nom réel, pour tous les membres **et** pour les administrateurs/modérateurs (sauf révélation ponctuelle via signalement, voir plus bas). En mode `MIXTE`, c'est au choix de l'auteur à la création ("Publier avec mon nom" / "Publier anonymement"). En mode `NOMINATIF` (défaut, comportement actuel des tranches 2a/3/4), toujours le nom réel.
- R-121/R-80 : les votes (vote d'intérêt, avis, vote final) restent **toujours secrets**, indépendamment du mode d'anonymat — ceci est déjà garanti par les tranches précédentes, ne pas y toucher.
- Un même utilisateur garde le même pseudonyme pour toutes ses contributions anonymes **sur un même sujet**, mais un pseudonyme différent sur un autre sujet (pas de corrélation entre sujets).

**Signalement et masquage**
- R-130/R-1250 à R-1252 : tout membre Actif peut signaler un des 4 contenus, avec un motif obligatoire. Au seuil `Group.seuilMasquageAuto` (défaut 3) signalements **distincts** (un par utilisateur, garanti par la contrainte unique), le contenu est masqué automatiquement (`masqueAutomatique=true`) en attendant une décision. Un admin/modérateur peut aussi masquer directement sans attendre le seuil.
- Contenu masqué : affiché avec une mention explicite (« Contenu masqué en attente de modération » ou « Contenu masqué par un modérateur, motif : … »), texte réel non exposé publiquement, mais toujours visible par les admins/modérateurs pour traiter le signalement.
- Un admin/modérateur traite chaque signalement individuellement : masquer (si pas déjà fait), rétablir, ou ignorer — chaque action motivée, journalisée, et notifie l'auteur du signalement qu'une décision a été prise (sans détail) ainsi que l'auteur du contenu si masqué/rétabli (avec motif). (Les notifications restent du texte en base consultable, pas un système push/email — aucun moteur de notification n'est construit, comme pour les tranches précédentes.)
- Révélation d'identité (résolution Q-01 ci-dessus) : un endpoint dédié, accessible uniquement depuis le traitement d'un signalement, par un administrateur, qui renvoie le vrai nom et journalise l'action (`IDENTITE_REVELEE`). Ne modifie jamais `estAnonyme` du contenu lui-même (le contenu reste affiché anonymement pour tout le monde sauf celui qui a fait la révélation, le temps de sa session de modération — pas de "démasquage" permanent public).

**Modération graduée**
- R-131/§4.2 de gestion-des-groupes.md : 4 niveaux (Avertissement, Restriction, Suspension, Exclusion). Les niveaux sont normalement appliqués dans l'ordre mais un admin peut sauter directement à un niveau supérieur (motif obligatoire dans tous les cas).
- Avertissement : enregistré, visible par le membre concerné (pas de blocage fonctionnel).
- Restriction : le membre sanctionné ne peut plus créer de contribution (Argument/Question/Problème/Choix, ni leurs réponses/réactions/soutiens) sur le `sujetId` ciblé pendant `dureeJours` ; le vote reste possible (vote d'intérêt, avis, vote final). Implémenté comme une vérification supplémentaire dans les gardes d'écriture existantes (`requireActiveMemberOfSujetGroup` et équivalents) : si une `Sanction(niveau=RESTRICTION, sujetId=X, expireAt > now)` existe pour cet utilisateur sur ce sujet, refuser les actions de contribution (pas le vote).
- Suspension : `dureeJours` ∈ {1, 7, 30}. Pendant la suspension, le membre ne peut plus accéder au contenu du groupe (vérification au niveau de la garde `isActiveMember`/`requireActiveMemberOfSujetGroup` : un membre avec une `Sanction(niveau=SUSPENSION, expireAt > now)` active sur ce groupe est traité comme non-actif pour toute lecture/écriture scoping ce groupe — documenter clairement cette extension du concept "membre actif"). Réservé aux administrateurs.
- Exclusion : `Membership.status` passe à `SUSPENDU` ou un équivalent "exclu" permanent — réutilise le statut `PARTI` existant (tranche 1) avec un marqueur additionnel `exclu Boolean` sur `Membership` pour distinguer un départ volontaire d'une exclusion (empêche le retour par QR code/lien, R-1257 ; seule une invitation nominative d'un administrateur permet de réintégrer — réutilise le flux d'invitation nominative déjà prévu comme hors périmètre tranche 1/2a, donc si l'invitation nominative n'existe pas encore comme mécanisme distinct des QR codes, documenter cette limite). Réservé aux administrateurs. Les contributions passées du membre exclu restent visibles sous son nom (ou « Ancien membre » si l'admin le configure — simplifie à toujours garder le nom affiché dans cette tranche, pas de bascule administrable).

**Contestation**
- R-1260 à R-1263 : le membre sanctionné peut contester une fois par sanction, avec un commentaire obligatoire. Examinée par un administrateur différent de celui qui a appliqué la sanction (si plusieurs admins existent dans le groupe) ; sinon par le même, avec une mention explicite que c'est le même administrateur qui a dû réexaminer. Décision : maintenue, réduite (nouvelle durée, inférieure à l'originale) ou annulée — toujours motivée et journalisée. La sanction reste appliquée pendant l'examen.

## Contraintes générales

- TDD, réutilisation maximale des patterns établis (`Result<T,E>`, `updateXStatusIfCurrent`, garde `isActiveMember` dès le départ y compris sur les actions de modération/contestation, horloge injectée partout dès le premier passage — aucune des deux classes de bugs déjà corrigées plusieurs fois dans les 4 tranches précédentes ne doit réapparaître).
- Ne pas casser les 383 tests existants.
- Accessibilité dès le départ (centre de modération entièrement utilisable au clavier — exigence explicite de gestion-des-groupes.md §6 ; mentions de masquage/anonymisation lues comme texte, jamais une icône seule).
- Commits séparés et logiques.

## Chemin de test pour l'évaluateur (navigateur réel)

1. Administrateur passe le mode d'anonymat du groupe à Mixte (nouvelle section "Confidentialité" des paramètres du groupe).
2. Un membre crée un Argument en "Publier anonymement" → vérifier l'affichage "Membre N" pour tous les autres membres, y compris l'administrateur en vue normale.
3. Trois membres distincts signalent cet argument avec des motifs → vérifier le masquage automatique après le 3e signalement distinct (et qu'un 4e signalement par un des 3 premiers membres est refusé, contrainte unique).
4. Un modérateur ouvre le centre de modération (onglet Signalements), traite le signalement : révèle l'identité réelle (vérifier que l'action est journalisée), applique une Restriction de 7 jours sur ce sujet.
5. Vérifier que le membre restreint ne peut plus créer d'Argument/Question sur ce sujet (403) mais peut toujours voter/donner son avis.
6. Le membre sanctionné conteste ; un administrateur différent (créer un 2e admin pour le test) examine et maintient la sanction ; vérifier la trace complète dans le journal.
7. Un administrateur suspend un autre membre (7 jours) ; vérifier que ce membre ne peut plus accéder au groupe (toute route scoping ce groupe renvoie 403) pendant la suspension.
8. Vérifier les permissions négatives : un membre ne peut pas accéder au centre de modération, changer le mode d'anonymat, ni appliquer une Suspension/Exclusion (réservées aux admins) ; un modérateur peut appliquer un Avertissement/Restriction mais pas une Suspension/Exclusion.
9. Vérifier que le vote final/vote d'intérêt restent secrets indépendamment du mode d'anonymat (pas de régression des tranches précédentes).
