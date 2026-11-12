# Generator State - Tranche 11 (sondages rapides), iteration 002

Iteration 1 : 89/100, VERDICT ECHEC (secret anonyme rompu par `xmin`). Cette iteration corrige les constats de l'evaluateur et des trois revues. `mobile/` non modifie, aucun deploiement, aucun push, `api/.env` jamais lu, `laccord_dev` jamais reinitialisee (5 migrations additives appliquees avec `migrate deploy`). Un commit par point (`fix(slice11): ...`).

## Corrections (par priorite)

### SECRET-1 : lecture SQL (xmin / ctid)
- **Defense 1** : le bulletin et la participation sont ecrits dans **deux transactions distinctes** (`saveAnswer`, bulletin d'abord) : plus jamais le meme `xmin`. Un bulletin sans participation (arret entre les deux) est repris a la reponse suivante (aucun `ANSWER_LOST` bloquant) ; il est compte comme reponse valide (on ne peut pas distinguer un arret d'un compte supprime sans lien vers la personne). Pas de balayage de nettoyage : impossible sans cle vers la personne.
- **Defense 2** : a la cloture (et a l'echeance, dans l'etape « resultats » du notifier, et en lecture paresseuse), `sealBallots` reecrit **tous** les bulletins et lignes dans **une seule transaction** : nouveaux ids aleatoires, `claim` remplace par une valeur aleatoire (le lien HMAC disparait aussi), ordre d'insertion aleatoire (`ORDER BY random()`), anciens supprimes, `sealedAt` pose, puis `VACUUM` best-effort des deux tables. Idempotent, sous verrou de ligne. **Les resultats anonymes ne sont publies ni notifies qu'apres scellement** (`resultsAccess` : raison `SCELLEMENT`).
- **Preuve** : `prismaSlice11Secret.integration.test.ts` (Postgres reel) tente la jointure `xmin = xmin` (participation / bulletin / lignes) apres reponses ET modifications : 0 ligne ; apres scellement : un seul `xmin` pour tous les bulletins et lignes, distinct de celui des participations ; correlation de Spearman entre ordre physique (`ctid`) et ordre des reponses / des modifications < 0,75 (30 personnes, contenu identifiant l'auteur dans le test). Mutation verifiee : sans le melange, la correlation vaut 0,94 et le test echoue.
- **(d)** cle de verrou des reponses anonymes = hash du `claim` (HMAC), jamais l'id de la personne (test : un verrou pose sur l'ancienne cle `pollId:userId` ne bloque plus). Aucun log applicatif ne contient userId + choix (seuls les ids de sondage sont journalises ; Prisma ne journalise pas les requetes en production).
- **(e)** texte reformule (formulaire, page de reponse, bloc « secret » des resultats) : « protege des autres membres et des administrateurs du groupe, pas d'un acces direct a la base du serveur » ; phrase dupliquee supprimee de la page anonyme ; commentaires de `prismaPollRepo.ts` et de `pollSecret.ts` corriges.
- **(c)** delai aleatoire / regroupement pendant le sondage : **non fait**, limite documentee ci-dessous.

### Limites du secret (honnetes)
1. **Pendant le sondage**, un lecteur SQL peut encore rapprocher une participation d'un bulletin par **adjacence d'xmin** (bulletin N, participation N+1 ; ordre physique d'insertion). Seul le scellement a la cloture l'efface. Un administrateur du groupe n'a pas cet acces ; qui lit la base du serveur l'a.
2. **Sauvegardes, WAL et snapshots** pris avant le scellement contiennent les anciennes versions (ids, xmin, ordre). `VACUUM` n'efface que les fichiers courants.
3. Pendant le sondage, qui detient la base **et** la cle `POLL_BALLOT_KEY` peut recalculer les `claim` (supprimes au scellement).
4. Les reponses d'un compte supprime restent comptees (les bulletins survivent) ; le denominateur est le nombre de bulletins (INTEGRITE-1).
5. Apres scellement, un membre ne retrouve plus son propre bulletin : la page dit « Vous aviez repondu » sans rappeler le choix (le `claim` n'existe plus). Choix assume : plus de secret, moins de confort.
6. `U+200D` (liant emoji) est refuse comme les autres caracteres de format (consigne TEXTE-1) : une sequence emoji composee (famille) s'affiche en emojis simples.

### SECRET-2 : cle dediee
`POLL_BALLOT_KEY` (>= 32 caracteres, obligatoire en production, refus des valeurs de dev et d'une valeur egale a `AUTH_SECRET`, repli de dev hors production seulement) + `POLL_BALLOT_KEY_PREVIOUS` optionnelle pour la **rotation** : le bulletin est retrouve avec l'une ou l'autre et reecrit avec le claim courant a la premiere modification (puis l'ancienne cle peut etre retiree). Ajoutee a `docker-compose.prod.yml` (obligatoire, `:?`) et `.env.prod.example` (sans valeur, mode d'emploi). Message d'erreur clair si la cle a change sans rotation (« reponse inchangee et comptee »). **A faire avant le prochain deploiement : generer la cle (`openssl rand -hex 32`) dans le `.env` du serveur**, sinon l'API refuse de demarrer.

### SECRET-3 : seuil
Defaut **5**, reglable par groupe (3 a 50, parametres du groupe, administrateur), **fige dans le sondage a sa creation** (`polls.anonMinRespondents`) : on ne peut pas l'abaisser apres coup. Annonce au createur dans le formulaire et aux membres sur la page. `participantCount` vaut `null` (API) et n'est pas affiche pour un sondage anonyme en cours. Un moderateur qui cloture un petit sondage anonyme ne debloque rien (raison `SEUIL`, aucun total).

### CLOTURE-1
`saveAnswer` refuse des qu'un `closedAt` existe, a l'echeance applicative ET a l'echeance de l'**horloge de la base** ; triggers `BEFORE INSERT OR UPDATE` sur participations, reponses, bulletins et lignes (la transaction de scellement les contourne par `set_config` local). Test : horloge applicative perimee, ecriture directe en SQL, concurrence.

### DATES-1
L'echeance est calculee avant la validation des dates ; toute date doit etre **strictement apres la fin du sondage** (message clair avec la date de fin). Le formulaire le dit.

### LIVRAISON-1 / PERF-1
Compteurs d'echecs par etape (`publishAttempts`, `reminderAttempts`, `resultsAttempts`) ; publication et rappel marques abandonnes (a `closedAt` / a la fin) a la cloture et par le balayage ; index partiels bornes par `attempts < 8` ; resultats planifies a `endsAt + 1 s` ; destinataires des resultats bornes a la fin du sondage (un rejeu ne notifie pas un membre arrive apres). Rappel : `listParticipantIds` (une requete) au lieu d'une par membre. Totaux d'un sondage termine memorises 3 s (une seule lecture pour detail + resultats) ; `limit` de liste aligne sur 50 (contrat).

### INTEGRITE-1
Denominateur = bulletins (anonyme) ou personnes distinctes du depouillement (nominatif) ; test avec participation supprimee (pourcentages <= 100). Triggers : type du sondage (anonyme, format, multiple) immuable apres la premiere reponse ; aucune reponse nominative sur un sondage anonyme ni de bulletin sur un nominatif ; option du bon sondage (trigger plutot que FK composite, pour ne pas casser Prisma).

### PASSERELLES-1
Cle d'idempotence `sourcePollId` **unique** sur `sujets` et `events` ; plus aucune transaction tenue pendant l'appel au service externe (corrige aussi un risque d'epuisement du pool : 10 appels simultanes bloquaient). Rejeu apres echec du rattachement : meme sujet / meme evenement, pas de doublon ; `created:false` renvoie le projet du sujet **existant**. Si le sujet est supprime plus tard, `debatSujetId` repasse a NULL (SET NULL) et la cle est liberee : la passerelle peut etre refaite (documente, choix assume).

### ACCUEIL-1 / TEXTE-1 / ANTISPAM-1
Accueil : les groupes avec suspension active sont exclus, plafond de 20 sondages **par groupe** (requete unique a fenetre `ROW_NUMBER`), compteur de lectures inchange (14 + BEGIN/COMMIT). Texte : caracteres bidi / invisibles (U+200B-200F, 202A-202E, 2066-2069, FEFF) refuses partout (`hasUnsafeTextChars`, aucun test existant casse), libelle sans caractere visible refuse. Plafonds : 20 sondages en cours et 40 par jour et par groupe, en plus de 20 par auteur et par heure (deux verrous, ordre fixe).

### WEB / TESTS
Barres de dates sorties des lignes du tableau (plus de ligne `aria-hidden`), `.mark` supprime, `required` sur chaque ligne de dates + message precis cote serveur (« il manque la date 2 et date 3 »), bornes reprises du contrat. Version OpenAPI unique (`api/src/apiVersion.ts`, 0.11.1) pour `app.ts` et `openapi-print.ts` (test). Suite API : pool Prisma de test borne a 8 connexions (`api/vitest.config.ts`, documente) : la suite passe (21 s) meme avec l'API de dev et le web ouverts. `MemoryPollRepo` : limite documentee en tete de fichier (CHECK, triggers, cascades, horloge de la base couverts par l'integration). Test de reprise de diffusion rendu independant du volume de la base de dev.

## Non traite (consigne)
Moteur generique revendiquer/terminer/relacher commun annonces / evenements / sondages (tranche 14) ; pagination par curseur / colonne generee `effectiveEndsAt` (DB-m2) ; oracle 403/404 sur les ids ; `pg_stat n_tup_ins` ; dette : refaire la separation participation/bulletin pour `votes_finaux` (tranche 4) en tranche 14.

## Commandes (resultats)
```
cd api && npx vitest run                     # 106 fichiers, 1421 tests verts, code 0
cd api && npm run typecheck                  # src + typecheck:tests propres
cd web && npx vitest run                     # 270 verts, code 0
cd web && npx vitest run --config vitest.component.config.ts   # 224 verts, code 0
npm run check --workspace=web                # 0 erreur, 0 avertissement
cd web && npx vite build                     # OK
cd api && npm run openapi:print              # version 0.11.1 = app.ts, fichier commite
migrations rejouees sur base vierge laccord_replay_x : OK, 2e deploy sans rien, migrate diff "No difference detected" (base supprimee)
```

## Navigateur reel (Chrome headless, API :3401 + web :3400, MAIL_DRIVER=console, donnees `s11-*@example.test`)
Verifie de bout en bout : creation anonyme dans un projet (seuil 3, `participantCount` null), 4 reponses, resultats masques et sans compteur pendant le sondage, cloture par un moderateur, scellement, resultats visibles (4 repondants), page de resultats (texte honnete, une seule mention du seuil, « Vous aviez repondu »), **section « Sondages du projet »** de la page projet a 1000 et 375 px (carte du sondage, lien « Voir tous », aucun debordement), refus d'une date anterieure a la fin (message lisible). Serveurs arretes.

## Non verifie / reserves
- Lecteurs d'ecran reels, Firefox/Safari, deploiement : non verifies. TDD : rouge observe pour chaque correctif sauf la plomberie mecanique (renommage `claim` -> `claims`, champs de types) ; mutation du melange verifiee.
- `VACUUM` apres scellement : best-effort (erreur journalisee, l'autovacuum prend le relais) ; non mesure sous forte charge.
- Le test de correlation `ctid` est statistique (seuil 0,75 sur 30 bulletins, faux positif < 1/10 000).
- Mobile non modifie. Donnees de test laissees dans `laccord_dev` (utilisateurs `s11-*`, groupes « S11 ... », sondages d'essai).
- Dev server : aucun serveur laisse en marche.
