# Evaluation tranche 14 (solidite) - iteration 002

Mode atteint : execution reelle (API sur 3201 et 3202, web SvelteKit dev sur 3200, Chrome headless pilote par CDP). Toutes les attaques ont ete rejouees sur des COPIES JETABLES (`laccord_copy_ev2a` = copie de laccord_dev, `laccord_copy_ev2b` = base reconstruite a l'etat d'avant tranche 14 avec 445 votes finaux anciens). Secrets de dev bidons et differents, adresses @example.test, MAIL_DRIVER=console. `api/.env` jamais lu ni affiche par moi, `laccord_dev` non modifiee, aucune requete vers la production, code applicatif non modifie.

## Verdict : PASS conditionnel - 88/100 (seuil 85), AUCUN bloquant

Les 2 bloquants de l'iteration 1 (longueur des enveloppes, force brute en parallele) sont corriges et ne se rejouent plus. Un nouveau defaut MAJEUR a ete trouve (commentaire NUL / substitut isole : scellement impossible, 500 permanent). Plusieurs cases des sections 1 et 2 ne sont pas pleines (voir ci-dessous) : la regle "aucune case non cochee" n'est donc pas strictement tenue ; je recommande de corriger le MAJEUR 1 avant de passer.

| Section | Pts | Obtenus |
|---|---|---|
| 1. Parcours et comportements | 35 | 32 |
| 2. Regles et cas limites | 25 | 23 |
| 3. Integrite des donnees | 15 | 13 |
| 4. Qualite technique et CI | 10 | 9 |
| 5. Accessibilite (mesuree cette fois dans Chrome) | 15 | 11 |
| **Total** | 100 | **88** |

## Grille case par case

Section 1
- [~] (7/8) Vote final secret : B1 corrige (voir plus bas). Avant cloture : aucune valeur ni marqueur "MARKEV2" dans aucune table, participations = (id, sujetId, userId, envelope), aucun horodatage ; apres scellement : 1 seul xmin pour tous les bulletins et pour toutes les participations (la jointure xmin donne 8x8 paires, aucune discrimination), ordre physique aleatoire (tau de Kendall moyen -0,063 +- 0,041 sur 40 scellements), enveloppes mises a NULL, copie d'enveloppe v0->v1, troncature, bit-flip, echange v0<->v5 : 503 SEALING_PENDING et RIEN d'ecrit (0 bulletin, 0 sceau, 8 enveloppes) ; backend tue (pg_terminate_backend) en plein scellement : rollback complet puis reprise (30 lectures simultanees : 30 x 200, 8 bulletins, 1 sceau, 1 xmin) ; relecture idempotente. Retrait de 1 : MAJEUR 1 (le scellement peut etre bloque par un seul votant).
- [~] (4/5) Regles du vote final : quorum, majorite, egalite -> prolongation, ownVote null apres scellement, commentaire nominatif/anonyme, 50 votes simultanes (50 lignes) et 50 modifications simultanees (1 ligne) OK. Retrait : MAJEUR 1 ; `ownPositionPercentage` supprime comme assume (ecart de produit a l'ancienne R-950, accepte).
- [x] (5/5) Migration : base reconstruite a l'etat d'avant tranche 14, 445 votes anciens (20 sujets en cours, 20 termines dont 1 avec un votant orphelin). Apres demarrage : 19 + 19 convertis/scelles ; resultat final : 20/20 sujets termines avec agregats identiques (pour/contre/abstention/participantCount, commentaires masques conserves), 19/19 sujets en cours avec participations = votes, `votes_finaux` = 0. Aucun vote perdu (le vote de l'orphelin est compte dans le sceau).
- [~] (5/6) Sessions : cookie vole refuse immediatement apres logout (401 sur /auth/me ET sur l'ouverture du flux), logout-all, revocation d'un appareil, expiration, SSE ferme (M2), anciens cookies convertis une seule fois (M3), rotation avec reponse perdue (M5), grace 7 jours depuis le deploiement (8 jours -> 401 clair), aucun jeton en clair. Retrait : MINEUR 4 (course sur la migration d'empreinte) et MINEUR 5.
- [x] (4/4) Force brute (B2) : voir plus bas, corrige.
- [x] (4/4) Moteur de livraison : suites vertes (1788 tests).
- [x] (3/3) Contrat OpenAPI : `ci.sh --fast` regenere et trouve le fichier identique ; ownPositionPercentage absent du contrat, du web et du mobile (seule trace : un test qui l'interdit).

Section 2
- [x] (6/6) FK : non rejoue en detail, la migration 20261026* et `prisma migrate diff` (vide) sont verifies sur copie.
- [x] (5/5) Index et plans : `explain-requetes.md` regenere (accueil sur `vote_final_participations`), index `notifications_userId_createdAt_id_idx` present et dans la doc ; plus aucun VACUUM dans le chemin de requete (seul reste un commentaire).
- [~] (5/6) Tests isoles : 3 executions consecutives vertes (1788/1788) SANS API, et 3/3 vertes AVEC une API de dev fraiche (10 connexions). MAIS avec une API de dev DEJA UTILISEE (pool grandi a 28 connexions), 3 executions sur 3 echouent (16, 13 puis 6 tests, "trop de clients") : la suite d'integration monte a 71 connexions sur `laccord_test` (pic mesure 108 sur max_connections=100). Voir MAJEUR 2.
- [x] (3/4) Dependances : non rejouees, exceptions consignees de l'iteration 1 (aucun changement).
- [x] (4/4) Secrets : aucune nouvelle variable.

Section 3
- [x] (5/5) Migrations : 20261026* appliquee sur une copie de l'etat actuel de laccord_dev (65 862 utilisateurs, 96 146 notifications, 17 508 sujets, 339 sceaux) apres avoir retire proprement ses objets de la copie : comptages ET empreintes md5 de users, sessions, sujets, notifications, vote_final_*, groups, memberships identiques avant/apres ; `app_settings.legacy_cookie_grace_start` pose ; `prisma migrate diff` : "No difference detected".
- [~] (4/5) Concurrence : 50 votes, 50 modifications, 30 lectures a la cloture, rotation (voir MINEUR 4), budget d'essais atomique. Retrait : MINEUR 4.
- [~] (4/5) Reprise apres crash : scellement OK, conversion fail-closed OK, tache pg-boss OK. Retrait : un scellement bloque par une donnee empoisonnee ne se reprend jamais (MAJEUR 1).

Section 4
- [x] (4/4) `scripts/ci.sh --fast` : exit 0 en 1 min ("CI rapide OK") : droits d'execution, typecheck, tests API (1788), openapi identique ; `git status` propre apres. Premier lancement en echec uniquement a cause de mon API de dev deja utilisee (MAJEUR 2).
- [x] (3/3) Suites : API 1788, web 309, composants 265, mobile 863 (`flutter analyze` : aucun probleme, via `.devdata/flutter`).
- [~] (2/3) Documentation : non relue en entier ; retrait pour la fragilite non corrigee des connexions (documentee, non resolue).

Section 5 (mesure dans Chrome, 320 / 375 / 640 (=200 %) / 1440 px)
- [~] (4/5) /parametres/appareils : aucun debordement horizontal a 320/375/640/1440, `<th scope>` sur les 8 en-tetes, legende de tableau, `role="status"` present, cibles >= 44 px, contrastes OK. Defauts : a 375 px les en-tetes "Derniere activite" / "Connecte depuis" et le bouton "Deconnecter" sont coupes en milieu de mot ("Dec / onne / cter", capture `ev2_appareils_375.png`) ; la confirmation au clavier n'a pas ete verifiee (mon test visait le bouton "Se deconnecter" de l'en-tete, pas celui de la ligne : NON VERIFIE).
- [~] (4/5) Vote final : pas de debordement, un h1, un `main`. La page "scellee" affiche le message honnete ; la page 503 n'a pas pu etre ouverte dans Chrome (redirection /bienvenue, utilisateur de la copie sans profil) : verifiee par tests de composants seulement.
- [~] (3/5) Cibles et contrastes : sur le vote ouvert, 3 boutons radio de 13x13 px (cibles < 44 px), l'avertissement "Attention : moins de 10 membres" a un contraste de 4,21:1 (< 4,5:1) ; liens du fil d'Ariane de 13 a 39 px de large (hauteur 44).

## B1 - Longueur des enveloppes : CORRIGE (rejoue)
- 11 votants (ASCII, accents, emoji x500, CJK x500, commentaire vide, aucun, 1000 "a", 1000 "e accent", 1000 U+0001, 1000 guillemets/antislash echappes, melange) sur sujets ANONYME et NOMINATIF : `octet_length` = `pg_column_size` = 10 975 pour TOUTES les enveloppes (avant cloture), meme apres modification (ASCII -> 300 CJK) ; taille de ligne identique (11 115 octets) ; apres scellement toutes NULL. 1001 caracteres -> 400 ; 501 emojis (1002 unites) -> 400, avant tout chiffrement.
- Sondages anonymes : 6 membres (1, 3, 10, 1, 2, 2 options cochees) : toutes 1418 octets ; 4 invites externes (1, 3, 10, 1 options) : toutes 1418.
- Ancien format (padding a 4096) : lisible (lecture, modification, scellement : bulletins corrects) ; une enveloppe ancienne non modifiee garde sa taille (5514/5518) jusqu'au scellement (MINEUR 3, uniquement des donnees de dev de l'iteration 1).
- Temps de reponse : POST vote sans commentaire mediane 15,84 ms, avec 1000 CJK 15,85 ms. Pas d'autre canal de taille observe (toast : 6 chunks identiques par enveloppe).

## B2 - Force brute en parallele : CORRIGE (rejoue)
- 30 essais paralleles dont le bon code depuis 1 IP : 1 x 200 + 3 INVALID_CODE + 26 TOO_MANY_ATTEMPTS ; au plus 5 comparaisons.
- 1500 essais (50 IP x 30) : 4 INVALID_CODE + 1496 TOO_MANY_ATTEMPTS, `auth_requests.attempts` = 5 (50 avant), vrai code jamais accepte.
- Budget par adresse et par heure (5 demandes successives, 12 essais paralleles chacune) : somme des essais = 10 puis plus aucune comparaison.
- Rafale sur 40 adresses x 30 essais (1200 requetes) : `attempts` <= 5 par adresse, 200 comparaisons au total.
- Sequentiel inchange : 1000 essais depuis 1 IP -> 4 INVALID, 26 TOO_MANY, 429 des l'essai 30 ; messages identiques compte connu/inconnu ; temps 3,77 vs 4,20 ms.
- Deni de service (assume) : 5 mauvais essais par un tiers invalident le code de la victime (le lien de l'e-mail reste utilisable), 10 echecs/heure/adresse bloquent la saisie.

## M1 - Conversion fail-closed : OK
Echec injecte par trigger sur une copie (un sujet en cours, un sujet termine) : demarrage de l'API journalise l'echec et continue ; `votes_finaux` garde 11 et 17 lignes ; echeance depassee : GET participation/resultats/vote -> 503 CONVERSION_PENDING (Retry-After 60), AUCUN sceau, aucun vote perdu. Trigger retire, SANS redemarrage : la tache planifiee a converti et scelle (votes_finaux = 0, sceau 3/4/4, 11 bulletins, 17 bulletins pour le sujet termine dont 1 commentaire masque). Un vote recent (CONTRE, ecrit pendant l'attente) n'a PAS ete ecrase par l'ancien vote POUR.

## M2 - SSE : OK
Fermeture mesuree : logout 7 ms, logout-all 9 ms, revocation d'un appareil 4 ms (l'autre flux reste ouvert), expiration ou revocation hors processus 24 s (battement de 25 s). Proxy web `/notifications/sse` : 8 / 25 / 27 ms. Cookie vole : 401 sur /auth/me et sur l'ouverture du flux.

## M3, M5 - Anciens cookies, rotation : OK
8 requetes paralleles avec le meme ancien cookie : 1 session LEGACY (2 Set-Cookie distincts, une seule session) ; 38 de plus : 1 seul cookie, l'autre appareil (Firefox) reste valide. Session LEGACY de 7,000 jours, non glissante (1,96 j restants apres usage d'une session ramenee a 2 j). 20 appareils (user-agents) differents : plafond atteint a 10 creations par minute et par personne (9 creees + 1 existante), 11 refus 401, la session d'un autre appareil n'est pas evincee. 14 comptes distincts : 14 sessions. Grace : 8 jours -> 401 "reconnectez-vous une fois" ; restauree ensuite. BFF : une seule conversion, un seul Set-Cookie, 8 pages paralleles = 1 session, cookie renouvele accepte. Rotation : reponse perdue, ancien jeton valable (200, pas de nouveau cookie < 10 min, re-emission apres 11 min), refuse apres 25 h.

## M6 - Enveloppe illisible : OK
503 SEALING_PENDING + Retry-After 60 sur resultats, participation et vote ; /sujets/{id}, /accueil, /notifications restent 200 ; rien d'ecrit ; correction de l'enveloppe -> reprise. Tache pg-boss : sujet echu scelle sans consultation.

## M7, M8, M9 - OK
M7 : champ absent partout, ownVote null apres scellement, message "Votre vote est secret : il n'est pas rappelé après la clôture". M8 : `api/_db.mjs` supprime ; `copy-dev-db.mjs` refuse tout nom hors `laccord_copy_<suffixe>` et tout hote non local ; `replay-migrations` exige `laccord_replay_*` ; `globalSetup` exige `_test` ; modes 100755 sur ci.sh, hook, scripts ; `.gitattributes` LF. M9 : voir section 2.

## BUGS PAR GRAVITE

### BLOQUANT : aucun.

### MAJEUR 1 - Un seul votant peut empecher definitivement le scellement (NUL ou substitut isole dans le commentaire)
Le commentaire est accepte au vote (200) mais sa copie dans `vote_final_ballots` echoue au scellement : Prisma "lone leading surrogate in hex escape" (substitut isole) ou rejet de U+0000 par Postgres. Reproduction (copie ev2a, 3 membres, API 3201) : POST /sujets/{id}/vote-final avec `{"valeur":"POUR","commentaire":"a\u0000b"}` (ou `"x\ud800y"`) -> 200 ; deux autres membres votent ; echeance passee ; GET .../vote-final/results -> 500 INTERNAL_ERROR, et encore 500 a chaque lecture (0 bulletin, 0 sceau, enveloppes en place). Un membre anonyme bloque donc le resultat de tout le groupe pour toujours et il ne peut pas etre identifie. Avant la tranche le defaut se limitait a un 500 pour le seul votant. Correctif : refuser a la validation (400) tout commentaire contenant U+0000 ou un substitut isole (`str.isWellFormed()`), et rendre le scellement tolerant (nettoyer la valeur a l'ouverture de l'enveloppe, ou isoler le bulletin en erreur sans bloquer les autres) ; test d'integration "commentaire hostile -> scellement possible".

### MAJEUR 2 - La suite d'integration echoue des qu'une API de dev a un pool grandi
`laccord_test` ouvre jusqu'a 71 connexions ; avec une API de dev utilisee (28 connexions) + 9 de fond, le pic atteint 108 > max_connections=100 : 16, 13 puis 6 tests en echec (prismaSessions, prismaSlice11Guards, prismaSlice4, prismaVoteFinalSecret...), 3 executions sur 3. Avec une API fraiche (10 connexions) : 3/3 vertes. Documente par le generateur mais non resolu ; contredit "plus d'echec intermittent ... avec une API de dev active". Correctif : borner la concurrence de vitest (`poolOptions.forks.maxForks` ou `fileParallelism` limite) ou `connection_limit` plus bas (4) dans `testDb.ts`, et baisser le pool de l'API de dev (`connection_limit` dans l'URL de dev).

### MINEUR 3 - Enveloppes de l'ancien format non reecrites : leur longueur (5514/5518) reste distincte jusqu'a la modification ou la cloture. Ne concerne que des donnees de dev de l'iteration 1 ; a ignorer si rien n'a ete deploye avec l'ancien format, sinon re-chiffrer a taille fixe au demarrage.

### MINEUR 4 - Course sur la migration de l'ancienne empreinte de session : 12 requetes paralleles sur une session creee avant le prefixe de domaine donnent des 401 transitoires (10/120 requetes, 2 sessions sur 10) : la requete perdante ne retrouve ni l'ancienne, ni la nouvelle empreinte. La session survit (les requetes suivantes passent). Reproduction : session inseree avec `HMAC(secret, jeton)` sans prefixe, 12 GET /auth/me en parallele. Correctif : en cas d'echec de `replaceTokenHash`, relire par la nouvelle empreinte avant de conclure UNKNOWN. Population limitee aux sessions de l'iteration 1.

### MINEUR 5 - Apres une re-emission de jeton (jeton precedent presente plus de 10 min apres la rotation), le jeton courant "jamais recu" T2 est invalide (401). Cas rare (cookie perime d'un autre onglet) ; documentation a preciser.

### MINEUR 6 - Mise en page de l'ecran "Mes appareils" a 375 px : mots coupes en plein milieu dans les en-tetes et dans le bouton "Deconnecter" (tableau trop etroit). Correctif : affichage en cartes empilees sous 480 px, ou `white-space: nowrap` sur le bouton et abreviation des dates.

### MINEUR 7 - Vote final ouvert : boutons radio de 13x13 px sans zone cliquable etendue, texte d'avertissement a 4,21:1.  Correctif : etiquette `<label>` de 44 px de haut englobant le radio ; assombrir la couleur (#a8650f -> environ #8f5400).

### Deja connus, inchanges
Deni de service residuel de la saisie du code (assume) ; compteurs par IP en memoire d'un seul processus ; alertes d'audit consignees ; flutter non rejoue en connexion reelle.

## Points non verifies
Confirmation au clavier de "Deconnecter" sur une ligne de l'ecran appareils ; page web 503 du vote final dans Chrome ; `scripts/ci.sh` complet (build web, rejeu des migrations, audit) non relance (seulement `--fast`, web 309 / composants 265 / mobile 863 lances separement) ; plafond du 15/11/2026 de la grace non simule (horloge) ; dependances non rejouees.

## Etat laisse
Voir le message final de l'evaluateur (serveurs arretes par PID, bases et fichiers temporaires supprimes).
