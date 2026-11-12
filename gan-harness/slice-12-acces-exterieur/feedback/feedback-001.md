# Evaluation tranche 12 (acces des personnes exterieures) - iteration 001

Mode atteint : **navigateur reel + test d'intrusion** (Chrome headless via CDP, API de dev :3201 + web de dev :3200 demarres par l'evaluateur, `MAIL_DRIVER=console`, Postgres de dev `laccord_dev` jamais reinitialisee, `api/.env` jamais lu, secrets de dev bidons >= 32 car. et differents entre eux, adresses d'invites `@example.test` uniquement, aucun e-mail reel envoye ; un faux serveur SMTP local 127.0.0.1:2525 a servi a un seul test d'echec d'envoi). Le feedback de la tranche 11 etait deja archive a l'identique dans `gan-harness/slice-11-sondages/feedback/feedback-001.md` (`cmp` = identique).

## Verdict : ECHEC (score brut 88/100 >= 85, mais une case de la section 1 n'est pas cochee : secret du sondage anonyme)

Le seuil de 85 est atteint, mais le critere d'arret exige « aucune case non cochee dans les sections 1 et 2 » et classe tout lien invitation <-> bulletin comme BLOQUANT. Ici, **un simple `SELECT` sur `xmin` relie une participation externe (donc une adresse e-mail invitee, via `personRef`) a son bulletin anonyme tant que le sondage n'est pas clos** : 8 personnes sur 8 retrouvees (3 invites exterieurs + 5 membres) dans mon essai, et la page annonce pourtant sans condition « votre reponse n'est jamais reliee a votre identite ». Tout le reste (jetons, oracle, debit, en-tetes, CSRF, concurrence, J+30, migrations, suites) est de tres bon niveau.

| Section | Note |
|---|---|
| 1. Parcours fonctionnel (35) | 28 |
| 2. Regles / securite (25) | 23 |
| 3. Integrite des donnees (15) | 13 |
| 4. Qualite technique (10) | 10 |
| 5. Accessibilite (15) | 14 |
| **Total** | **88 / 100** |

---

## Bloquants et problemes, par gravite

### BLOQUANT 1 - Sondage anonyme : participation <-> bulletin reliees par `xmin` avant la cloture (donc invitation <-> bulletin)
Le correctif de la tranche 11 (deux transactions distinctes) ne supprime pas l'identite d'`xmin`, il la decale de 1 : le bulletin est ecrit dans la transaction N, la participation dans N+1. Preuve (script `t_anon2.mjs`, sondage anonyme a 2 options, 3 invites exterieurs + 5 membres, chacun repond une fois, requete SQL ordinaire, sans cle) :

```sql
SELECT i."displayName", (SELECT o.label FROM poll_ballots b JOIN poll_ballot_lines l ON l."ballotId"=b.id JOIN poll_options o ON o.id=l."optionId"
        WHERE b."pollId"=p."pollId" AND b.xmin::text::bigint = p.xmin::text::bigint - 1) AS devine
FROM external_poll_participations p JOIN external_invitations i ON i."personRef"=p."personRef" AND i."supersededAt" IS NULL WHERE p."pollId"=$1;
```
Sortie :
```
AVANT modification  p: devine=B reel=B | q: devine=A reel=A | r: devine=B reel=B
AVANT modification  membres: admin A/A | mod B/B | orga B/B | member A/A | m1 B/B      (5/5)
APRES modification de p et mod   p: devine=- | q: A/A | r: B/B ; mod: devine=-   (les modifies echappent, pas les autres)
APRES scellement    tout: devine=-   ; ballots: 1 xmin distinct pour 8 bulletins
```
Sur le sondage de 12 bulletins plus bruyant (`t_anon.mjs`, 15 requetes entrelacees), 6 bulletins sur 12 ont encore un bulletin a xmin = participation - 1. Les jointures d'egalite stricte (`xmin = xmin`, bulletin x participation / x invitation / lignes x invitation) donnent bien 0, et apres scellement les `ctid` sont melanges et un seul `xmin` subsiste (0 participation/invitation a +-1 d'un bulletin). Mais le chemin `adresse chiffree -> personRef -> participation -> xmin-1 -> bulletin` est exactement le lien interdit par la grille, tant que le sondage court (et dans toute sauvegarde/WAL anterieure au scellement). La limite est documentee (generator-state, limite n°3 : « adjacence d'xmin pendant le sondage »), mais (a) elle est rejouable a 100 % sur les premieres reponses non modifiees, (b) ici la personne rapprochee est identifiee par une adresse e-mail, donnee plus sensible qu'un pseudonyme de membre, (c) la page invite promet sans reserve « jamais reliee a votre identite ».
Correctif : ne jamais laisser deux ecritures consecutives dans l'ordre des transactions. Options simples : (1) ecrire le bulletin dans une file differee avec delai aleatoire/regroupement (pg-boss) et la participation separement, (2) apres chaque reponse, reecrire **tous** les bulletins du sondage dans une seule transaction (`UPDATE poll_ballots SET claim=claim WHERE "pollId"=$1` + lignes) pour que tous partagent le meme `xmin` et changent de `ctid`, (3) a defaut, reformuler la promesse (page + e-mail) : « anonyme pour les organisateurs et les membres ; l'administrateur technique de la base peut, avant la cloture, rapprocher ... » et ajouter au test d'integration l'assertion `xmin(participation) - xmin(bulletin) != 1` (le test actuel ne regarde que l'egalite).

### MAJEUR 2 - Adresse e-mail de l'invite copiee dans `pgboss.job.output` quand le serveur SMTP refuse le destinataire
Test avec un faux SMTP qui repond (comme la plupart des vrais serveurs) `550 5.1.1 <adresse>: Recipient address rejected` ; API lancee avec `MAIL_DRIVER=smtp` :
```
select state, output::text from pgboss.job where name='external-invitation-mail' and output::text ilike '%rejet-%'
-> state=retry, output = {"code":"EENVELOPE", ..., "stack":"Error: Can't send mail - all recipients were rejected: 550 5.1.1 <rejet-602r@example.test>: Recipient address rejected ..."}
```
L'adresse en clair se retrouve dans une table (pgboss, conservee ensuite en archive jusqu'a la purge de pg-boss) que ni l'effacement a la demande ni l'effacement J+30 ne touchent, ce qui contredit « aucune adresse dans aucune table/log » et le CHECK `external_invitations_erased_clean`. (Le journal de l'API, lui, ne contient pas l'adresse : 0 ligne.) Correctif : dans `deliverInvitationMail`, attraper l'erreur d'envoi et relancer une erreur assainie (`new Error("SMTP " + code)`, jamais `err.message` ni `stack`) ; ajouter un test avec un transport qui echoue avec une adresse dans le message. Donnee de test supprimee par moi (1 ligne pg-boss).

### MAJEUR 3 - Suppression J+30 : totaux d'evenement perdus, compteurs de sondage incoherents
- Evenement : `eraseInvitation` supprime toujours la ligne `external_event_responses` (`deleteMany`), meme apres la fin. Apres J+30 le nombre de personnes exterieures venues n'existe plus nulle part, alors que la spec (R-1136) conserve « les totaux ». Mesure : avant `[{VIENT,3}]`, apres erase J+30 `[]`.
- Sondage nominatif : les `external_poll_answers` restent sans lien (bon), mais `GET /sondages/{id}` renvoie `participantCount: 0` alors que `GET /sondages/{id}/resultats` renvoie `repondants: 1` (la participation est supprimee, la reponse reste).
Correctif : conserver une ligne de total agregee (ou garder la ligne de reponse detachee de `personRef`) pour l'evenement ; calculer `participantCount` comme `repondants`.

### MAJEUR 4 - Opposition impossible apres la fin de l'element (arbitrage documente mais discutable) et oracle de refus
- `POST /public/opposition` avec un jeton d'evenement termine -> 404 neutre : la personne ne peut plus exercer « ne plus m'ecrire » depuis son e-mail ancien (generator-state decision 2). Alternative sans oracle : faire repondre `POST /public/opposition` **toujours** `200 {fait:true}` (et `/suppression` pareil), en appliquant l'effet seulement si le jeton est valide.
- Un organisateur peut deduire « cette adresse est opposee » : une premiere invitation refusee (`409 REFUSED`) alors que l'adresse n'a pas atteint 3 invitations/jour. Le message est identique a celui du plafond par adresse (verifie : meme texte, meme code), donc ambigu seulement quand l'adresse est deja sollicitee 3 fois dans la journee. A documenter.

### MINEUR (a corriger)
5. **Defaut de confiance incoherent avec la documentation** : `api/src/env.ts` met `127.0.0.1/32,::1/128` dans les proxys de confiance par defaut, alors que generator-state affirme « pas la boucle locale ». Consequence mesuree : en dev (pair = 127.0.0.1), un `X-Forwarded-For` tournant contourne tout le limiteur (100 lectures avec XFF tournant : seul le plafond par jeton 60/min coupe). En production le compose fixe `TRUSTED_PROXY_CIDRS` sans boucle locale (verifie dans le fichier, non execute), mais un deploiement sans compose (proxy sur l'hote) heriterait du defaut. Retirer la boucle locale du defaut de `env.ts`.
6. **IPv6** : les compteurs sont par adresse complete ; un client disposant d'un /64 contourne limite par IP et compteur d'echecs. Regrouper par /64.
7. **Blocage 10 min pour tout le NAT** : 40 reponses neutres par IP et par 10 min coupent aussi les jetons valides (`429`, `Retry-After: 598` mesure). Acceptable, a surveiller (mairie/ecole derriere une meme IP).
8. **« Supprimer mes donnees » sans confirmation**, bouton place juste apres « Je ne viens pas » (ordre Tab : Je viens, Peut-etre, Je ne viens pas, Supprimer). Un clic accidentel efface la reponse et rend le lien mort (404). Ajouter une etape de confirmation (page ou `<dialog>`, avec formulaire natif sans JS).
9. **Jeton de 5000 caracteres -> `400 INVALID_INPUT`** (schema d'en-tete) au lieu du 404 neutre ; independant de l'existence du jeton donc pas un oracle, mais contredit « jeton mal forme : meme reponse ». Le web remplace deja les jetons mal formes par une valeur factice. Passer `.max(4096)` en filtre silencieux.
10. Pas d'en-tete `List-Unsubscribe` (+ `List-Unsubscribe-Post`) dans l'e-mail d'invitation envoye a des inconnus ; la phrase de desinscription existe mais pas le signal standard (delivrabilite).
11. Un organisateur d'evenement non administrateur peut **creer un lien public** de son evenement (la spec reserve les liens aux administrateurs/moderateurs ; seul « inviter » est ouvert a l'organisateur). Cree via `POST /acces-exterieur/liens` -> 201 par `orga` sur son evenement.
12. Un lien public peut etre cree pour une annonce/evenement d'un **projet clos** (201) ; seules les invitations sont refusees (conforme a la lettre de la spec, a decider).
13. La page neutre (`/i/<inconnu>`) ne place pas le focus sur le `h1`/l'alerte au chargement (focus sur `body`, lien d'evitement disponible) ; `role="alert"` est present. Acceptable.
14. Plan de debit en memoire d'un seul processus (limite deja documentee) ; debit d'envoi mail lent : ~50 e-mails d'invitation attendent > 60 s avec un seul travailleur pg-boss (sondage toutes les 2 s, 1 job/lot).
15. Crash entre l'envoi SMTP reel et `completeMail` => doublon possible apres reprise (inherent a l'at-least-once ; non teste car impossible a provoquer en console).

---

## Notation case par case (avec preuves)

### 1. Parcours fonctionnel de bout en bout (28/35)

| Case | Pts | Preuves |
|---|---|---|
| Lien public (annonce + evenement, expiration, page sans nom/compteur/interaction, journal) | **4/4** | `POST /acces-exterieur/liens` admin 201 (champs : id, cible, statut, expiresAt..., `token` 43 car., `url`), mod 201 avec `expiresAt` +3 j. `GET /public/lien` -> 200 `{type,groupe,titre,texte,niveau,publieLe,categorie,debut,fin,lieu,statut}` : aucun nom, aucun compteur. Page `/p/<jeton>` : titre, texte, niveau, quand/ou, statuts `A_VENIR`/`ANNULE`/`TERMINE` (annulation et passage verifies), « Cette page est en lecture seule : on ne peut ni y repondre, ni s'y inscrire, ni y voter » ; 0 uuid, 0 « participant/inscrit », 0 nom de membre dans le HTML. Journal : `LIEN_PUBLIC_CREE`, `LIEN_PUBLIC_DESACTIVE`, `LIEN_PUBLIC_EXPIRE` (balayage), `INVITATION_EXTERIEURE_ENVOYEE/REVOQUEE`, sans jeton. Annonce retiree -> 404 neutre ; evenement propose -> 400 ; 12 liens sur un element : 10x201 puis 429. |
| Rejoindre le groupe -> demande en attente -> validation | **4/4** | Navigateur de bout en bout (`b_join.mjs`) : /p/<jeton> -> `a.join-link` -> /p/<jeton>/rejoindre (cookie `laccord_next` httpOnly, Lax, 1799 s) -> connexion par code lu dans les logs console -> /bienvenue (nom) -> retour automatique /p/<jeton>/rejoindre -> « Demander a rejoindre » -> `role=status` « Votre demande est envoyee... en attente » ; SQL : `MEMBRE / EN_ATTENTE` ; page `/membres` de l'admin la liste ; `validate` par admin 200 -> `ACTIF`, par membre simple 403. Cas : anonyme 401, jeton inconnu/desactive/expire/invitation 404, suspendu 403 `SUSPENDED`, refuse recemment 409 `REQUEST_REFUSED`, idempotent. |
| Invitation evenement (e-mail, reponse, modification, « Invite exterieur », totaux) | **4/5** | E-mail console (extrait lu) : « EV12 orga (groupe « ... ») vous invite a l'evenement », date/lieu, lien sans compte, « A quoi servent vos donnees », « supprimees 30 jours apres la fin », lien d'opposition. PUT reponse VIENT/PEUT_ETRE/NE_VIENT_PAS + personnes (1..max ; 6 > max 5 -> 400 precis) ; modifiable jusqu'au debut (evenement en cours : lecture 200 `peutRepondre=false`, PUT 409 `RESPONSES_CLOSED`) ; mention « Invite exterieur » dans un tableau accessible. -1 : la reponse d'un invite n'entre dans AUCUN total (decision n°1 documentee) alors que la spec dit « les resultats publies ne les distinguent pas ». |
| Invitation sondage (choix, dates, nominatif, anonyme ; 1 reponse par invitation ; secret) | **2/5** | Pages `/i/` pour CHOIX nominatif, CHOIX anonyme, DATES (9 radios) fonctionnelles ; 60 PUT paralleles avec le meme jeton -> 1 participation, 1 bulletin, 2 lignes (anonyme) ; nominatif 1 ligne. Secret : egalites `xmin` = 0, apres scellement 1 seul `xmin`/ctid melanges, mais **adjacence xmin-1 : 8/8 retrouves avant scellement** (voir Bloquant 1). Case non cochee. |
| Une adresse = une invitation ; remplacement ; revocation ; plafond 50 | **4/4** | Remplacement : ancien jeton -> 404 neutre, nouveau actif, `personRef` repris. **50 requetes paralleles meme adresse (3 instances API)** : `201:3, 409 REFUSED:47` (plafond 3/adresse/jour), SQL : 1 active/3 lignes. **60 adresses distinctes en parallele** : `201:49, 429:11`, 50 actives sur l'element, 51e -> 429 « 50 invitations actives ». Revocation 200, 2e revocation 409. |
| Suppression a la demande et J+30 (rejeu, crash, horloge avancee, totaux) | **3/4** | A la demande : adresse/nom/personRef/emailHash/emailEnc a NULL, `deletedAt` pose, reponse retiree des totaux tant que l'element court (participantCount 2 -> 1), jeton ensuite 404. J+30 (dates en SQL, UTC) : fin il y a 29 j + balayage -> inchange ; fin il y a 30 j 2 s -> invitations effacees ; **taches d'effacement envoyees 2 fois + balayage + rejeu : etat identique, 0 erreur**. Taches pg-boss : `data = {"invitationId": ...}` seulement, `startAfter` = fin + 30 j. Sondage nominatif : reponse conservee detachee, `/resultats` repondants 1. -1 : totaux d'evenement perdus + compteur incoherent (Majeur 3). |
| Opposition | **3/4** | `GET /public/opposition` sans effet (invitation toujours 200) ; `POST` -> 200 `{fait:true}` en 18 ms ; lien de reponse 404 aussitot ; nouvelle invitation refusee : meme adresse, MAJUSCULES, espaces, autre invitant, autre element sondage, autre groupe : `409 REFUSED « Cette adresse ne peut pas recevoir d'invitation pour le moment. »` (identique au plafond par adresse). -1 : opposition impossible apres la fin de l'element, oracle faible (Majeur 4). |
| Permissions negatives | **4/5** | Matrice complete (`t_perm.mjs`, `perm.out`) sur creation de lien, invitation, liste liens, liste invitations, revoquer, renvoyer, desactiver : membre simple/orga hors de son evenement 403 ; en attente, suspendu, autre groupe, non-membre 404 ; anonyme 401 ; id inconnu/absurde 404/400 ; orga : invitation sur son evenement 201, sur un autre 403, sur sondage 403. Projet clos : invitation 403 `PROJECT_CLOSED`, reponse d'invite 409. Pages web `/partage` et `/invites` par role : admin/mod 200, membre 404/403, en attente 404, suspendu 403, autre groupe 403, non-membre 404, sans session 303. Droits relus a l'envoi (demotion et suspension de l'invitant juste apres l'invitation) : invitation revoquee, 0 e-mail. -1 : l'organisateur peut creer des liens publics (Mineur 11). |

### 2. Regles, cas limites, securite (23/25)

| Case | Pts | Preuves |
|---|---|---|
| Jetons | **6/6** | `randomBytes(32)` base64url 43 car. ; 85 jetons connus tous distincts. Scan de **74 tables (public + pgboss), 279 411 lignes** (`row_to_json`) : 0 jeton en clair, 0 adresse externe en clair (regex sur tous les prefixes d'adresses de test). Logs API/web hors blocs e-mail console : 0 jeton, 0 adresse (les adresses sont masquees `x***@example.test` dans le journal ; le jeton figure seulement dans le corps de l'e-mail console, voulu). Listes d'API (liens, invitations, journal, notifications admin/mod, evenement, sondage, annonce) : 0 jeton, 0 empreinte. CHECK de base : jeton en clair refuse (`public_links_token_hash_format`). Production : `PUBLIC_TOKEN_KEY` absente / courte / valeur de dev / = AUTH_SECRET / = POLL_BALLOT_KEY / PREVIOUS de dev : 6 refus avec message ; cle valide distincte : demarre. |
| Aucun oracle | **5/6** | 13 categories (inconnu, 4 formes mal formees, evenement termine, revoque, remplace, efface, jeton de lien sur route invitation, lien desactive, lien expire, jeton d'invitation sur route lien) x 3 routes (`/public/invitation`, `/public/lien`, `/public/opposition`) x 200 (invitation) puis 60 mesures, pour chaque route, jetons a debit repartis par IP forgees : **une seule signature de reponse invalide** (404, 125 octets, memes en-tetes, meme corps `LINK_UNAVAILABLE`), medianes 62,9 - 64,0 ms (plancher 40 ms), p90 64-68 ms ; jeton valide 18-19 ms (non comparable par construction). Pages web : 13 formes invalides -> meme HTML (empreinte normalisee identique 352e8f152c), meme titre. Pas de listing (404/403). -1 : 5000 caracteres -> 400 (Mineur 9). |
| Limitation de debit | **4/5** | **Pair non fiable** (2e instance API avec `TRUSTED_PROXY_CIDRS` = reseaux prives seulement) : XFF + `X-Real-IP` + `Forwarded` tournants ignores : 61e lecture du meme jeton -> 429 (plafond jeton 60/min), 41e jeton inconnu -> 429 (plafond d'echecs 40/10 min), jeton VALIDE du meme pair ensuite 429 `Retry-After: 598`. **Pair de confiance** (boucle locale, defaut) : XFF tournant = compteurs distincts (60 puis 429 par jeton) ; meme XFF : 429 a la 41e ; chaine `1.2.3.4, 198.51.100.9` acceptee (adresse la plus a droite non fiable retenue). 429 : `Retry-After` + `Cache-Control: no-store`. Plafonds d'envoi : 20/invitant/heure (observe), 100/groupe/jour (observe : 100 acceptees, 101e refusee, `t_groupcap.mjs`), 3/adresse/jour (observe), 50 actives/element. Contournement documente : en dev web et API partagent localhost ; pour simuler le proxy de confiance j'utilise le defaut de `env.ts` (boucle locale de confiance) et pour le pair externe je lance une 2e API sur :3204 avec la liste de production. -1 : defaut de confiance avec boucle locale (Mineur 5), IPv6 /64 (6). Non verifie : `ADDRESS_HEADER`/`XFF_DEPTH` du web en production (build non execute). |
| En-tetes, XSS, e-mail, CSRF, redirections | **4/4** | Pages publiques : `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `nosniff`, CSP globale a nonce (`default-src 'self'; script-src 'self' 'nonce-...'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`), `<meta robots>` et `<meta referrer>` ; 0 ressource tierce. **XSS** : titre `<b>`, lieu `<i>`, description `<script>`/`<img onerror>`/`javascript:`, nom d'invite `<i>` : rendus en texte ; `window.__xss` jamais pose. **E-mail** (rendu avec entrees hostiles) : objet `Invitation : Fete <img ...> Bcc: evil@x.test` sans CR/LF, HTML echappe, aucune balise brute. **Adresses** : 22 formes invalides (CRLF, LF, NUL, bidi, zero-width, surrogate, virgule, point-virgule, guillemets, IDN, >254, local >64, objet, null) -> 400 ; noms : NUL/bidi/CRLF/tab/surrogate/81 car. -> 400, emoji et `<script>` acceptes puis echappes. **CSRF** : sans Origin = accepte (choix documente), Origin same+same-origin 200, `null`+same-origin 200 (formulaire natif sans JS reel), `null`+cross-site / sans Sec-Fetch-Site / same-site / none 403, Origin evil 403 (meme avec `Sec-Fetch-Site: same-origin` forge), JSON cross-origin 403. **Redirections** : cookie `laccord_next` forge (`https://evil`, `//evil`, `\evil`, `javascript:`, `/p/<jeton>/rejoindre/../../x`, `%2F%2F`, CRLF) -> `/groupes` ; seule la forme `/p/<43>/rejoindre` est reprise ; `?next=` ignore ; `?invite=//evil` -> `/rejoindre///evil...` (reste same-origin, preexistant). Clickjacking : XFO + `frame-ancestors 'none'`. |
| Validation, 400/404 typees, horloge, droits relus, non-regression | **4/4** | JSON mal forme 400 `INVALID_JSON`, vide 400, tableau 400, 17 Ko et 20 Ko en chunked 413, NUL 400, `personnes` 1e9/-1 400, `__proto__` ignore, methodes POST/DELETE/PATCH 404 typee, OPTIONS 204, jeton en query ignore, jeton dans le chemin 404, expiresAt passe/maintenant/+2 ans/invalide 400 ; **0 reponse 5xx sur l'ensemble des essais**. Bornes : `expiresAt == now` expire (tests unitaires + lien expire par SQL -> 404 neutre mesure). Droits de l'invitant relus a l'envoi (voir plus haut). Non-regression : voir sections 4 et plus bas. |

### 3. Integrite des donnees (13/15)

| Case | Pts | Preuves |
|---|---|---|
| Unicite sous concurrence, une reponse par invitation sous 50+ requetes | **5/5** | 3 instances API sur la meme base, 50 invitations paralleles meme adresse : 1 active. 60 PUT paralleles par jeton (evenement, sondage anonyme, sondage nominatif multiple) : 200 x 60 chaque fois, 1 ligne `external_event_responses`, 1 participation + 1 bulletin, 1 jeu de reponses ; 0 erreur 5xx. |
| Migrations rejouables, FK, CHECK, index | **4/5** | Base vierge jetable `laccord_eval12_replay` : `migrate deploy` 32 migrations OK, 2e `deploy` « No pending migrations », `migrate status` « up to date » ; **85 index/contraintes/triggers des 6 tables de la tranche identiques a `laccord_dev`** (comparaison de `pg_indexes`/`pg_constraint`/`pg_trigger`) ; gardes : jeton en clair, adresse en clair dans `emailHash`/`email_opt_outs`, tokenHash en double, 2e invitation active meme (element, adresse), effacee avec `emailEnc` conserve, `tokenEnc` sur invitation envoyee, `personnes=0` : tous refuses ; remplacee + meme adresse autorisee. Base supprimee (`DROP DATABASE`, il ne reste que `laccord_dev`). -1 : `external_invitations.targetId` est polymorphe sans FK (pas de cascade, orphelins possibles si un element etait supprime en dur) et reponses sans FK vers l'invitation (voulu). |
| Taches idempotentes, reprise apres crash, echec d'envoi | **4/5** | API tuee (`taskkill /F /T`) 1 s apres le 201 avec la tache en `created` et `tokenEnc` present ; redemarrage : mail envoye **une fois** (1 occurrence), `tokenEnc` efface ; 3 rejeux du job d'envoi : 0 mail de plus ; effacement rejoue 4 fois : no-op. Echec SMTP simule (faux serveur 550) : invitation reste `ACTIVE`, envoi `EN_ATTENTE`, `mailAttempts=1`, retry pg-boss. -1 : adresse dans `pgboss.job.output` (Majeur 2) ; doublon possible entre envoi et marque (Mineur 15). |

### 4. Qualite technique (10/10)

| Case | Pts | Preuves |
|---|---|---|
| typecheck api (+ tests) et `check` web propres, pas de `any` | **4/4** | `npm run typecheck` (src + tests) exit 0 ; `npm run check` web : `COMPLETED 784 FILES 0 ERRORS 0 WARNINGS`, exit 0 ; grep `any` sur 15 fichiers de la tranche : 0 ; 3 `eslint-disable no-console` seulement. |
| Suites vertes | **3/3** | API : **115 fichiers, 1552 tests verts** (exit 0) ; web : **31 fichiers, 279 verts** (exit 0) ; composants : **17 fichiers, 256 verts**, `comp exit 0`. |
| openapi, compose, mobile | **3/3** | `npm run openapi:print` regenere `openapi/openapi.json` : version 0.12.0, `git status` propre apres regeneration (fichier identique), 11 chemins `/acces-exterieur` + `/public` ; `PUBLIC_TOKEN_KEY` obligatoire dans `docker-compose.prod.yml` (`${...:?}`) et dans `.env.prod.example` (+ `_PREVIOUS`) ; `git log -- mobile` : derniere modification en tranche 7. |

### 5. Accessibilite (14/15)

Audit automatise dans le vrai navigateur (`audit.js`), 12 pages x 3 largeurs (1280, 375, 640 = zoom 200 %).

| Case | Pts | Preuves |
|---|---|---|
| Pages publiques | **4/5** | `h1` unique partout (12/12), repere `header`/`main`/`footer` (1/1/1), `lang="fr"`, titres distincts (`Repas des anciens — Invitation — <groupe> — Laccord`), 0 champ sans etiquette (0/1, 0/3, 0/9), `fieldset`+`legend` « Choisissez une reponse (obligatoire) » pour les choix ; erreurs `role="alert"` + focus sur le message (`personnes=99` : alerte focalisee, valeur conservee ; sans choix : « Choisissez une reponse avant de valider. » focalisee) ; confirmation `role="status"` (clavier : focus conserve sur le bouton) ; bloc « Qui vous ecrit, et vos donnees ». Sans JavaScript : formulaire natif OK, `Origin: null` accepte, message de confirmation present. -1 : le sondage de dates (9 radios) et les boutons d'evenement n'ont pas de `fieldset`/`legend` de groupe. |
| Clavier, tableau, statuts texte | **4/4** | Ordre Tab : lien d'evitement -> personnes -> 3 reponses -> Supprimer -> lien d'opposition ; contour 3 px solid ; fleches + espace sur radios ; Entree valide ; pages organisateur : tableaux avec `caption` et `th scope="col"/"row"`, boutons nommes (« Revoquer l'invitation de x@... »), statuts en texte (« Active », « E-mail en attente d'envoi », « Invite exterieur »), erreur d'adresse : `aria-invalid`, alerte + focus, saisie conservee, succes `role=status`. |
| Page d'erreur neutre | **3/3** | `h1` « Ce lien n'est pas disponible », `role="alert"`, reperes, 0 lien vers l'application, identique pour toutes les formes ; 429 : `h1` « Un instant, s'il vous plait », `role="alert"`, `Retry-After`, `no-store`. |
| Cibles, contrastes, 375 px, 200 % | **3/3** | Contraste minimal calcule 7,58:1 (pages d'invitation) a 8,77:1 (autres), 0 texte < 4,5:1 ; labels de radios 614x44 px (les `input` font 24x24 mais toute la ligne est cliquable) ; 0 cible < 44 px hors radios ; debordement horizontal 0 a 375 px et a 640 px sur evenement a titre de 120 car., lieu de 200 car., description de 1500 car. sans espace, nom d'invite de 70 car. ; pages organisateur 375 px : 0 debordement, tableau en conteneur defilant. |

### Autres controles demandes
- **Non-regression tranches 1-11 (cas 12)** : 24 pages membres parcourues en navigateur avec la CSP globale (annonces, evenements, sondages, agenda, membres, parametres, moderation, notifications, projets, creation) : **0 violation CSP, 0 gestionnaire inline, 1 `h1` partout** ; creation d'annonce par formulaire (`csrf.trustedOrigins: ["null"]` + CSP `form-action 'self'`) : OK sans violation ; `EventSource('/notifications/sse')` depuis la page : `open readyState=1` ; API `/evenements/flux` : 200 `text/event-stream`, `event: ready` ; accueil : 4 requetes API avant et apres l'ajout de 29 elements (annonces, evenements, sondages) -> **nombre constant**.
- **Aucune reponse 5xx** observee sur l'ensemble des attaques ci-dessus.

---

## Ce qui est bien (a ne pas casser)
- Reponse neutre unique : 3 routes x 13 formes, une seule signature, temps plancher efficace ; pages web identiques a l'octet pres (hors nonce).
- Jetons : aucun clair dans 279 k lignes, HMAC a cle dediee versionnee, CHECK de format en base, jeton d'invitation chiffre puis efface dans le meme UPDATE que la marque d'envoi, adresses masquees dans les journaux.
- Plafonds exacts et atomiques sous concurrence reelle (3 processus API) ; reprise apres crash sans doublon ; effacement rejoue sans effet.
- Controle d'origine : `Origin: null` accepte seulement avec `Sec-Fetch-Site: same-origin`.

## Suggestions pour l'iteration suivante (par priorite)
1. Supprimer la correlation d'`xmin` pendant le sondage (reecriture groupee de tous les bulletins dans une transaction, ou ecriture differee), ajouter le test `xmin(participation) - xmin(bulletin) != 1` + test « apres modification » + test d'ordre `ctid`, et aligner la promesse affichee.
2. Assainir les erreurs d'envoi avant qu'elles n'atteignent pg-boss ; test avec une adresse dans le message d'erreur.
3. Conserver un total d'evenement apres J+30 ; `participantCount` = `repondants`.
4. Retirer la boucle locale du defaut `TRUSTED_PROXY_CIDRS` de `env.ts` ; regrouper IPv6 par /64.
5. Confirmation avant « Supprimer mes donnees » ; opposition toujours 200 sans oracle ; en-tete `List-Unsubscribe`.
6. `fieldset/legend` pour les dates et les boutons de reponse d'evenement ; retirer le droit de creation de lien de l'organisateur simple ou le documenter dans la spec.

---

## Journal de l'evaluation : environnement, incidents, restes

**Incidents de l'evaluateur (a connaitre)**
- J'ai execute `taskkill /F /IM chrome.exe` pour nettoyer les Chrome de test : cela a aussi ferme **toute fenetre Chrome ouverte de l'utilisateur** sur cette machine. Mea culpa.
- `npm run openapi:print` ecrit `openapi/openapi.json` : le contenu regenere est identique au fichier commite (`git status` propre).
- Un `>> api.log` mal place a cree un fichier `api/api.log` dans le depot, supprime aussitot (`git status` propre).
- Les suites vitest chargent `dotenv` (donc `api/.env` est lu par le processus de test, sans jamais etre affiche ni copie par moi ; `DATABASE_URL` et les secrets etaient deja fournis explicitement).

**Serveurs** : API :3201 et web :3200 (+ API :3202/:3203/:3204/:3205 temporaires pour la concurrence, le pair non fiable et le test SMTP), faux SMTP :2525 : tous arretes a la fin (voir ci-dessous).

**Ce que j'ai laisse dans `laccord_dev`** (donnees de test uniquement ; rien supprime hors mes lignes pg-boss de test) :
- 3 jeux de groupes `EV12 Village|Ailleurs <suffixe>` (suffixes `mo54z9`, `cpevln` = deux executions interrompues du jeu de donnees, `ir0b6d` = jeu principal), 57 utilisateurs `ev12-*@example.test`, leurs adhesions, evenements, annonces, sondages (dont 3 projets `Projet clos ...`, plusieurs sondages clos/scelles), 27 liens publics, ~215 invitations exterieures (dont adresses effacees/revoquees), 2 lignes `email_opt_outs` (empreintes seules), reponses externes, notifications et entrees du journal de moderation correspondantes, ~460 taches pg-boss `external-*`/`sweep-external-access` (dont des taches d'effacement futures `created`).
- Evenements/sondages dont j'ai fait reculer les dates en SQL pour tester J+30 (`E5 effacement`, `P5 effacement nominatif`, `Event3 pour expirer`, `A passer`...), invitations `created_at` decalees de -2 jours pour contourner les plafonds horaires pendant les tests, 100 invitations de test du plafond de groupe.
- Les groupes `S12 ...` appartiennent au generateur (non touches).

**Fichiers temporaires** : tout est sous `C:/Users/johan/AppData/Local/Temp/claude/c--Users-johan-Desktop-DEV-Laccord/3a0462b0-84bd-4757-8fcd-cc336b4b895a/scratchpad/ev12/` (scripts `t_*.mjs`, `b_*.mjs`, `audit.js`, journaux `api*.log`, `shots/`, `*.json`) et, hors depot, des profils Chrome `chrome-s12-*` dans le dossier temporaire du systeme. Aucun fichier temporaire dans le depot.
