# Evaluation tranche 14 (solidite) - iteration 001 - RAPPORT FINAL

Mode atteint : execution reelle. API lancees par l'evaluateur (3201, 3202, 3203 avec horloge decalee, 3204 sur laccord_dev), Postgres de dev 5433, copies jetables de laccord_dev, secrets bidons differents, adresses @example.test, MAIL_DRIVER=console. Pas de navigateur : l'accessibilite est verifiee par tests de composants et lecture de code seulement (375 px / 200 % / contrastes NON mesures). `api/.env` jamais lu ni affiche, `laccord_dev` jamais reinitialisee ni modifiee, aucune requete vers la production, aucun code applicatif modifie.

## Verdict : FAIL - 77/100 (seuil 85) - 2 cases bloquantes (vote final secret, force brute)

| Section | Pts | Obtenus |
|---|---|---|
| 1. Parcours et comportements | 35 | 24 |
| 2. Regles et cas limites | 25 | 22 |
| 3. Integrite des donnees | 15 | 13 |
| 4. Qualite technique et CI | 10 | 9 |
| 5. Accessibilite (non verifiee au navigateur) | 15 | 9 |
| **Total** | 100 | **77** |

## Grille case par case

Section 1
- [ ] NON COCHEE (4/8) Vote final secret : jointures xmin/xmin+-1/ctid/ordre/timestamps/FK/sequences/pg_stat/logs/pgboss/WAL/pg_dump : aucune correlation. Copie, troncature, bit-flip, enveloppe d'un autre sujet, echange : refuses, rien d'ecrit. Crash pg_terminate_backend en plein scellement : rollback puis reprise. MAIS la longueur des enveloppes relie des votants a leurs bulletins (BLOQUANT 1).
- [x] (4/5) Regles du vote final : quorum, majorite, egalite -> prolongation -> egalite persistante, masquage, 403/401/409, projet clos, action attendue 1 -> 0, commentaires < 5 masques. Perdus : `ownVote`/`ownPositionPercentage` (R-950) toujours null apres cloture ; enveloppe illisible -> 500 generique pour tous.
- [x] (3/5) Migration : 20/20 votes termines scelles (agregats, commentaires, masques identiques), 20/20 en cours convertis, modification et scellement ensuite OK, redemarrage idempotent (md5 des bulletins identique). Retrait de 2 : si la conversion n'a pas tourne, un scellement a vide detruit des votes (MAJEUR 3).
- [x] (5/6) Sessions : revocation immediate, logout-all, rotation CAS, expiration glissante, grace et refus apres le 15/11 (horloge simulee), aucun jeton en clair. Retraits : SSE reste ouvert apres revocation, ancien cookie = une session par requete parallele (MAJEURS 4 et 5).
- [ ] NON COCHEE (1/4) Force brute : sequentiel et multi-IP sequentiel tenus, MAIS le budget d'essais se contourne en parallele (BLOQUANT 2).
- [x] (4/4) Moteur de livraison : claimAndDeliver/sweepEach utilises par annonces, evenements, sondages, acces exterieurs ; `emitGuarded` supprime ; 1738 tests API verts (idempotence, reprise, compteurs).
- [x] (3/3) Contrat : notifications `limit` 1..200 (201/0/-1/abc/offset<0 -> 400), `X-Total-Count` present, offset hors borne -> 200 vide, tout-lire en UNE requete (209 -> 0 non lues), conformite OpenAPI verte.

Section 2
- [x] (6/6) FK : 75 colonnes *UserId, seules sans FK = les 2 de `votes_finaux` (table gelee, justifie). 73 FK vers users, 70 validees, 3 NOT VALID (5 orphelins consignes, check-orphans le confirme). Aucune FK sans index de tete.
- [x] (4/5) Index/plans : EXPLAIN reproduit (`api/tools/explainHotQueries.ts`, 15 requetes, plans coherents). 4 tests "requetes constantes 1 vs 20 groupes" verts. Retrait : `doc/explain-requetes.md` committe est perime (mentionne `votes_finaux`, la requete utilise `vote_final_participations`).
- [x] (5/6) Tests isoles : 1738/1738 verts 3 fois de suite, la 3e avec une API active sur laccord_dev. Retrait : avec DEUX API de dev actives (~28 connexions chacune) sur max_connections=100, la suite echoue ("trop de clients", 54 echecs) : fragilite d'environnement.
- [x] (3/4) Dependances : `npm audit --audit-level=high` brut echoue (api : 5 high, 2 critical ; web idem) ; `scripts/audit-check.mjs` : 6 alertes toutes consignees, 0 non consignee, les 6 identifiants GHSA sont reels. Cinq sont des outils de dev/test ; zod (GHSA-mrhx-c7xc-m3w5) est dans le chemin d'execution, attenue par la borne de 256 Ko.
- [x] (4/4) Secrets : `env.ts` inchange, aucune nouvelle variable, `git grep` sans secret, aucun .env versionne.

Section 3
- [x] (5/5) Migrations rejouables : `scripts/replay-migrations.mjs` OK, "No difference detected" ; base reconstruite a l'etat d'avant tranche 14 puis migree : 0 perte d'agregats.
- [x] (4/5) Concurrence : 50 votes simultanes (50x200, 50 lignes), 50 modifications simultanees (1 ligne), 30 lectures simultanees a la cloture (1 sceau, 50 bulletins, 1 xmin). Retrait : budget d'essais non atomique, conversion d'ancien cookie non idempotente.
- [x] (4/5) Reprise apres crash : scellement OK (voir plus haut). Retrait : echec de conversion silencieux (MAJEUR 3).

Section 4
- [x] (4/4) `scripts/ci.sh --fast` OK ; complet OK de bout en bout (typecheck, API 1738, openapi identique, web 300, composants 265, svelte-check 0 erreur, build, rejeu + diff vide, audit, flutter analyze, flutter test 862). Sur une copie hors depot avec un test casse : s'arrete a "CI ECHEC a l etape : API : tests (base dediee laccord_test)", exit 1, etapes suivantes non lancees. Hook pre-push = `ci.sh --fast`, `core.hooksPath=.githooks`. `ci.yml` : YAML valide, jobs node + mobile, Postgres 16.
- [x] (3/3) Suites : API 1738, web 300, composants 265, mobile 862, typecheck propre.
- [x] (2/3) Documentation : retrait pour l'affirmation fausse sur la longueur constante (doc/vote-final-secret.md) et l'EXPLAIN perime.

Section 5 (non verifiable au navigateur)
- [x] (4/5) Ecran /parametres/appareils (code + tests de composants) : `<th scope="col">`/`scope="row"`, bouton "Deconnecter" a nom accessible, confirmation avec focus sur le titre, `role="status"`, `role="alert"`. 375 px, 200 % et contrastes non mesures.
- [x] (3/5) Vote final : pas de regression visible dans les tests ; non verifie visuellement.
- [x] (2/5) Cibles 44 px, contrastes, debordement 375 px, mobile a 200 % : non verifies.

## BUGS PAR GRAVITE

### BLOQUANT 1 - La longueur des enveloppes du vote final relie des votants a leur valeur
`api/src/domain/voteSecret.ts`, `encode()` : `json.padEnd(size, " ")` ou `size` est calcule en OCTETS (multiple de 4096) mais `padEnd` compte des unites UTF-16. Tout commentaire avec un accent, un emoji ou du CJK allonge l'enveloppe.
Reproduction (script lenleak, 6 votants, sujet ANONYME) : longueurs d'enveloppe lues en SQL AVANT la cloture, sans cle : alice 5514, erin 5514, bob 5515, frank 5515, dave 5519, carol 5524. Bulletins APRES le scellement, avec l'exces d'octets UTF-8 de chaque commentaire : "tres deçue, c'est évident é é é é" (exces 8, CONTRE), "naïve idée ☺" (exces 4, POUR), "café" et "ça" (exces 1, CONTRE), "ok" et vide (exces 0). Un lecteur qui a vu les deux etats (sauvegarde, replique, tuple mort, WAL) deduit : carol = CONTRE, dave = POUR, {bob, frank} = CONTRE, soit la valeur de 4 votants sur 6. Autres tailles mesurees : 1000 CJK -> 8180, 1000 U+0001 -> 10975, 500 emojis -> 6847 (base 5514). `doc/vote-final-secret.md` affirme le contraire.
Correctif : remplir en octets (Buffer) jusqu'a une taille fixe unique (ex. 8192) pour tout commentaire autorise, borner le JSON, tester avec des commentaires non ASCII. Le meme defaut est probable pour les sondages anonymes (tranches 11-12).

### BLOQUANT 2 - Le budget d'essais de code se contourne en parallele
`authService.verifyCode` lit le budget (somme des echecs), compare le code, puis incremente : verification et increment ne sont pas atomiques.
Reproduction (par.cjs, 50 adresses sources 127.0.7.x) :
- 1 adresse, 30 essais LANCES EN PARALLELE dont le vrai code : `{"200":1,"400:INVALID_CODE":4,"400:TOO_MANY_ATTEMPTS":25}` : le vrai code est ACCEPTE alors que la limite est de 5 essais par code.
- 1500 essais en parallele (50 IP x 30) : reponses 4 INVALID_CODE + 1496 TOO_MANY_ATTEMPTS, mais `auth_requests.attempts` = 50 : 50 comparaisons reelles au lieu de 5.
Seule la limite par IP (30 par 15 min) borne la salve : avec N adresses, N x 30 essais par code et 5 codes par heure. Les essais sequentiels sont bien tenus (1000 essais, vrai code en position 500 : jamais trouve, 429 des l'essai 30 ; 1500 essais sur 50 IP, vrai code en position 700 : jamais trouve).
Correctif : reserver l'essai AVANT la comparaison par `UPDATE auth_requests SET attempts = attempts + 1 WHERE id = $1 AND attempts < 5 RETURNING attempts` (et un compteur d'echecs par adresse atomique), comparer seulement si la ligne est retournee ; test de non-regression en parallele.

### MAJEUR 3 - Scellement a vide possible quand la conversion des anciens votes n'a pas tourne
`index.ts` avale l'echec de `convertLegacyVotes` (log seulement) et l'API demarre. Reproduction : 8 votes POUR laisses dans `votes_finaux` pour un sujet EN COURS a l'echeance passee ; lecture des resultats AVANT conversion -> sceau pose avec 0/0/0 et 0 participant, verdict REFUSE_AU_VOTE QUORUM_NON_ATTEINT ; au redemarrage suivant : "1 vote(s) termines scelles", `votes_finaux` vide, 0 bulletin, 8 participations, sujet REFUSE_AU_VOTE : les 8 votes sont perdus definitivement. Correctif : refuser de sceller (et de voter) tant que `votes_finaux` contient des lignes pour le sujet, et faire echouer le demarrage si la conversion echoue.

### MAJEUR 4 - Le flux SSE reste ouvert apres revocation de la session
`routes/realtime.ts` : `requireAuth` n'est evalue qu'a l'ouverture. Reproduction : flux ouvert, `POST /auth/logout` (200), cookie ensuite 401 sur /auth/me, mais le flux continue d'emettre `ping` a 25 s, 50 s, 75 s (et recevrait les evenements de l'utilisateur). Correctif : relier la connexion a l'identifiant de session, la fermer a la revocation ou revalider a chaque battement.

### MAJEUR 5 - Un ancien cookie cree une session par requete (y compris en parallele) et evince les vraies sessions
`authenticateLegacy` appelle `open()` a chaque presentation. Reproduction : 8 requetes paralleles avec le meme ancien cookie -> 8 x 200, 8 Set-Cookie differents, 8 sessions ; 25 requetes -> 20 actives ; 38 requetes paralleles supplementaires font evincer la session legitime d'un autre appareil (401). Le cookie rejoue (ou une page web qui lance plusieurs chargements en parallele) remplit "Mes appareils" de doublons. Correctif : conversion idempotente (une session par ancien cookie, par exemple cle sur l'utilisateur + fenetre courte), et ne jamais evincer une session plus recente que la conversion.

### MAJEUR 6 - `api/_db.mjs` est dangereux et ne devrait pas etre versionne
Fichier suivi par git (commit 2bb04ac) : `node _db.mjs drop <nom>` execute `DROP DATABASE ... WITH (FORCE)` sur toute base dont le nom matche `[a-z0-9_]+`, a part `laccord_dev` (par exemple `laccord`, la base de production, `laccord_test`, ou template1). Aucune garde de prefixe, contrairement a `scripts/copy-dev-db.mjs` (prefixe `laccord_copy_`). Correctif : supprimer du depot, ou exiger un prefixe jetable et refuser les noms de production.

### MINEUR
7. Enveloppe illisible : 500 "Une erreur est survenue" pour tous les membres (lecture ET vote bloques) sans alerte ; prevoir un message "scellement en attente" et une alerte administrateur.
8. Cloture paresseuse CONFIRMEE : aucune tache ne scelle. Echeance passee, 90 s sans acces, puis GET /accueil, /notifications, /projects/{id}, /sujets/{id} : toujours VOTE_FINAL, 3 enveloppes, 0 sceau ; seule la route `.../vote-final/results` (ou participation/vote) scelle. Les enveloppes restent exploitables avec la cle indefiniment. Ajouter un balayage pg-boss `sweep-vote-final`.
9. Evolution des avis : le sceau stocke qualifiedCount/avantPour/apresPour ; avec un seul votant non qualifie, `tally.pour - apresPourCount` devoile son vote (6 qualifies, pour = 5, apresPour = 4 : le 7e a vote POUR). Herite de R-930.
10. `ownVote` / `ownPositionPercentage` toujours null apres cloture : R-950 supprimee (assume dans la doc, mais ecart a "conserver toutes les regles").
11. `commentaire: null` rejete (400), il faut omettre le champ.
12. Plafond de 20 sessions et max_connections : chaque API de dev tient ~28 connexions Postgres ; deux API + les tests depassent 100.
13. Deni de service residuel : 5 mauvais essais invalident le code, 10 echecs/heure/adresse bloquent la saisie du code (le lien de l'e-mail reste utilisable) ; 5 request-code/heure/adresse peuvent aussi etre epuises par un tiers.
14. `doc/explain-requetes.md` perime (voir section 2).
15. `npm audit --audit-level=high` brut non propre (exceptions consignees OK).
16. Restes lisibles apres migration : heap de `votes_finaux` tronque a 0 octet, mais le WAL (`pg_wal`) garde les anciennes lignes userId+valeur jusqu'a recyclage, et les sauvegardes d'avant deploiement aussi (documente).

## Points demandes par le coordinateur
- Budget d'essais en parallele : CONTOURNE (BLOQUANT 2).
- SSE apres revocation : reste ouvert (MAJEUR 4).
- Ancien cookie = une session par requete parallele : OUI (MAJEUR 5).
- Enveloppe illisible : 500 generique (MINEUR 7), rien n'est ecrit.
- Conversion silencieuse / scellement a vide : OUI (MAJEUR 3).
- api/_db.mjs : dangereux (MAJEUR 6).

## Ce qui est solide (preuves ci-dessus)
Secret hors longueur (xmin unique, ordre physique aleatoire : tau de Kendall -0,016 sur 40 scellements, aucun marqueur dans heap/WAL/dump/logs/pgboss), crash en plein scellement, concurrence des votes, migration des donnees, sessions (revocation immediate, rotation CAS a 12 requetes concurrentes, expiration, grace/refus apres le 15/11, aucun jeton en clair), integrite referentielle, rejeu des migrations, CI complete verte, 3 executions API vertes avec API de dev active.

## Etat laisse
- Serveurs : tous arretes par PID (3201, 3202, 3203, 3204 ; aucun processus d'un tiers touche). Aucun port 3201-3204 en ecoute.
- Bases : `laccord_copy_eval1` et `laccord_copy_eval3` supprimees ; il reste `laccord_dev` (intacte) et `laccord_test` (recreee par la CI). Bases de rejeu et d'EXPLAIN supprimees par leurs scripts.
- Fichiers : repertoire temporaire de l'evaluateur `...\scratchpad\repocopy2` (copie du depot avec un test casse, 3 jonctions vers node_modules : ne pas supprimer recursivement sans retirer d'abord les jonctions) et scripts/journaux dans `...\scratchpad`. Depot de travail : seul ce rapport est modifie (`git status`).
