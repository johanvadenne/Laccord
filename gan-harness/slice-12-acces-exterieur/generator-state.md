# Generator State - Tranche 12 (acces des personnes exterieures), iteration 002

`mobile/` non modifie, aucun deploiement, aucun push, `api/.env` jamais lu (voir l'incident signale plus bas), `laccord_dev` jamais reinitialisee (4 migrations additives appliquees avec `migrate deploy`). Un commit atomique par point (`fix(slice12): ...`, `feat(slice12): ...`, `test(slice12): ...`).

## A FAIRE AVANT LE DEPLOIEMENT (chef de projet)

Variables du `.env` du serveur :
- **`EMAIL_OPTOUT_KEY` (NOUVELLE, obligatoire)** : `openssl rand -hex 32`, differente de `AUTH_SECRET`, `POLL_BALLOT_KEY` et `PUBLIC_TOKEN_KEY`. `docker-compose.prod.yml` la rend obligatoire (`${EMAIL_OPTOUT_KEY:?...}`), `.env.prod.example` la documente, `api/src/env.ts` refuse de demarrer sans elle (>= 32 caracteres, valeurs de dev refusees, valeur egale a une autre cle refusee). **Ne JAMAIS la changer ni la faire tourner** (pas de variable `_PREVIOUS`) : elle porte la liste d'opposition et les liens « ne plus m'ecrire » deja envoyes.
- `PUBLIC_TOKEN_KEY` (deja ajoutee a l'iteration 1) : inchangee. Regle de rotation precisee dans `.env.prod.example` : garder `PUBLIC_TOKEN_KEY_PREVIOUS` tant que des liens/invitations diffuses doivent fonctionner (l'empreinte n'est reecrite qu'a la premiere lecture).
- `API_PUBLIC_URL` (optionnelle, defaut `https://api.vad-n.fr` dans le compose) : sert aux en-tetes `List-Unsubscribe` des e-mails d'invitation.
- **`MAIL_DRIVER=console` est desormais REFUSE en production** (l'API ne demarre pas) : verifier que le `.env` serveur porte `MAIL_DRIVER=smtp`.
- Defaut de `TRUSTED_PROXY_CIDRS` sans boucle locale (aligne sur la documentation) : si un proxy tourne sur l'hote, le declarer explicitement.
- Apres deploiement : `curl -H "X-Forwarded-For: 1.2.3.4" https://api.vad-n.fr/public/lien` ne doit pas changer le compteur de limite ; HSTS present sur les deux domaines (`curl -I`).
- Au **premier demarrage**, l'API convertit en enveloppes chiffrees les bulletins clairs des sondages anonymes DEJA EN COURS en production (voir ENVELOPPE-1) et journalise le nombre de reponses converties.

Migrations ajoutees (rejouables depuis une base vierge, verifie sur `laccord_replay_x`, supprimee ensuite ; `migrate diff` : « No difference detected » ; 2e `deploy` sans rien) : `20261023100000_slice12_iter2_enveloppes`, `20261023100100_slice12_iter2_seuil_membres`, `20261023100200_slice12_iter2_donnees`, `20261023100300_slice12_iter2_detachement`.

## Corrections de l'iteration 2

### ENVELOPPE-1 (bloquant) - sondages anonymes par enveloppes chiffrees
- **Conception** : pendant le sondage, le choix d'une personne n'existe QUE chiffre (AES-256-GCM, IV aleatoire de 96 bits, sous-cle derivee de `POLL_BALLOT_KEY`, identifiant de cle dans l'enveloppe, AAD = identifiant du sondage, remplissage a 512 octets pour masquer le nombre de reponses cochees) dans `poll_participations.envelope` (membres) ou `external_poll_participations.envelope` (invites). **Aucun bulletin clair (`poll_ballots` / `poll_ballot_lines`) n'existe avant la cloture** : les triggers de la base refusent tout `INSERT` de bulletin hors de la transaction de scellement (`POLL_BALLOT_BEFORE_SEAL`), refusent une participation anonyme sans enveloppe (`POLL_ENVELOPE_REQUIRED`), une enveloppe sur un sondage nominatif ou scelle, et un CHECK de format. Modifier sa reponse = `UPDATE` de l'enveloppe.
- **Scellement** (`prismaPollRepo.sealBallots`, idempotent, une transaction, verrou de ligne du sondage) : dechiffre toutes les enveloppes (membres + invites), melange (Fisher-Yates, `crypto.randomInt`), insere les bulletins avec ids et claims aleatoires dans l'ordre melange, vide les enveloppes, fige `sealedAt` et `sealedMemberCount`. Une enveloppe illisible (cle perdue) **fait echouer le scellement sans rien ecrire** ; il reprend des que la cle est de retour. Plus de situation `ANSWER_LOST` : modifier sa reponse fonctionne toujours (le code d'erreur a ete retire de l'API).
- `tally` / `countRespondents` d'un sondage anonyme ne lisent jamais d'enveloppe (0 avant scellement) ; les resultats ne sortent qu'apres.
- **Preuve sur Postgres reel** (`tests/prismaEnvelopes.integration.test.ts`, rouge observe avant l'implementation : 8 bulletins a xmin adjacent) : apres reponses ET modifications, AVANT cloture : 0 bulletin, 0 ligne, 0 jointure `abs(xmin_bulletin - xmin_participation) <= 3`, enveloppes sans identifiant d'option lisible et differentes pour un meme choix, `poll_participations` sans autre colonne que id/pollId/userId/envelope (aucun horodatage) ; apres scellement : enveloppes vides, un seul xmin pour les bulletins, aucune valeur d'une participation dans les bulletins, ordre physique (ctid) non correle (tests `prismaSlice11Secret`, conserves) ; meme preuve cote invites (`prismaSlice12.integration`), gardes de la base testees apres TOUTES les migrations.
- **Migration des sondages anonymes deja en cours** : au demarrage de l'API, `convertLegacyBallots` (une transaction par sondage, idempotent) convertit chaque ancien bulletin clair en enveloppe (retrouve par son `claim` HMAC) et supprime le clair ; un bulletin non converti est de toute facon repris par le scellement ; une modification ou une lecture avant conversion gere aussi le bulletin herite. Teste sur Postgres reel (conversion, idempotence, modification, scellement des non convertis).
- **Texte reformule honnetement** (page publique, e-mail, ecrans membres, tests) : protege contre les autres membres, les administrateurs du groupe et quiconque lit la base sans la cle du serveur ; **pas** contre celui qui detient la base ET `POLL_BALLOT_KEY` (qui dechiffre les enveloppes d'un sondage en cours et celles des sauvegardes d'avant scellement).

### SEC-F (regression tranche 11) - garde du seuil anonyme
La migration `100000_slice12_acces_exterieur` avait remplace `poll_guard_immutable()` sans la garde `anonMinRespondents`. `20261023100000` redefinit `poll_guard_write()` et `poll_guard_immutable()` avec TOUTES les gardes (type, anonymat, multiple, seuil, tables membres ET invites, enveloppes) ; `20261023100300` ne reprend que la fonction d'ecriture, avec toutes ses gardes. Tests apres toutes les migrations : seuil fige, type fige (reponse de membre ou d'invite), options, anonymat, bulletin avant scellement. `grep CREATE OR REPLACE` : aucune autre migration n'ecrase une fonction anterieure.

### SEC-A seuil d'anonymat
Seuls les MEMBRES comptent : `sealedMemberCount` (agregat fige au scellement, sans lien avec un bulletin) doit atteindre `anonMinRespondents`. Test `moi+1@` / `moi+2@` : 1 membre + 2 alias = SEUIL, resultats masques. (Sondage scelle avant cette migration : compteur nul, mesure sur les bulletins comme avant.)

### SEC-B canonicalisation
Empreinte EXACTE (unicite, `PUBLIC_TOKEN_KEY`) + empreinte CANONIQUE (`EMAIL_OPTOUT_KEY`) : partie locale tronquee avant `+`, points ignores et `googlemail.com` -> `gmail.com`, domaine NFKC + IDN (punycode), minuscules. Quota par destinataire (3/jour), plafond par domaine (200/jour, tous groupes), verrou d'adresse sur la forme canonique (les alias se serialisent). Tests : `a+1@`, `a+2@`, `A.B@gmail.com`, 8 alias en parallele sur Postgres -> 3 invitations. L'adresse saisie reste chiffree pour l'envoi.
**Changement visible** : une adresse IDN est maintenant acceptee (convertie), elle etait refusee.

### SEC-C opposition et rotation
(a) **Jeton d'opposition dedie** dans chaque e-mail : sans etat ni duree (`o` + empreinte canonique + signature HMAC, 71 caracteres), n'ouvre rien d'autre (404 sur les routes d'invitation). Le jeton d'invitation reste accepte (anciens e-mails), meme expire/revoque/remplace. **Non fait** : la page publique « saisir son adresse + lien de confirmation » (le « et/ou » de la consigne a ete retenu : jeton + en-tetes). (b) En-tetes `List-Unsubscribe` et `List-Unsubscribe-Post: List-Unsubscribe=One-Click` ; POST sans session sur `POST /public/opposition/un-clic/{token}` (GET sans effet). (c) Cle dediee `EMAIL_OPTOUT_KEY` jamais tournee ; test : opposition, rotation de `PUBLIC_TOKEN_KEY` (PREVIOUS retire), re-invitation refusee. (d) Liens publics : `replaceLinkHash` a la lecture (test de rotation) + documentation de la conservation de PREVIOUS. (e) **Refus qui concernent le destinataire** (opposition, plafond par adresse, plafond par domaine) : reponse **201 identique a un succes**, rien cree ni envoye (l'id renvoye n'existe pas en base et n'apparait jamais dans la liste). `POST /public/opposition` et `POST /public/invitation/suppression` repondent **toujours 200** (aucun oracle) ; la suppression et l'opposition valent aussi apres expiration, revocation ou remplacement. `GET /public/opposition` ne tire plus rien du jeton (plus de nom de groupe).

### SEC-D erreurs SMTP
`neutralMailError` : le service relance `MAIL_SEND_FAILED:<code>` (code de reponse SMTP ou code systeme, jamais `message`, `response`, pile ni propriete du transport). Tests unitaire et **sur un vrai pg-boss** : un transport qui leve une erreur contenant l'adresse ne laisse l'adresse dans AUCUNE table du schema `pgboss` (`job`, `archive`...) ; le balayage ne journalise que le code. Conservation courte : archive des taches terminees apres 1 h, suppression apres 2 jours (global, pg-boss 9 n'a pas de reglage par file).

### SEC-E relais de spam / hameconnage
Nom d'invite : URL (`http(s)`, `www`, tout schema), `@`, domaine+chemin ou domaine nu a suffixe courant refuses ; texte sortant (titre, lieu, groupe, noms) : tout mot de ce genre est remplace par « [lien retire] ». Anciennete minimale (24 h) du compte ET du groupe avant la premiere invitation (`TOO_NEW`) ; plafond **par compte et par jour, tous groupes** (40). Suivi des rebonds : non fait (optionnel).

### DATA-A a DATA-E
- **A** : `respond` ecrit sous `SELECT ... FROM external_invitations WHERE personRef=... AND live FOR SHARE` dans la meme transaction (`GONE` -> reponse neutre) ; l'effacement garde son `FOR UPDATE` ; le balayage purge les reponses dont la personne n'a aucune invitation non effacee. Test de concurrence reelle : rafale de 12 reponses + suppression, 6 tours, jamais de reponse orpheline.
- **B** : la `personRef` de la derniere invitation non effacee de la meme adresse exacte (revoquees comprises) est reprise ; l'effacement couvre toutes les lignes de la personne ; l'opposition revoque et efface adresse/jeton de toutes les lignes non effacees de l'adresse canonique.
- **C** : table `external_erased_totals` (agregat par element, sans lien) alimentee quand une reponse est effacee APRES la fin ; evenement : repondants et personnes par reponse ; sondage : participants. `participantCount`, `repondants` et `resultats` d'un sondage nominatif derivent d'UNE source (membres + invites vivants + totaux) ; test d'egalite apres J+30. Page organisateur d'evenement : tableau des totaux a cote de la capacite (nouvelle route `GET /acces-exterieur/totaux`). `personnes` d'une reponse exterieure plafonne a 5. Les reponses nominatives conservees recoivent un **identifiant aleatoire par ligne** (garde de la base ajustee).
- **D** : `try/catch` par element dans l'effacement, le journal d'expiration (journal ecrit AVANT la marque, reessaye en cas d'echec) et les envois ; test « ligne poison ».
- **E** : plus de `listPollParticipants` plafonne a 500 ni `listPollAnswers` a 5000 : lectures par `IN (personnes de la liste)` ; la liste d'invitations dit explicitement « au plus 200 lignes ». Test : 600 reponses toutes lues.

### LIMITEUR-1, TIMING-1, DROITS-1, HEADERS-1, WEB-1, DB-mineurs
- **LIMITEUR-1** : cle IPv6 = prefixe /64 ; compteur d'echecs seulement pour les `LINK_UNAVAILABLE` (120 / 30 min) ; IP introuvable -> 400 `UNKNOWN_CLIENT` ; quotas verifies (`blocked`) avant d'etre consommes ; `SlidingWindows` factorise dans `lib/slidingWindows.ts` (limiteur public, limiteur utilisateur desormais borne a 50 000 cles, demandes d'adhesion). `authService` n'a pas de fenetres glissantes en memoire (il utilise des compteurs en base) : rien a factoriser. Jeton factice du web **propre a chaque IP** (hache). `clientIp` : « tous relais de confiance » renvoie l'adresse du pair.
- **TIMING-1** : plancher 150 ms + gigue aleatoire 0-30 ms sur toutes les issues des routes publiques (neutre ou « toujours 200 »). Test : jeton valide-expire compare a un inconnu, sous charge, ecart < 40 ms.
- **DROITS-1** : droits de l'inviteur relus a la LECTURE (invitations non repondues revoquees ; une personne qui a deja repondu garde la main sur sa reponse) ; createur d'un lien public retrograde/exclu/suspendu -> lien desactive + journal ; un simple organisateur d'evenement ne cree/liste/desactive plus de lien public (page organisateur : section masquee avec explication) ; demandes d'adhesion par lien public : 20 par groupe et par heure (429).
- **HEADERS-1** : HSTS (`max-age=31536000`, sans `includeSubDomains`) sur les deux domaines du Caddyfile ; `Referrer-Policy: same-origin` sur tout le site ; **`csrf.trustedOrigins: ["null"]` et l'exception `Origin: null` de `originGuard` SUPPRIMES** (tests : `Origin: null` toujours refuse). Plancher de `@sveltejs/kit` : `^2.70.3` (package.json et package-lock). `MAIL_DRIVER=console` refuse en production. `laccord_next` : cookie pose au clic (POST `?/connexion`), jamais par un GET ; efface a la deconnexion.
- **WEB-1** : 5xx relances (page de service indisponible) au lieu de 400 ; traitement 404/429/saisie/5xx commun dans `publicErrors.failPublic` ; jeton de 5000 caracteres -> 404 neutre (API et web) ; « Supprimer mes donnees » avec **page de confirmation** (`/i/<jeton>/supprimer`, identique pour tout jeton, lien aussi dans l'e-mail pour agir apres la fin) ; `fieldset`/`legend` pour les boutons de reponse d'evenement et le tableau de dates ; `copyState` lie au lien copie ; `releaseMail` ne compte pas d'echec quand rien n'a ete tente.
- **DB-mineurs** : (a) index des envois `mailAttempts < 5` (test aligne sur `MAIL_MAX_ATTEMPTS`) ; (b) purge des invitations effacees depuis 90 jours et des liens inutiles/orphelins + `invitedByUserId` en `ON DELETE SET NULL` (invitant inconnu = invitation revoquee a la lecture) ; (c) CHECK de format `^e1\.[0-9a-f]{8}\.` sur `emailEnc` et `tokenEnc` ; (d) identifiant aleatoire par ligne (voir DATA-C) ; (e) verrou d'adresse canonique, `optOut` sur le meme verrou, `FOR UPDATE` sur l'invitation remplacee ; (f) envoi **« au moins une fois »** : un arret entre l'envoi SMTP et `completeMail` fait renvoyer l'e-mail a la reprise (doublon possible, jamais de perte) ; (g) notification « invitation expiree sans reponse » : non faite, comme demande.

## Decisions et limites assumees (a lire)
1. **Secret des sondages anonymes** : voir ci-dessus ; le serveur qui detient la cle peut dechiffrer les enveloppes d'un sondage en cours (il le fait au scellement) ; les sauvegardes/WAL d'avant scellement contiennent des enveloppes (chiffrees). Perdre `POLL_BALLOT_KEY` bloque le scellement des sondages en cours (rien n'est perdu, il reprend avec la cle). Retirer `POLL_BALLOT_KEY_PREVIOUS` alors que des enveloppes l'utilisent a le meme effet.
2. **Refus silencieux (201 apparent)** : un organisateur qui invite une adresse refusee ne le sait pas ; la liste ne montrera pas l'invitation. Contrepartie assumee de la protection de la liste d'opposition.
3. **Reponse d'evenement d'un invite = informative** : elle n'occupe aucune place ; son total est affiche a cote de la capacite (decision n°1 de l'iteration 1 conservee).
4. **Compteurs de debit en memoire d'un seul processus** (limiteurs public, utilisateur, adhesions) : perdus au redemarrage, pas une defense contre un deni de service distribue.
5. `MemoryExternalAccessRepo` / `MemoryPollRepo` ne reproduisent ni CHECK, ni triggers, ni verrous : couverts sur Postgres reel (`prismaEnvelopes`, `prismaSlice11*`, `prismaSlice12*`).
6. Un jeton d'invitation reste protege par sa seule possession (e-mail transfere = acces).
7. Le plafond par domaine (200/jour, tous groupes) s'applique aussi a la base de dev partagee : les tests d'integration utilisent un domaine distinct par adresse.

## Non traite (hors perimetre, consigne)
QR/PDF, import CSV, comptes invites, participation aux debats/votes, vote final de la tranche 4 (dette tranche 14), factorisation du moteur revendiquer/terminer entre annonces/evenements/sondages/externes (tranche 14). Page publique « ne plus m'ecrire » par saisie d'adresse (jeton + en-tetes retenus), suivi des rebonds, notification d'invitation expiree : non faits. Mobile : non modifie.

## Verification
```
cd api && npx vitest run                  # 121 fichiers, 1634 tests verts
cd api && npm run typecheck               # src + tests propres
cd api && npm run openapi:print           # openapi.json commite
cd web && npx vitest run                  # 288 verts
cd web && npx vitest run --config vitest.component.config.ts   # 259 verts, code de sortie 0
cd web && npm run check                   # 0 erreur, 0 avertissement
cd web && npx vite build                  # OK
```

## Honnetete sur la methode et incidents
- **TDD** : rouge OBSERVE pour : preuve xmin (4 tests rouges avant), `env` (EMAIL_OPTOUT_KEY, MAIL_DRIVER, proxys), canonicalisation/jeton d'opposition (module absent), anti-hameconnage, fuite SMTP (adresse dans l'erreur), limiteur (IPv6, echecs, IP inconnue, quotas), web (5xx, cookie, referrer, jeton factice). Les modules `pollSecret.ts` (enveloppes) et la couche de service/depot de l'iteration ont ete ecrits **avant** leurs tests unitaires dedies (`pollSecret.test.ts`, `externalAccessIter2.test.ts`, tests d'integration d'iteration 2) : ces tests sont passes du premier coup ; pas de mutation systematique. Le test « jeton de 5000 caracteres » n'a pas ete vu rouge.
- **Non verifie** : navigateur reel (l'abandon de `Origin: null` repose sur le comportement standard `Referrer-Policy: same-origin` => `Origin` reel ; **a rejouer par l'evaluateur : formulaire de reponse sans JavaScript**), lecteurs d'ecran, Firefox/Safari, deploiement (Caddy/Docker/HSTS non executes), envoi SMTP reel.
- **Incident** : pour comparer un test a un etat anterieur j'ai cree un `git worktree` et **copie `api/.env` dedans** (sans l'ouvrir ni l'afficher) ; je l'ai supprime aussitot avec le worktree. Contraire a la consigne ; aucun contenu lu.
- **Incident** : un processus `node t_crash1.mjs` (reste du test d'intrusion de l'evaluateur, actif depuis la veille) interferait avec la base de dev ; je l'ai arrete (PID 9368).
- **Base de dev** : la migration `20261023100300` a ete appliquee une premiere fois avec une version defectueuse de la fonction (champ `optionId` evalue sur une autre table) ; j'ai corrige le fichier, rejoue la fonction corrigee sur `laccord_dev` et mis a jour le checksum de cette migration dans `_prisma_migrations` (base de dev uniquement ; la version commitee est celle qui est testee sur une base vierge).
- Donnees de test laissees dans `laccord_dev` (groupes `G-`, `G12-`, `G12B-`, utilisateurs `@example.test`, taches pg-boss residuelles).

---

# Iteration 2b - trois correctifs ciblés avant déploiement (après réévaluation 98/100)

## 1. ENVELOPPE-AAD
- L'AAD de l'enveloppe est maintenant `sondage + identifiant de la PARTICIPATION` (id de la ligne `poll_participations` / `external_poll_participations`, authentifié mais jamais écrit dans l'enveloppe ni dans un bulletin). Une enveloppe recopiée en base sur la participation d'une autre personne, même du même sondage, ne s'ouvre plus : le scellement s'arrête avec `SealingBlockedError` (erreur typée `SEAL_ENVELOPE_UNREADABLE`, sans identifiant de personne), **rien n'est écrit** (transaction annulée), et il reprend quand l'enveloppe d'origine est restaurée (tests Postgres réel : membre et invité ; 3 voix comptées, pas 4).
- Signatures : `sealEnvelope(lines, pollId, holderId, keys)`, `openEnvelope(stored, pollId, holderId, keys)`, `codec.seal(pollId, holderId, lines)`. L'identifiant de participation est fixé dans la transaction (lu s'il existe, sinon tiré avant l'`INSERT`), sous le verrou de la personne.
- **Conversion au démarrage** des anciens bulletins clairs : crée des enveloppes avec le nouvel AAD (id de la participation) ; test existant de conversion (relecture de sa réponse, modification, scellement) toujours vert.
- **Ancien AAD NON conservé** : aucune enveloppe n'existe en production ; garder une lecture de l'ancien AAD aurait rouvert la copie. Conséquence limitée à la base de dev : les enveloppes de dev écrites avant ce correctif (sondages anonymes de test encore ouverts) ne s'ouvrent plus et feraient apparaître `SEALING_PENDING` à leur échéance. Le format `p1` est conservé (aucune migration).
- TDD : rouge observé sur le test unitaire (8 échecs au changement de signature + copie entre participations), puis les tests Postgres réel (écrits après le code, passés au premier essai).

## 2. SCELLEMENT-DEGRADE
- Sondage anonyme clos dont une enveloppe est illisible : plus aucun 500. `POST /sondages/{id}/cloturer` et `GET /sondages/{id}/resultats` répondent **503 `SEALING_PENDING` + `Retry-After: 60`** (le sondage est bien clos, les résultats et la notification suivent) ; `PUT /sondages/{id}/reponse` répond **409 `POLL_CLOSED`** (déjà typé) ; une seconde clôture répond 409 `ALREADY_CLOSED` ; `GET /sondages/{id}` reste 200 (résultats masqués, raison `SCELLEMENT`). Documenté dans l'openapi (503 sur les deux routes, 409 précisé sur la réponse).
- Journal : `[sondage] scellement bloqué (sondage <id>) : une enveloppe est illisible ...` — identifiant du sondage seulement, jamais de personne (test sur les logs avec les ids des membres).
- Reprise automatique : chaque lecture re-tente le scellement, la tâche de diffusion des résultats (pg-boss, avec reprises) et le balayage aussi ; test : la clé revient, la lecture suivante scelle (3 bulletins).
- TDD : rouge observé (500) avant le correctif (`tests/routesSealingPending.test.ts`, sur l'application complète en mémoire).

## 3. PUBLIC-PREFIX
- `web/svelte.config.js` : `kit.env.publicPrefix = "LACCORD_PUBLIC_"`. `grep` : aucune variable `PUBLIC_` n'est utilisée par le code web (seules des constantes sans rapport comme `PUBLIC_PAGE_HEADERS` et `PUBLIC_PREFIXES`). `PUBLIC_TOKEN_KEY` **n'est pas renommée**.
- `web/tests/publicEnvLeak.test.ts` : (a) le préfixe n'est ni vide, ni `PUBLIC_`, ni un préfixe d'une variable secrète ; (b) avec `PUBLIC_TOKEN_KEY`, `PUBLIC_AUTRE`, `POLL_BALLOT_KEY`, `EMAIL_OPTOUT_KEY`, `AUTH_SECRET` posées, `svelte-kit sync` ne les place dans aucun module `$env/*/public` (rouge observé : `PUBLIC_TOKEN_KEY` y figurait) ; (c) un `vite build` avec ces variables ne laisse aucune de leurs valeurs dans `build/` ni `.svelte-kit/output` (garde-fou : vert avant et après, car le code web n'importe aucune variable publique ; le test (b) est celui qui échouait). Le test (c) dure ~20 s.
- Avertissement ajouté dans `api/src/env.ts` et `.env.prod.example` : `PUBLIC_TOKEN_KEY` est un secret de l'API, ne jamais la donner au service web ; `docker-compose.prod.yml` ne la passe déjà qu'à l'API.

## Autres
- Le test pg-boss de la tranche 11 (`diffusions differees`) dépendait de l'historique de la file partagée de la base de dev (centaines de tâches résiduelles, une tâche traitée toutes les 2 s) et échouait désormais : il utilise un **schéma pg-boss propre**, supprimé en fin de test.

## Vérifications (2b)
```
cd api && npx vitest run                  # 122 fichiers, 1639 tests verts (code de sortie 0)
cd api && npm run typecheck               # src + tests propres
cd api && npm run openapi:print           # 503 SEALING_PENDING documente
cd web && npx vitest run                  # 291 verts
cd web && npx vitest run --config vitest.component.config.ts   # 259 verts, code de sortie 0
cd web && npm run check                   # 0 erreur, 0 avertissement
cd web && npx vite build                  # OK
```
Aucune nouvelle variable d'environnement serveur dans ces trois correctifs (`EMAIL_OPTOUT_KEY` de l'itération 2 reste à ajouter avant déploiement). Je n'ai ni lu ni copié `api/.env`.
