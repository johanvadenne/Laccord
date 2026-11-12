# Tranche 4 — Relecture, Compte rendu, Vote final, Réalisation

Source : doc/specification-fonctionnelle-v1.md (§8, §10, §11, §12, §18), doc/compte-rendu.md, doc/interface-resultats.md, doc/interface-page-sujet.md (sections 6, 7), doc/taches-typees.md (v0.1, types Lieu et Bénévoles uniquement). En cas de contradiction, specification-fonctionnelle-v1.md fait foi.

Cette tranche **complète le cycle de vie du sujet** (tranches 1, 2a, 3 déjà en production). C'est la dernière étape avant d'atteindre la barre "MVP testable avec un vrai village" posée dans la fiche projet.

## Objectif : un chemin de bout en bout

1. Sur un sujet en Débat (tranches précédentes), un administrateur **clôture le débat** → le compte rendu se génère automatiquement et se fige (version d'origine), le sujet passe en **Relecture**.
2. Un membre signale un problème sur une section du compte rendu ; l'administrateur y répond (corrigé/non corrigé).
3. L'administrateur ajoute une note signée, retire une ligne non protégée, puis **approuve et publie** le compte rendu (version approuvée) → le sujet passe en **Vote final**.
4. Des membres votent Pour/Contre/Abstention avec un commentaire facultatif ; les résultats restent cachés, seule la participation est visible.
5. Le vote se clôture → **résultat affiché** (verdict, barres, quorum, évolution des avis, commentaires regroupés par réponse) → sujet **Validé**.
6. L'administrateur désigne un responsable ; il accepte sa désignation.
7. Le responsable crée une tâche de type Lieu et une tâche de type Bénévoles ; un autre membre clique "Je peux aider" sur l'une, est accepté comme co-responsable ; un membre s'inscrit à un créneau Bénévoles.
8. Toutes les tâches passées à "Fait", l'administrateur confirme → sujet **Terminé**.

## Hors périmètre de cette tranche (explicitement, ne pas implémenter)

- **Compte rendu de projet** (agrégation de plusieurs sujets, réunions physiques R-810/811) — tranche dédiée "projet" plus tard.
- **Export PDF, lien public, QR code** du compte rendu ou des résultats (R-96, R-860 à R-866, R-990 à R-992) — V1 uniquement, pas MVP (confirmé par la colonne MVP de specification-fonctionnelle-v1.md §2.2).
- **Reformulation phrase par phrase** du compte rendu avec diff ("Voir l'original") — simplifié dans cette tranche à : ajout d'introduction/conclusion/notes signées, et retrait de lignes non protégées (avec mention visible). Pas de réécriture fine du texte généré.
- **Niveaux de lecture** En bref / Standard / Complet (R-820/821) — simplifié à deux vues : un résumé "En bref" (3 lignes) en haut, et le contenu complet en dessous. Pas de sélecteur à 3 niveaux.
- **Modérateurs autorisés à modifier le compte rendu** (R-833, paramètre de groupe) — seuls les administrateurs modifient/approuvent dans cette tranche (comportement par défaut, le paramètre pour l'activer pour les modérateurs n'est pas construit).
- **Vote entre versions de solutions**, résultats d'un Choix à faire V1 déjà couverts en tranche 3 — rien de nouveau ici sur ces types.
- **Tâches typées Devis, Communication, Date, Matériel, Document** — hors MVP (seuls Simple, Lieu, Bénévoles sont dans la colonne MVP de specification-fonctionnelle-v1.md §2.2).
- **Vote pour choisir entre plusieurs lieux/devis/créneaux proposés** (R-103) — une seule proposition de lieu par tâche dans cette tranche, pas de mécanisme de vote dédié.
- **Liste d'attente** sur un créneau Bénévoles complet — différé.
- **Nouvelles avec photos** — texte uniquement (pas de chantier de stockage de fichiers construit).
- **Tâches rattachées directement à un projet** (hors sujet) — dans cette tranche, toute tâche est rattachée à un sujet validé.
- **Reproposition d'un sujet Pas retenu/Refusé après 3 mois** (R-14) — la logique de blocage existe déjà potentiellement via le statut, mais aucune UI de reproposition n'est construite ici.
- **Résumé hebdomadaire, notifications programmées** (R-871, R-872, R-153) — pas de moteur de notifications construit, comme pour les tranches précédentes.
- **Pièces jointes, anonymat, SSE** — toujours hors périmètre.

## Permissions (étend la table des tranches précédentes)

| Action | Administrateur | Modérateur | Membre |
| --- | --- | --- | --- |
| Clôturer le débat (déclenche la génération du compte rendu) | ✅ | ❌ | ❌ |
| Modifier le compte rendu (note, retrait de ligne) | ✅ | ❌ | ❌ |
| Répondre à un signalement sur le compte rendu | ✅ | ❌ | ❌ |
| Approuver et publier le compte rendu (ouvre le vote final) | ✅ | ❌ | ❌ |
| Signaler un problème sur le compte rendu | ✅ | ✅ | ✅ |
| Voter au vote final | ✅ | ✅ | ✅ |
| Masquer directement un commentaire de vote injurieux | ✅ | ❌ | ❌ |
| Désigner un responsable | ✅ | ❌ | ❌ |
| Accepter/refuser une désignation de responsable | Responsable désigné uniquement |
| Créer une tâche, en changer le statut | Responsable(s) du sujet, Administrateur, Modérateur |
| Cliquer "Je peux aider" | ✅ | ✅ | ✅ |
| Accepter/décliner une aide proposée | Responsable(s) de la tâche |
| Confirmer qu'un sujet est Terminé | ✅ | ❌ | ❌ |

- R-01/R-02 toujours applicables ; garde `isActiveMember` sur **toute** action d'écriture, y compris les actions réservées à un responsable (leçon répétée des tranches 2a/3).

## Modèle de données à ajouter (Prisma)

**Compte rendu**
- `CompteRendu` (id, sujetId unique, statut enum[BROUILLON, EN_RELECTURE, APPROUVE], contenuOrigine Json, contenuActuel Json — différences = notes/retraits appliqués, relectureDeadline nullable, approuveAt nullable, approuveByUserId nullable, createdAt).
  - `contenuOrigine`/`contenuActuel` : structure JSON représentant les sections du tableau §3 de compte-rendu.md (enBref, leSujet, voteInteret, participation, pointsAccord, argumentsPourContre, pointsDesaccord, positionsMinoritaires, questionsReponses, problemesSolutions, choixTranches, propositionVote, resultatVote nullable tant que le vote n'est pas clos). Calculée au moment de la clôture du débat à partir des données déjà en base (Arguments, Questions, Problèmes, Choix, Points d'accord, SujetAvis) — pas une nouvelle source de vérité, une **vue figée**.
- `CompteRenduNote` (id, compteRenduId, type enum[INTRODUCTION, CONCLUSION, NOTE], text, authorUserId, createdAt).
- `CompteRenduRetrait` (id, compteRenduId, sectionCle string, ligneCle string, retireByUserId, retireAt, createdAt) — enregistre quelle ligne générée a été masquée ; ne supprime jamais la donnée source.
- `CompteRenduSignalement` (id, compteRenduId, sectionCle, authorUserId, motif enum[ERREUR, OUBLI, REFORMULATION, AUTRE], commentaire, reponseAdmin nullable, reponseStatut enum[EN_ATTENTE, CORRIGE, NON_CORRIGE] default EN_ATTENTE, repondByUserId nullable, createdAt).

**Vote final**
- Étendre `Sujet` (tranche 2a) : `relectureDeadline`, `voteFinalOuvertAt`, `voteFinalDeadline`, `voteFinalProlongeAt` nullable (pour la règle d'égalité, une seule prolongation possible).
- `VoteFinal` (sujetId, userId, valeur enum[POUR, CONTRE, ABSTENTION], commentaire nullable, createdAt, updatedAt) — unique (sujetId, userId).
- Masquage direct d'un commentaire de vote : champ `commentaireMasqueAt`/`commentaireMasqueMotif`/`commentaireMasqueByUserId` sur `VoteFinal`.

**Réalisation**
- `Responsable` (id, sujetId, userId, statut enum[PROPOSE, ACCEPTE, REFUSE], proposedByUserId, createdAt, respondedAt nullable) — unique (sujetId, userId).
- `Tache` (id, sujetId, titre, type enum[SIMPLE, LIEU, BENEVOLES], description nullable, statut enum[A_FAIRE, EN_COURS, FAIT], echeance nullable, chercheDeLAide boolean default false, createdByUserId, createdAt).
- `TacheResponsable` (tacheId, userId, estCoResponsable boolean, createdAt) — unique (tacheId, userId). Le créateur/responsable initial + les co-responsables acceptés via "Je peux aider".
- `TacheAide` (id, tacheId, userId, statut enum[PROPOSE, ACCEPTE, DECLINE], createdAt, respondedAt nullable) — unique (tacheId, userId).
- `TacheLieu` (tacheId unique, niveau enum[PAYS, REGION, DEPARTEMENT, VILLE, ADRESSE], lieuTexte, nomLieu nullable, precisions nullable).
- `TacheBenevolesCreneau` (id, tacheId, debut DateTime, fin DateTime, placesDisponibles int).
- `TacheBenevolesInscription` (creneauId, userId, quantite int default 1, createdAt) — unique (creneauId, userId).
- `TacheNouvelle` (id, tacheId, authorUserId, texte, createdAt) — fil de mise à jour, texte uniquement.

## Règles précises à respecter

**Clôture du débat → génération du compte rendu**
- Déclenchée par l'administrateur (menu du sujet, "Clore le débat et passer au compte rendu" — déjà listé dans interface-page-sujet.md §9, jamais implémenté jusqu'ici).
- Génère `CompteRenduOrigine` à partir des données actuelles : reprend EXACTEMENT ce qui est déjà calculable par les services existants des tranches 2a/3 (balance Pour/Contre, points d'accord validés + "en cours", questions avec issue, problèmes avec solution retenue, choix avec option retenue) — ne recalcule pas une seconde logique de seuil, lit l'état déjà persisté.
- R-800/801 : version d'origine jamais modifiée, toujours accessible séparément de la version actuelle/approuvée.
- R-40/R-250 (reprise) : à cette étape, le sujet passe en `RELECTURE`, `relectureDeadline` = +48h par défaut.

**Modification et relecture**
- R-830 : impossible d'ajouter une note ou un retrait sur une section protégée (Résultat du vote d'intérêt, Participation, Points de désaccord, Positions minoritaires — le Résultat du vote final n'existe pas encore à ce stade).
- R-831 : chaque retrait est inscrit (auteur, date) — pas besoin d'un historique UI complet dans cette tranche, la table `CompteRenduRetrait` suffit comme journal minimal.
- R-840/841/842 : signalement avec motif + commentaire court ; l'administrateur répond (corrigé/non corrigé + explication) ; si publié avec des signalements non corrigés, ils restent visibles avec la réponse.
- R-843 : le vote final ne peut s'ouvrir que sur la version **approuvée** (statut `APPROUVE`), jamais sur la version d'origine ou brouillon.
- À l'approbation, le sujet passe en `VOTE_FINAL`, `voteFinalDeadline` = +7 jours par défaut.

**Vote final** (§10, interface-resultats.md §1 à §6)
- R-80/R-81 : vote toujours secret ; résultats révélés au même moment pour tous à la clôture (évaluation paresseuse comme pour les votes précédents).
- Quorum 20 % des membres Actifs du groupe (abstentions comprises dans le calcul du quorum, R-23 ancienne numérotation reprise par §18), majorité simple des exprimés (Pour vs Contre, abstentions exclues du calcul de majorité mais comptées pour le quorum).
- Égalité exacte Pour/Contre parmi les exprimés avec quorum atteint : une seule prolongation de 3 jours (`voteFinalProlongeAt` posé une fois) ; si toujours égalité après prolongation → `REFUSE_AU_VOTE` avec mention "Sans conclusion"-like (documenter le libellé exact choisi).
- Quorum non atteint → `REFUSE_AU_VOTE` ("Résultat non valable").
- Vote modifiable jusqu'à l'échéance (y compris après une éventuelle prolongation).
- R-82/R-910 à R-914 : résultat principal toujours affiché (même avec peu de votants) ; barres avec nombre de personnes ET pourcentage ; repère de majorité.
- R-930 à R-933 : évolution des avis = comparer le premier `SujetAvis` donné par chaque votant (valeur Pour, en proportion) à son vote final (Pour compté, Contre/Abstention non) — uniquement si au moins 5 personnes ont à la fois donné un avis initial et voté.
- R-940 à R-945 : commentaires de vote groupés par réponse (Pour/Contre/Abstention), anonymes, ordre non chronologique (mélanger, ex. trier par un hash stable plutôt que par date) ; administrateur peut masquer directement un commentaire avec motif obligatoire, mention "1 commentaire masqué" visible à la place.
- R-950 : message discret à un votant minoritaire après son vote (ne bloque pas la fonctionnalité si complexe à cibler parfaitement — au minimum afficher le pourcentage de sa position à la clôture).
- R-980 à R-982b : pas de détail < 5 personnes ; avertissement avant de voter si moins de 10 membres Actifs dans le groupe.
- Résultat → `VALIDE` (majorité Pour) ou `REFUSE_AU_VOTE` (majorité Contre, quorum non atteint, ou égalité persistante).

**Réalisation** (§12, doc/taches-typees.md)
- Désignation d'un responsable uniquement si `Sujet.status === VALIDE` ; un responsable doit accepter sa désignation (statut `PROPOSE` → `ACCEPTE`/`REFUSE`) ; en cas de refus, l'administrateur doit en désigner un autre (pas de notification automatique construite, juste la visibilité du statut "Refusé").
- R-100/101 : tâche rattachée à un sujet validé ; type Simple par défaut, Lieu et Bénévoles disponibles ; pas de suggestion automatique de type à partir du titre dans cette tranche (fonctionnalité de confort, différée).
- R-102 : "Je peux aider" crée une `TacheAide(statut=PROPOSE)` ; le(s) responsable(s) de la tâche l'accepte (devient co-responsable via `TacheResponsable`) ou la décline.
- Type Lieu : niveau + lieu (texte libre dans cette tranche, pas d'autocomplétion d'adresse — ce chantier géocodage n'est pas construit), nom et précisions facultatifs. Une seule proposition de lieu par tâche.
- Type Bénévoles : créneaux avec date/heure de début-fin et nombre de places ; inscription avec quantité (ex. "j'apporte 2 personnes" — ou plus simplement 1 inscription = 1 personne, documenter le choix) ; créneau complet affiche "Complet", inscription refusée au-delà.
- Statut de tâche modifiable uniquement par un responsable (de la tâche ou du sujet), un admin ou un modérateur.
- Sujet → `TERMINE` uniquement quand toutes les tâches du sujet sont `FAIT` **et** que l'administrateur confirme explicitement (pas de passage automatique).

## Contraintes générales

- TDD, réutilisation maximale des patterns établis (`Result<T,E>`, `updateXStatusIfCurrent`, garde `isActiveMember` dès le départ sur toute action d'écriture y compris responsable-only, horloge injectée partout de façon cohérente dès le premier passage — pas de régression des 2 classes de bugs déjà corrigées 2 fois chacune dans les tranches précédentes).
- Ne pas casser les 271 tests existants.
- Accessibilité : mêmes bases que les tranches précédentes, appliquées dès le départ (graphiques de résultats toujours accompagnés d'un équivalent texte/tableau — R-168 de interface-resultats.md ; mentions "Reformulé"/"Retiré"/"Verrouillé" lues comme texte).
- Commits séparés et logiques.

## Chemin de test pour l'évaluateur (navigateur réel)

1. Réutiliser un sujet en Débat (tranches 1/2a/3) avec quelques Arguments, une Question répondue, un Problème résolu, un Choix tranché.
2. Administrateur clôture le débat → vérifier que le compte rendu se génère avec les bonnes sections (reprenant les données réelles créées), sujet passe en Relecture.
3. Un membre signale un problème sur une section ; l'administrateur répond "Corrigé" ou "Non corrigé".
4. Administrateur ajoute une note signée, retire une ligne non protégée (vérifier le refus sur une section protégée), approuve et publie → sujet passe en Vote final.
5. Deux comptes votent (Pour/Contre, avec commentaire) ; vérifier résultats cachés, participation visible, vote modifiable.
6. Clôturer le vote (échéance ou manipulation directe comme pour les tranches précédentes) → vérifier le résultat affiché (verdict, barres avec nombres, quorum, évolution des avis si ≥5 personnes qualifiées, commentaires groupés par réponse), sujet `VALIDE`.
7. Administrateur désigne un responsable ; celui-ci accepte.
8. Responsable crée une tâche Lieu et une tâche Bénévoles (avec un créneau) ; un autre membre clique "Je peux aider" sur la tâche Lieu, responsable accepte → co-responsable ; un membre s'inscrit au créneau Bénévoles ; vérifier "Complet" une fois les places épuisées.
9. Toutes les tâches passées à "Fait", administrateur confirme → sujet `TERMINE`.
10. Vérifier les permissions négatives : un membre ne peut pas clôturer le débat, approuver le compte rendu, ni confirmer la fin du sujet ; seul le responsable désigné peut accepter/refuser sa désignation.
