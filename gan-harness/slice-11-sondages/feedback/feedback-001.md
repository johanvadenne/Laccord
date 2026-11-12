# Evaluation tranche 11 (sondages rapides) - iteration 001

Mode atteint : navigateur reel (Chrome headless via playwright-core du scratchpad, API :3201, web :3200, Postgres de dev, MAIL_DRIVER=console, utilisateurs @example.test). Le feedback de la tranche 10 est deja archive a l'identique dans `gan-harness/slice-10-evenements/feedback/feedback-001.md` (verifie par `cmp`).

## Verdict : ECHEC (score brut 89/100, mais la case "Anonymat" de la section 1 n'est pas cochee)

Critere d'arret : "score >= 85 ET aucune case non cochee en sections 1 et 2". Le secret du sondage anonyme est ROMPU : un simple `SELECT` relie chaque utilisateur a son choix.

## Defaut critique (preuve)

Participation et bulletin sont ecrits dans la MEME transaction (`saveAnswer`, prismaPollRepo.ts). La colonne systeme `xmin` (accessible par un SELECT ordinaire, pas besoin de lire les fichiers Postgres comme le dit generator-state.md) est donc identique. Sondage anonyme, 5 reponses puis 2 modifications, requete :

```sql
SELECT u.name, o.label FROM poll_participations p
 JOIN users u ON u.id=p."userId"
 JOIN poll_ballots b ON b."pollId"=p."pollId" AND b.xmin::text=p.xmin::text
 JOIN poll_ballot_lines l ON l."ballotId"=b.id
 JOIN poll_options o ON o.id=l."optionId"
 WHERE p."pollId"=$1;
```
Avant modifications : `[{m1 Alpha},{m2 Beta},{m3 Alpha},{m4 Gamma},{m5 Beta}]` = les 5 choix reels, tous reveles. Apres modification de m2 et m4 : `[{m1 Alpha},{m3 Alpha},{m5 Beta}]` : les non modifies restent reveles (les 2 modifies sont retrouves par elimination, ambigus entre eux). Dump montrant xmin 244267..244275 identiques entre `poll_participations` et `poll_ballots`/`poll_ballot_lines`, `ctid` consecutifs dans l'ordre d'insertion.
Le texte affiche aux membres ("Personne, pas meme un administrateur, ne peut savoir qui a repondu quoi", "votre nom n'est jamais relie a votre reponse") est donc faux pour qui a un acces SQL de lecture (compte applicatif, sauvegarde physique, role de lecture).
Correctif : ne jamais ecrire participation et bulletin dans la meme transaction (participation d'abord, bulletin ensuite dans une transaction distincte avec reprise/compensation, idealement avec un delai ou un lot aleatoire), ou melanger/regrouper les bulletins par lot de fermeture ; ajouter au test d'integration une assertion sur `xmin`/`ctid`.

Autres controles du secret (OK) : `poll_answers` vide pour tout sondage anonyme, `poll_ballots` vide pour les nominatifs, aucune colonne userId dans ballots/lines, id uuid v4, notifications/jobs pg-boss/journal sans reponse (jobs : `{stage,pollId}`), logs HTTP sans identite ni choix, API : `resultats` = `{visible:false,raison:"A_LA_FIN",resultats:null}` pour admin, moderateur et membre avant la fin (aucun total), `participants-nominatifs` = 409 NOT_NOMINATIVE, jeton `claim` forge dans le corps ignore (le claim est calcule cote serveur, aucun champ d'entree), differences entre deux consultations impossibles (aucun resultat avant la fin, CHECK SQL `polls_anonymous_results_at_end_check`), seuil 3 : d3 (2 repondants) -> `SEUIL`, d1 (3) -> visible. Concurrence : 28 PUT paralleles du meme utilisateur -> 1 participation + 1 bulletin ; 50 utilisateurs paralleles puis 100 modifications paralleles -> 50 participations, 50 bulletins, 50 lignes.

## Notes case par case

### 1. Parcours (30/35)
- (3/4) Creation/liste/A la une/notification : choix unique/multiple 2 et 10 options 201 ; liste OK ; ligne A la une `Sondage : repondez a « R1 rappel », se termine dans 2 jours` ; createur exclu des notifications de publication (0 ligne) ; mention "Sondage indicatif" en texte dans la page. Section de la page projet non verifiee visuellement.
- (4/4) Dates : 3 dates, valeurs Oui/Si besoin/Non, modification OK, apres echeance `409 POLL_CLOSED` (nouvelle reponse et modification), ligne de dates incomplete refusee 400, alerte + focus dans le navigateur.
- (1/5) Anonymat : mode affiche avant de repondre (OK) mais secret rompu par xmin (voir plus haut).
- (4/4) Resultats : d2 dates `Oui 3 / Si besoin 1 / 75 %` meilleure date marquee ; egalite -> 2 meilleures options ; visibilite "a la fin" : aucune donnee dans l'API ni le HTML ; nominatif "apres reponse" : non repondant (membre et admin) `REPONDRE_D_ABORD`, `resultats:null`.
- (4/4) Action attendue : 62 -> 61 apres reponse, disparait ; SSE `/evenements/flux` : `home` aux membres du groupe seulement (aucun evenement pour non-membre, en attente, autre groupe) ; la reponse n'emet `home` qu'au repondant ; ligne A la une = non repondu le plus recent.
- (5/5) Cloture : echeance +75 s -> exactement 1 notification SONDAGE_RESULTATS par membre actif (n = utilisateurs distincts = 66) ; rejeu (`resultsNotifiedAt` remis a NULL) -> aucun doublon (67 = 66 + 1 membre arrive depuis) ; crash simule (revendication perimee + 30 notifications supprimees) -> reprise par le balayage, 36 -> 67 sans doublon ; revendication recente non reprise ; rappel 24 h : une fois, non-repondants seulement (m1 exclu), rejeu sans doublon. Remarque mineure : un rejeu notifie aussi les membres arrives apres la cloture.
- (4/4) Passerelles : debat 409 NOT_FINISHED avant la fin, 403 membre, 403 PROJECT_CLOSED, 404 projet autre groupe/inexistant, 400 sans projectId, 6 appels paralleles -> 1 sujet (`created:true` une fois), resume sans nom, 3/5 = 60 % -> desaccord (non > 60), 4/5 -> 409 NO_DISAGREEMENT, seuil de groupe 80 pris en compte ; evenement : 409 avant fin, 403 membre, 409 NOT_DATES, option non retenue 400, 5 appels paralleles -> 1 evenement, date la plus proche parmi les ex aequo, meme projet.
- (5/5) Permissions : membre simple/non-membre/en attente/suspendu/admin d'un autre groupe : 403 sur creation, detail, reponse, resultats, liste, a-la-une, cloture, participants, parametres ; 401 sans session ; creation rattachee a un projet clos 403 PROJECT_CLOSED ; projet d'un autre groupe 404.
Total 30/35.

### 2. Regles et cas limites (23/25)
- (4/5) Horloge : `endsAt > now` strict en SQL et domaine, tests unitaires verts ; la borne exacte n'est pas atteignable en live. Heures Europe/Paris OK a l'affichage.
- (4/5) Validation : 1 et 11 options, doublons (casse, espaces, NFC/NFD), question vide/espaces/201, option 101, NUL, surrogate isole, controle U+0007, saut de ligne, JSON mal forme (`INVALID_JSON`), corps vide, option inexistante/autre sondage (404 OPTION_NOT_FOUND), choix multiple sur unique (400 MULTIPLE_NOT_ALLOWED), valeur invalide, 11 elements, Content-Type text/plain, ids NUL/longs : toutes 400/404 typees, aucun 500. XSS echappe (title, h1, fil d'Ariane, libelles). Defauts : U+202E (surcharge bidi) accepte dans la question ; une option composee d'un seul U+200B (invisible) acceptee ; longueurs comptees en unites UTF-16. Aucun controle d'Origin cote API (comme les tranches precedentes ; SameSite=Lax + JSON).
- (5/5) Plafonds : 40 creations paralleles -> exactement 20 creees, 10 `TOO_MANY_POLLS`, 10 `RATE_LIMITED` ; 22 sequentielles -> 20 + 2 refus. Limite de debit ~30/min effective.
- (5/5) Accueil : proxy TCP compteur de requetes Postgres entre une API de mesure et la base : 14 requetes applicatives (16 avec BEGIN/COMMIT) pour 1 groupe ET pour 20 groupes (40 sondages), 3 mesures chacune. Duree par defaut (5 j) et seuil de groupe pris en compte.
- (5/5) Non-regression : suite API complete verte (voir 4), SSE OK.

### 3. Integrite (13/15)
- (3/5) Unicite (poll,user) sous concurrence OK ; la modification anonyme "sans fuite" est mise en echec par xmin (premieres reponses).
- (5/5) Migrations : base vierge jetable creee, `prisma migrate deploy` : toutes appliquees, second deploy "No pending migrations", `migrate diff --exit-code` : "No difference detected", CHECK (9) et enums presents ; base supprimee, seule `laccord_dev` reste.
- (5/5) Notifications dedupliquees (dedupKey par objet), idempotence et reprise verifiees ci-dessus ; echec d'emission journalise sans annuler l'operation.

### 4. Technique (9/10)
- (4/4) `npm run typecheck` (api + tests) : code 0 ; `npm run check --workspace=web` : 733 fichiers, 0 erreur, 0 avertissement.
- (3/3) api vitest : 100 fichiers, 1361 tests verts (code 0) ; web 269 verts ; composants 220 verts, code 0, aucune "unhandled". ATTENTION : l'API suite est sensible aux connexions (max 100) : avec une API de dev et le web lances en parallele, elle a echoue (19 puis 39 echecs "trop de clients"), verte seule.
- (2/3) openapi : committe identique a la regeneration (git propre) et contient les 10 routes, mais `openapi-print.ts` porte `version: "0.9.0"` alors que `app.ts` annonce 0.11.0 (generator-state affirme 0.11.0). `mobile/` : 0 fichier modifie depuis 0851b78. Aucune dependance lourde ajoutee.

### 5. Accessibilite (14/15)
- (4/4) h1 unique, `aria-current="page"` unique, fieldset+legend "(obligatoire)", mention en texte.
- (4/4) Tableau de dates : 1 caption, 4 th col, 10 th row, 30 radios nommes "dimanche 25 octobre, 20 h 11 : Oui", erreur `role=alert` + focus sur le message, apres reponse `role=status` "Reponse enregistree..." et focus conserve sur le bouton (clavier).
- (4/4) Formulaire de creation : aucun champ sans nom accessible, erreur "La question est obligatoire." focalisee, ajout/suppression au clavier avec annonces ("Reponse 5 ajoutee.", "Reponse 1 supprimee. Il reste 4 reponses.") et focus sur un champ ; resultats en texte ("Non 1 personne, 100 %").
- (2/3) Cibles >= 44 px : 0 violation, contrastes calcules : 0 < 4,5:1, aucun debordement a 1280/640/375/320 px avec 10 libelles de 95 caracteres sans espace et question de 170 caracteres (6 pages). Retrait d'un point : le texte de secret affiche est inexact (voir critique) ; zoom 200 % verifie seulement via viewport 640 px.

## Total : 30 + 23 + 13 + 9 + 14 = 89/100

## A corriger
1. CRITIQUE : fuite xmin/ctid (ci-dessus). Corriger puis ajouter un test qui interroge `xmin` et `ctid`.
2. Majeur : refuser/normaliser les caracteres de format Unicode (U+200B..U+200F, U+202A..U+202E, U+2066..U+2069) dans questions et options ; refuser un libelle sans caractere visible.
3. Mineur : version OpenAPI 0.9.0 vs 0.11.0 ; suite API fragile face a la limite de connexions ; doublon de phrase "Les resultats sont visibles a la fin" dans la page anonyme ; un rejeu de diffusion notifie les membres arrives apres la cloture.

## Nettoyage
Serveurs (API 3201, web 3200, API de mesure 3202, proxy 5497/5498) arretes ; journaux /tmp supprimes ; code applicatif non modifie (git propre). Fichiers temporaires laisses dans `...\scratchpad\ev11\` (scripts, captures, journaux vitest) : a supprimer manuellement. Dans `laccord_dev` : 96 utilisateurs `ev11*@example.test`, 23 groupes `EV11 ...`, 113 sondages, ~12 000 notifications, 3 projets `EV11 ...`, un sujet et un evenement crees par les passerelles ; sondage D3 avec revendication de resultats artificiellement posee (sera repris par le balayage).
