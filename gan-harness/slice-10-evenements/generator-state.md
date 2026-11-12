# Generator State - Tranche 10 (evenements et agenda), iteration 002

Corrections du rapport de l'evaluateur (88/100) et des revues base de donnees / securite / TypeScript-Svelte. Un commit atomique par point (`git log d780c16..HEAD`). Aucune modification de `mobile/`, aucun push, aucun deploiement, `api/.env` jamais lu ni copie, `laccord_dev` jamais reinitialisee (3 migrations additives appliquees avec `migrate deploy`).

## Corrections (par priorite)
- **EVAL-1 JSON mal forme** : `defaultHook` commun d'`OpenAPIHono` + gestionnaire d'erreurs : 400 `INVALID_JSON` / `INVALID_INPUT` (message + liste `fields`) sur TOUTES les routes JSON ; plus de corps Zod brut. 413 -> `PAYLOAD_TOO_LARGE`.
- **EVAL-2 / SEC-m2 plafond atomique** : `createWithinQuota` (evenements ET annonces) = verrou consultatif par auteur (+ par groupe pour l'Urgent) pendant controle + ecriture. Plafond de 10 propositions ouvertes par auteur. Tests de concurrence sur Postgres reel (40 paralleles -> exactement 20).
- **EVAL-3** : la suite de composants sort en code 0 (la requete de test n'aboutit plus a `applyAction`, qui exige l'application SvelteKit montee).
- **EVAL-4 / TS-M1 focus** : le bloc mort est remplace par `$effect` + `tick()` et le repli `data-focus-fallback` de `keepFocus` ; le message `role=status` est toujours present pour les gestionnaires (il survit a la disparition des boutons). Mois precedent/suivant : `data-sveltekit-keepfocus` + region `status` annoncant le mois. Fleches entre jours (tabindex itinerant, Debut/Fin = lundi/dimanche).
- **EVAL-5** : le panneau « Propositions a traiter » ne montre/compte que les PROPOSE. Compteur d'accueil verifie par lecture (requete `status = 'PROPOSE'`).
- **EVAL-6** : `textSafety` refuse tous les controles C0/C1 (hors tabulation et sauts de ligne des textes longs), DEL, NEL ; titre/lieu refusent aussi la tabulation ; NEL = saut de ligne.
- **EVAL-7** : `SEQUENCE` = `contentRevision` (colonne), incrementee a chaque changement visible ou annulation ; `URL:` non echappee comme un TEXT ; OpenAPI « Laccord API » 0.10.1 ; espace manquant et ternaire corriges.
- **TS-M2 / DB-m1..m3 avis** : une publication non diffusee reste « Nouvel evenement » (pas de nouvelle revision) ; modifications rapprochees fusionnees (base `baseline` stockee, retour a l'etat initial = aucun avis) ; fenetre de calme 2 min (`noticeDueAt`, tache differee planifiee) ; echec partiel relance l'erreur (revendication liberee, tentative comptee, reprise sans doublon) ; `noticeAttempts` / `promuAttempts` : les lignes en echec passent apres les autres et sont abandonnees apres 8 echecs.
- **SEC-M2** : 3 avis de modification par heure et par evenement, au-dela la modification est enregistree SANS avis (`avisNonEnvoye` + message web) ; une seule tache pg-boss `event-reminder` par evenement et par heure (singletonKey, anciennes taches annulees).
- **TS-M3** : l'edition n'envoie que les champs reellement modifies (instantane `initial` poste par le formulaire) ; dates comparees a la seconde ; `requireFutureStart` seulement si l'instant change ; heure ambigue du retour d'automne = PREMIERE occurrence (code `parisLocalToUtc` corrige, test 02:30 le 25/10) ; heure inexistante (02:30 le 29/03) refusee avec un message ; « demain 18 h » sur le jour civil de Paris.
- **TS-M5** : la vue MOIS retient les evenements qui chevauchent le mois (API, Prisma et memoire) ; `buildMonthGrid` repartit un evenement multi-jours (« suite » les jours suivants) ; la vue envoie `limit=200` et dit a l'ecran si le plafond est atteint.
- **DB-M1** : les reponses de membres non ACTIFS sont ignorees (jointure SQL dans `listResponses`/`totalsFor`) ; `releaseSeatsOf` (appele par depart, exclusion, suspension via le port `MemberInactivityPort`) supprime leurs reponses aux evenements a venir et fait avancer la file ; filet `sweepInactiveSeats` dans le balayage. **Decision** : les reponses d'un membre qui revient ne sont PAS retrouvees (il repond de nouveau), ce qui garde l'invariant « jamais plus de placesMax ».
- **DB-M2** : file en memoire par evenement avant la transaction (aucune connexion tenue en attente), delai 4 s puis 503 `BUSY` + `Retry-After: 2` ; `connection_limit` documente dans `.env.example`. Test : au plus 1 transaction en attente du verrou (15 avant), 40 reponses simultanees + accueil < 2,5 s.
- **SEC-M1 / TS-M4** : `personnesMax` (5 par defaut, jusqu'a 20, jamais plus que les places) ; retrait d'une reponse ou d'un rang par l'organisateur/moderateur (route `DELETE .../reponses/{userId}`, journal `EVENEMENT_REPONSE_RETIREE`, notification, la file avance) avec boutons web ; liste d'attente **first-fit** (une entree trop grande est sautee et garde sa priorite) ; un inscrit qui augmente son nombre sans place est **refuse clairement** (il garde ses places).
- **SEC-m1** : NOMBRE -> LISTE interdit tant qu'il existe des reponses. **SEC-m3** : limite de debit par utilisateur (fenetre glissante en memoire, 30 reponses / 30 gestions par minute, 429 + `Retry-After`).
- **DB-m4** : annuler / valider / refuser passent par le verrou de l'evenement ; l'auteur retire sa proposition (`DELETE /agenda/evenements/{id}`) ; sortir un evenement d'un projet clos (`projectId: null`) est refuse.
- **DB / TS mineurs** : index `(groupId, status)` + partiel PROPOSE ; `findProjectsByIds` ; reponse directe efface `promuAt` ; test de fuseau de session Postgres (Europe/Paris, America/New_York, mutation verifiee) pour claimNotice/completeNotice/claimReminder ; creation/proposition : 201 meme si la relecture echoue ; `calendrier.ics` verifie `groupId` ; fuseau Paris et `defaultVisibility` factorises (contrat partage) ; `EventResponseButtons` resynchronise ; `CalendarGrid` : titre en infobulle et conteneur relatif ; assertions faibles de `events.test.ts` renforcees ; journal de moderation : libelle web du nouveau type.

## Migrations (nouvelles)
`20261020090000_slice10_iter2_evenements` (colonnes, CHECK, index), `20261020090100_slice10_iter2_journal_reponse_retiree`. Rejeu sur base vierge jetable `laccord_replay_x` (supprimee) : toutes appliquees, `migrate diff` vide.

## Commandes (resultats)
```
cd api && npx vitest run        # 93 fichiers, 1186 tests verts
cd api && npm run typecheck     # src + typecheck:tests : propre
cd web && npx vitest run        # 215 verts
cd web && npx vitest run --config vitest.component.config.ts   # 181 verts, code de sortie 0, aucune Unhandled Rejection
npm run check --workspace=web   # 0 erreur, 0 avertissement
cd web && npx vite build        # OK
cd api && npm run openapi:print # openapi/openapi.json regenere et commite
```

## Verification dans un VRAI navigateur (Chrome headless via playwright-core, API :3301 + web :3300, MAIL_DRIVER=console, donnees `iter2b-*` dans laccord_dev)
- Apres « Confirmer l'annulation » : `document.activeElement` = le `<p role=status data-gestion-status>` « L'evenement est annule... » (avant : BODY). Meme chose apres refus d'une proposition.
- « Mois suivant » puis Entree de nouveau : le focus reste sur le lien (« Mois suivant (decembre 2026) » puis « (janvier 2027) »).
- Calendrier : un seul arret de tabulation (jour courant) ; ArrowRight 20 -> 21 octobre, ArrowDown -> 28 octobre ; un evenement du 26 au 29 apparait sur les 4 jours.
- Panneau « Propositions a traiter (1) » avant le refus, absent apres.

## Non traite (sur consigne)
Pagination keyset de PASSES, index sur `repondreAvant`, utilisateurs supprimes (RESTRICT, pas de suppression de compte), oracle 403/404 sur les ids d'evenement.

## Non verifie / reserves
- La factorisation generique `claimAndDeliver` entre annonces et evenements n'a PAS ete faite (risque pour les tests de la tranche 9) : la mecanique reste dupliquee.
- `CalendarGrid` en ecran etroit : le titre reste masque visuellement (point repere + infobulle `title` + nom accessible complet), pas de libelle visible ; pas de test navigateur a 320 px dans cette iteration.
- Les boutons de retrait (reponse, proposition) et le message « avis non envoye » sont couverts en composants/actions mais n'ont pas ete rejoues en navigateur reel ; le plafond d'avis (3/heure) n'est pas atteignable via HTTP avec l'horloge reelle (fenetre de calme) : teste en domaine avec horloge injectee.
- Suspension : les reponses sont supprimees a l'application de la sanction ; une suspension posee hors `applySanction` ne serait pas reprise par le filet (il ne regarde que les membres non ACTIFS, pas les sanctions).
- La limite de debit est par processus (memoire) : non partagee entre plusieurs instances.
- Le retrait de reponse n'a pas de confirmation (R-412 non implemente dans l'application).
- Lecteurs d'ecran reels, Safari/Firefox, deploiement : non verifies. L'API de dev historique :3001 n'a pas ete redemarree.

# Generator State - Tranche 10 (evenements et agenda), iteration 001

Commits `feat/test(slice10)` depuis `fd4cc3d` (voir `git log fd4cc3d..HEAD`). Aucune modification de `mobile/`, aucun deploiement, aucun push, `api/.env` jamais lu ni copie. `laccord_dev` jamais reinitialisee (migration appliquee avec `migrate deploy`). Aucune dependance ajoutee (le `.ics` est genere a la main).

## Fait
- **Donnees** (migration `20261019200000_slice10_evenements`, rejouable) : `events`, `event_responses` (unique (evenement, utilisateur)), enums, 7 types de notification (`ADD VALUE IF NOT EXISTS`), `notifications.dedupKey` + unique (personne, cle), CHECK (fin > debut, places >= 1, date limite <= debut, liste d'attente => places, longueurs, personnes 1..20), index (groupId, startsAt), projet, organisateur, auteur, index partiels des balayages (avis a diffuser, rappels dus, promotions a notifier). FK : groupe CASCADE, projet SET NULL (l'evenement reste dans l'agenda), organisateur/auteur RESTRICT, reponses CASCADE.
- **Domaine pur** : `parisTime.ts` (Europe/Paris sans librairie, DST), `eventLifecycle.ts` (statut derive a horloge injectee, droits, visibilite, fenetre de reponse, veille, detail du changement), `eventSeats.ts` (places en personnes, liste d'attente FIFO stricte, promotion), `eventValidation.ts`, `eventIcs.ts` (RFC 5545).
- **Service** `eventService.ts` : creer / proposer / valider / refuser (motif obligatoire) / modifier / annuler (motif facultatif) / lire / agenda (a venir, passes, mois, propositions ; filtres projet et categorie ; pagination bornee 50, 200 pour un mois) / prochain evenement / repondre / participants / `.ics`. Tout ce qui touche aux reponses ou aux limites s'ecrit sous `pg_advisory_xact_lock` par evenement (`EventRepository.withSeatLock`) : lecture, decision du domaine, ecriture et promotions dans UNE transaction.
- **Notifications** (`eventNotifier.ts`) generalisant la tranche 9 : `emit({ dedupKey })` + `createOnceByKey` (unique en base). Avis (proposition, publication, modification avec detail, annulation, refus/decision) par **revision** : `noticeRevision` incrementee a chaque changement a notifier, diffusion revendiquee atomiquement, `noticedRevision` pose APRES l'emission, reprise apres crash par le balayage (revendication expirante 10 min), echec total = revendication liberee + relance planifiee, echec partiel journalise. Rappel de la veille : `rappelAt` (18 h a Paris la veille, calcule a la creation/au deplacement, `null` si deja passe), revendique atomiquement, cle de deduplication par `rappelAt` (un evenement deplace recoit un nouveau rappel a la nouvelle date, l'ancienne tache ne fait rien), annule/passe/deja envoye = rien, droits (membre actif non suspendu) relus a l'envoi. Promotion : `promuAt`/`promuNotifieAt`, balayage des promotions jamais notifiees. pg-boss : files `event-reminder`, `event-notice`, balayage `sweep-events` toutes les 5 min.
- **Routes** (`routes/events.ts`, OpenAPI regenere) : `POST/GET /groups/{id}/evenements`, `POST /groups/{id}/evenements/propositions`, `GET /groups/{id}/prochain-evenement`, `GET/PATCH /agenda/evenements/{id}`, `POST .../annuler|valider|refuser`, `PUT .../reponse`, `GET .../participants`, `GET .../calendrier.ics` (text/calendar, piece jointe, nom assaini, nosniff). Erreurs typees (`statusForError` sans cast), 429 au-dela de 20 creations/auteur/heure (5 propositions/heure pour un membre).
- **Accueil** : `EVENEMENT_REPONSE` (publie, inscription, `repondreAvant > now`, non repondu, hors organisateur, hors projet clos) et `EVENEMENT_VALIDATION` (propositions a valider, administrateurs et moderateurs actifs) ; SSE `home` (audience `MANAGERS` ajoutee a `HomeInvalidator`) ; requetes de l'accueil : 13 -> 15, constantes avec 1 ou 20 groupes (mesure).
- **Web** : agenda (liste groupee par mois, a venir puis « Passes » en lien, propositions, filtres GET projet/categorie, vue calendrier mensuelle en vrai tableau accessible + navigation par liens + liste alternative sous la grille), creation/proposition selon le role, modification, page evenement (reponses en groupe de boutons `aria-pressed`, champ « Nombre de personnes » etiquete, `role=status` toujours present, focus conserve, participants selon la visibilite, Itineraire, « Ajouter a mon agenda », annulation par bouton de deploiement avec motif, validation/refus), ligne « prochain evenement » de « A la une », section sur la page projet, entrees « Creer/Proposer un evenement » du « + » du groupe, route web `.ics` (relais, nom de fichier revalide).

## Decisions et ecarts a la spec (a lire)
- **Fuseau Europe/Paris** (jours, heures, mois du calendrier, veille). Sans heure de fin, un evenement dure **2 h** (statut derive, `DTEND`). `startsAt == now` = en cours ; fin == now = termine ; reponse possible strictement avant `repondreAvant` (ou le debut) : `== now` refuse.
- **Rappel** : 18 h la veille (heure de Paris). Cree/deplace apres cette heure : pas de rappel (la publication ou la modification a servi d'avis).
- **Inscription** : `inscriptionActive=false` => pas de reponses (information seule) ; places/date limite/liste d'attente exigent l'inscription ; liste d'attente exige une limite. Par defaut : inscription active.
- **Places** : seules les reponses « Je viens » occupent des places (en personnes) ; « Peut-etre » non. Liste d'attente **FIFO stricte** : la tete qui ne tient pas bloque les suivants (equite). Un inscrit qui augmente son nombre sans place garde son inscription (409 `EVENT_FULL`). Une demande plus grande que la limite totale est refusee tout de suite. Egalite d'horodatage : departage par identifiant.
- **Visibilite par defaut** : liste pour Fete, Sortie, Chantier ; nombre seulement pour Reunion et **Autre** (choix prudent, la doc ne tranche pas Autre). En `NOMBRE`, les noms ne sont meme pas lus pour un simple membre ; aucune notification ne contient de nom.
- **Droits** : creer/valider/refuser/modifier/annuler = administrateur ou moderateur actif ; l'organisateur gere le sien (meme simple membre apres validation) ; un administrateur « propose » = refuse (il publie). Un projet clos refuse creation, proposition, modification et validation ; repondre/annuler/lire restent possibles. Annuler = seulement un evenement publie non termine. L'organisateur n'a pas d'action « repondre » sur l'accueil.
- **Notifications** : jamais l'organisateur, jamais l'auteur du changement, ni la personne qui valide ; modification -> « Je viens »/« Peut-etre » ; **annulation -> aussi la liste d'attente** (ecart volontaire, les personnes en attente sont concernees) ; place liberee -> promus seulement.
- **Co-organisateurs, recurrence, photos, carte embarquee, taches « On a besoin de vous », compte rendu de reunion, liens publics** : non faits (hors perimetre, documente). Un seul organisateur.
- **Chemins d'API** : les routes d'un evenement sont sous `/agenda/evenements/{id}` car `/evenements/flux` est deja le flux SSE (une premiere version sous `/evenements/{id}` masquait le flux : trouve en verifiant dans le navigateur, regression couverte par un test).
- Requetes brutes de revendication : les parametres de date passent par `AT TIME ZONE 'UTC'` (colonnes `timestamp` sans fuseau, sinon decalage selon le fuseau de la session Postgres : trouve par un test d'integration en dev).
- Le test « Agenda : Bientot disponible » de la tranche 9 est supprime (page remplacee) ; les tests d'accueil comptant les requetes passent de 13 a 15.

## Commandes (resultats)
```
cd api && npx vitest run                                        # 85 fichiers, 1097 tests verts (888 avant la tranche)
cd api && npm run typecheck                                     # propre (src + typecheck:tests)
cd web && npx vitest run                                        # 26 fichiers, 196 tests verts (158 avant)
cd web && npx vitest run --config vitest.component.config.ts    # 13 fichiers, 164 tests verts (117 avant ; -1 ancien test Agenda)
npm run check --workspace=web                                   # 0 erreur, 0 avertissement
cd web && npx vite build                                        # OK
cd api && npm run openapi:print                                 # contrat regenere
rejeu des 21 migrations sur base jetable laccord_replay_x + migrate diff vide + index/CHECK/enum verifies, base supprimee
```
TDD : les modules purs (parisTime, eventLifecycle, eventSeats, eventIcs, eventValidation) ont ete ecrits avec leurs tests dans le meme increment (pas de rouge observe au prealable pour certains) ; les tests de service, de notifications, de routes et d'integration ont ete ecrits apres le code et ont revele plusieurs corrections reelles (voir les commits).

## Verification dans un vrai navigateur (Chrome headless pilote en CDP, API :3301 + web :3300, `MAIL_DRIVER=console`, donnees `s10-*@example.test`)
Creation par un administrateur (formulaire, redirection, message `role=status` focalise), reponse d'un membre (statut annonce, **focus conserve sur le bouton**, `aria-pressed`, nombre de personnes conserve), refus de place (alerte), agenda liste groupee par mois, calendrier (table, 7 en-tetes, cellule annoncee, lien 44 x 44 px), `.ics` (en-tetes et contenu), proposition d'un membre, erreur de formulaire (alerte focalisee), panneau « Propositions a traiter », action « 1 evenement propose a valider » sur l'accueil, validation (le proposant devient organisateur), ligne « A la une », section de la page projet, annulation avec motif (banniere « Annule » + motif), notifications recues. Aucun debordement horizontal a 390 px ni a 195 px (equivalent d'un zoom 200 %). Serveurs arretes ensuite.

## Non verifie / reserves
- Lecteurs d'ecran reels non testes ; contrastes non recalcules un par un (couleurs reprises de la charte, bandeaux a fort contraste) ; navigation clavier du calendrier = tabulation entre liens + liens de mois (pas de fleches entre jours).
- Envoi d'e-mail reel jamais verifie (pilote memoire/console). pg-boss reel non exerce pour les nouvelles files (taches testees par appel direct et balayage ; la planification `startAfter` n'est pas rejouee de bout en bout).
- Le correctif de focus apres annulation/validation (focus sur le message de resultat quand le bouton disparait) a ete ajoute apres l'observation « focus sur BODY » et n'a pas ete rejoue dans le navigateur.
- Mode `LISTE` : un membre voit les noms des inscrits et des « peut-etre » (choix de l'organisateur). `visibiliteParticipants` modifiable apres coup (NOMBRE -> LISTE revele les noms).
- Les reponses d'un utilisateur parti du groupe restent comptees dans les places (non purgees).
- Donnees de test laissees dans `laccord_dev` (utilisateurs `s10-*`, groupes « S10 Village ... », evenements, notifications ; evenements des tests d'integration comprises).

---

# Generator State - Tranche 9, iteration 2 (corrections du rapport de l'evaluateur, 92/100, et des revues base de donnees / securite)

Commits `docs/fix(slice9)` apres `e0027ba` (voir `git log e0027ba..HEAD`). Aucune modification de `mobile/`, aucun deploiement, aucun push, `api/.env` jamais lu ni copie. `laccord_dev` jamais reinitialisee (migrations appliquees avec `migrate deploy`).

## Corrections
- **EVAL-1 (500 sur NUL / surrogate isole)** : `domain/textSafety.ts` (`hasUnsafeTextChars`, `hasLineBreak`) ; `contract.ts` : `safeString`, titre/texte/`projectId`/`q` refuses avec une 400 typee ; identifiants de chemin (`groupId`, `announcementId`) en `safeString` ; le service refuse aussi (defense en profondeur). Web : `normalizeErrorBody` (un corps Zod `{success:false,error:{issues}}` donne un message lisible au lieu de `undefined`), validation du formulaire, recherche `q` invalide signalee (`role=alert`) sans appel API. Verifie en vrai (API + Chrome) : `q=%00`, titre/texte NUL, surrogate, chemin `%00` = 400 ; page web = message de validation.
- **EVAL-2 (focus perdu)** : `lib/keepFocus.ts` (`use:enhance` qui rend le focus au bouton apres `update()`, SvelteKit le remet sinon sur `<body>` apres une action reussie) sur « J'ai lu » et Epingler/Desepingler ; apres la redirection d'un retrait (liste) et d'une publication (detail) le focus va sur le message `role=status` (`tabindex=-1`). Verifie dans Chrome reel (CDP) : le focus reste sur le bouton (BUTTON, plus BODY), puis sur le `p[role=status]` apres retrait. **Defaut supplementaire trouve en le verifiant en vrai** : `FormErrorFocus` ne focalisait jamais l'alerte d'un formulaire en erreur (SvelteKit publie `page.form` un tick AVANT de donner `form` a la page : l'alerte n'existe pas au premier essai) ; essais bornes (30 x 16 ms), corrige et verifie en vrai.
- **EVAL-3 (e-mail vide)** : `notificationService.emit` ne met en file ni ne pose `emailEnvoyeAt` sans adresse exploitable (vide, espaces, sans `@`...), pour tous les types, meme avec `forceEmail`.
- **DB-M1/M2 + SEC-M2 (notifications perdues)** : `announcements.notifyClaimedAt` + `notifiedAt` pose APRES l'emission ; revendication expirante (`NOTIFY_CLAIM_RETRY_MS` = 10 min) reprise par `sweepDue` / `publishDue` ; `notifications.announcementId` + unique `(userId, announcementId)` (NULL distincts : equivalent d'un unique partiel) + `createForAnnouncementOnce` (un rejeu ne cree ni doublon, ni evenement temps reel, ni second e-mail) ; `emit` en `allSettled` par destinataire, journalise, `NotificationEmitError` agregee ; echec partiel = journalise + annonce terminee, echec TOTAL = revendication liberee + exception remontee (retry pg-boss) ; a la creation un echec total n'annule pas la publication (relance planifiee a +30 s, le balayage rattrape) ; le balayage continue apres l'echec d'une annonce. Tests memoire et Postgres reel (crash simule entre revendication et emission, rejeu, echec partiel/total, unicite sous concurrence x12).
- **SEC-M1** : `publishDue` relit l'adhesion de l'auteur (`findMembership(..., now)`, suspension comprise) et applique `canPublishAnnouncement` avec les parametres ACTUELS du groupe ; sinon aucune notification ni e-mail, l'annonce est retiree par le systeme (`retireeParUserId` NULL) et une entree `ANNONCE_RETIREE_SYSTEME` est ecrite au journal. Choix : retrait (plutot que degrader le forcage) ; un auteur parti avant l'heure voit aussi son annonce programmee retiree.
- **SEC-m1** : plafonds 5 Urgent / groupe / 24 h et 20 annonces / auteur / heure (fenetres glissantes, horloge injectee, annonces retirees comprises), erreur `TOO_MANY_ANNOUNCEMENTS` -> 429 (creation et passage en Urgent par modification, declare dans OpenAPI) ; entree `ANNONCE_URGENTE_PUBLIEE` au journal a la creation (ou au passage en) Urgent.
- **SEC-m2** : `canSeeReaders` = administrateur/moderateur actif (un auteur retrograde perd « Vu par N » et la liste des non-confirmes, `readers` refuse en 403).
- **SEC-m3** : titre sans `\r \n U+2028 U+2029` (Zod + service), et objet d'e-mail neutralise (`singleLine`).
- **SEC-m4/m5** : `isValidId` sur `params.id` ET `announcementId` au debut de chaque action (confirmerLecture, epingler, desepingler, retirer, publier, enregistrer, parametres annonces) et de la route `vue` ; redirections encodees.
- **DB-m5** : index partiel `announcements("publishAt") WHERE "notifiedAt" IS NULL AND "retireeAt" IS NULL` (SQL brut), remplace `(notifiedAt, publishAt)` ; Prisma ne signale aucune derive (`migrate diff` vide), plan d'execution teste. **DB-m6** : l'accueil trie `niveau desc` puis `publishAt` avant la troncature a 100 (test : 105 annonces recentes + 1 Urgent ancienne). **DB-m7** : FK `createdByUserId` (RESTRICT) et `retireeParUserId` (SET NULL) + index `retireeParUserId` ; posees `NOT VALID` (sinon la migration echouait sur 2 annonces orphelines de tests dans `laccord_dev` ; je n'ai rien supprime) : elles s'appliquent a toute nouvelle ligne, les anciennes ne sont pas verifiees (`VALIDATE CONSTRAINT` possible sur une base saine). Ecart documente avec le reste du schema (la plupart des colonnes d'auteur n'ont pas de FK).
- **Mineurs de l'evaluateur** : onglet « Retirees » (administrateurs et moderateurs, section `RETIREES` de l'API) ; `?projet=zzz` (projet inconnu ou d'un autre groupe) ignore au lieu de 403 ; refus de creation « Vous ne pouvez pas publier d'annonce dans ce groupe. » ; « Retirer l'annonce » = bouton de deploiement (bordure, icone, 48 px, `aria-expanded`/`aria-controls`, panneau visible sans JavaScript) ; libelle « Accusé de lecture » (plus de doublon « Confirmation de lecture »). Libelles du journal de moderation pour les 2 nouveaux types.

## Migrations (nouvelles)
`20261019100000_slice9_iter2_notification_reprise`, `20261019100100_slice9_iter2_journal_annonce_retiree`, `20261019100200_slice9_iter2_journal_annonce_urgente`, `20261019100300_slice9_iter2_index_partiel_fk_auteurs`. Rejeu des 19 migrations sur la base vierge jetable `laccord_replay_x` : OK, `migrate diff` vide, index et FK presents, base supprimee.

## Commandes (resultats)
```
cd api && npx vitest run                                        # 75 fichiers, 888 tests verts
cd api && npm run typecheck                                     # propre (src + typecheck:tests)
cd web && npx vitest run                                        # 24 fichiers, 158 tests verts
cd web && npx vitest run --config vitest.component.config.ts    # 12 fichiers, 117 tests verts
npm run check --workspace=web                                   # 682 fichiers, 0 erreur, 0 avertissement
cd web && npx vite build                                        # OK
cd api && npm run openapi:print                                 # contrat regenere et commite, git status propre ensuite
```

## Verification dans un vrai navigateur (Chrome headless pilote en CDP, API :3301 + web :3300, donnees `s9it2-*@example.test` creees dans laccord_dev)
Membre : « J'ai lu » (focus reste sur le bouton, statut annonce). Administrateur : Epingler / Desepingler (focus reste), bouton de deploiement 48 px, retrait puis redirection (focus sur `p[role=status]`), onglet Retirees, `q=%00`, `?projet=zzz`, titre avec NUL (message de validation, focus sur l'alerte). Serveurs arretes ensuite. J'ai force `MAIL_DRIVER=console` pour ces serveurs (le `.env` de dev est en SMTP : eviter tout envoi reel par le balayage).

## Non traite (sur consigne)
Recherche ILIKE sans pg_trgm, pagination par offset, purge / retention des vues et confirmations, « bloc A la une vide disparait » non rejoue en navigateur.

## Non verifie / reserves
- Lecteurs d'ecran reels non testes ; contrastes, zoom 200 % et 375 px non remesures dans cette iteration (seuls les parcours ci-dessus ont ete rejoues dans Chrome).
- Envoi d'e-mail reel jamais verifie (pilote memoire / console seulement).
- Les 2 annonces orphelines de `laccord_dev` restent non validees par la FK `NOT VALID` ; plafonds de debit non atomiques sous rafale concurrente (controle puis ecriture) ; `ANNONCE_URGENTE_PUBLIEE` est inscrit a la creation (pas a l'heure effective d'une publication programmee).
- Seul le domaine des annonces valide NUL / surrogates : les autres routes (groupes, projets...) n'ont pas ete auditees pour ce meme 500.
- Donnees de test laissees dans `laccord_dev` (utilisateurs `s9it2-*`, groupe « S9 it2 ... », annonces ; annonces des tests d'integration comprises).

---

# Generator State — Tranche 9 (annonces et bloc « A la une »), reprise apres interruption reseau

Commits `feat/test/fix(slice9)` depuis `2b1080b` (voir `git log --oneline 2b1080b..HEAD`). Aucune modification de `mobile/`, aucun deploiement, aucun push.

## Fait
- Modele + migration rejouable (`20261018192525_slice9_annonces`, enum `ANNONCE_PUBLIEE`), statut derive a horloge injectee, droits, tri de la une ; service, depot Prisma (revendication atomique, recherche a jokers echappes), tache pg-boss differee idempotente, 11 routes + OpenAPI, accueil (action attendue, ligne « Annonce urgente : ... », requetes constantes), pages web (a la une, liste/archives/filtres, creation/modification avec confirmation urgente, detail « J'ai lu »/« Vu par », page projet, parametres + compteur Urgent 30 j, agenda « Bientot disponible »).
- Reprise : les modifications non commitees de l'agent precedent ont ete relues et commitees en 6 commits atomiques : test du membre suspendu (refuse partout, sanction expiree), `componentSetup.ts` (charge utile SvelteKit pour les tests de composants), formulaire qui conserve la saisie (`update({ reset:false })`), espace entre niveau et titre, message de retrait en `role=status` sur la liste (`?retiree=1`), action rapide « Publier une annonce » sur la page du groupe. Un test de composant ajoute pour le message de retrait.

## Verification contre la spec/grille (audit de la couverture existante, aucun manque fonctionnel trouve)
Couvert par des tests : publication immediate/programmee, niveaux, forcage e-mail Urgent (preference generale et par groupe `AUCUNE`, jamais sans adresse), confirmation urgente API (`URGENT_CONFIRMATION_REQUIRED` 400) et web (etape de confirmation, Echap, focus), « J'ai lu » idempotent, action attendue, « Vu par X », archivage aux bornes (`endsAt == now`, `publishAt == now`), filtres/recherche (jokers, quotes), epingle/retrait/modification, parametres + compteur 30 j (admin seulement), projet clos, permissions negatives (membre, en attente, suspendu, autre groupe), SSE `home`, tache pg-boss reelle (double envoi = une notification, retiree = rien), unicite sous concurrence reelle (20 appels), accueil 13 requetes constant 1 vs 20 groupes, liste sans N+1, a11y (niveau en premier, role=status, FormErrorFocus global, `.standalone-link`, `overflow-wrap`).

## Commandes (resultats)
```
cd api && npx vitest run                                        # 75 fichiers, 842 tests verts
cd api && npm run typecheck                                     # propre (src + typecheck:tests)
cd web && npx vitest run                                        # 23 fichiers, 142 tests verts
cd web && npx vitest run --config vitest.component.config.ts    # 11 fichiers, 105 tests verts
npm run check --workspace=web                                   # 678 fichiers, 0 erreur, 0 avertissement
cd web && npx vite build                                        # OK
cd api && npm run openapi:print                                 # aucune difference (git status propre)
rejeu des 16 migrations sur base jetable laccord_replay_x + migrate diff vide, base supprimee
```

## Non verifie / reserves
- Aucun parcours navigateur reel (Playwright/Chromium) rejoue pour cette reprise : l'a11y et les pages sont couvertes par tests jsdom ; contrastes, cibles 44 px, zoom 200 % et debordement a 375 px non remesures dans un vrai navigateur.
- Lecteurs d'ecran reels non testes. L'envoi reel d'e-mails n'est verifie qu'avec le pilote memoire.

---

# Generator State — Tranche 8, iteration 003 (corrections du rapport de l'evaluateur, 94/100)

Commits apres le rapport `docs(slice8): rapport de l'evaluateur` (voir `git log --oneline`). Aucune modification de `mobile/`. Aucun deploiement, aucun push.

## Corrections de l'iteration 003
- **M1 actions attendues en direct** : nouvel evenement SSE `home` (`RealtimeEvent` + schema `pgListen`), emis par `domain/homeInvalidation.ts` (`createHomeInvalidator`, destinataires recalcules depuis les adhesions ACTIVES du groupe ; `audience: "ADMINS"` et `onlyUserIds` ne font que restreindre ; un echec de diffusion est journalise, jamais propage). Cables (dependance optionnelle `homeInvalidator`) : ouverture du vote d'interet et du debat (membres), vote d'interet / vote final (le votant seul), approbation du compte rendu = ouverture du vote final (membres), designation et reponse de responsable (la personne concernee), demande d'adhesion / annulation / acceptation / refus (administrateurs), cloture et reouverture de projet (membres). Web : `notificationsStream` ecoute `home` (met a jour `lastHomeEvent` sans toucher au compteur de la cloche) ; l'accueil recharge aussi toutes les 60 s tant que l'onglet est visible (rien en arriere-plan) en plus du rechargement au retour d'onglet. Tests : unitaire, cablage (memoire), Postgres reel + LISTEN/NOTIFY reel + sseHub (membre actif et admin recoivent ; en attente, ancien membre, non-membre et membre d'un autre groupe ne recoivent rien ; un refus metier n'emet rien), composants (sondage, onglet cache, demontage).
- **M2 API injoignable** : `lib/server/networkError.ts` (`isNetworkError`, message commun) ; `+layout.server.ts` renvoie `apiDown: true` sur `/groupes` (la page atteint son etat d'erreur « Reessayer ») et leve `error(503)` ailleurs ; `handleError` (hooks) donne le meme message pour une action ou route serveur ; `apiFetch` a maintenant un delai de 15 s (sauf quand l'appelant fournit son signal, ex. flux SSE) ; `+error.svelte` (titre, `role=alert`, bouton « Reessayer », repere `main` si la mise en page n'existe pas) et `src/error.html` en francais. Verifie en vrai : build adapter-node avec `API_BASE_URL` vers un port ferme : `/groupes` 200 avec « Reessayer », `/projets/p1` 503 avec le titre « Le service est momentanement indisponible ».
- **M3 pages refusees** : `groupes/[id]/+layout.server.ts` est le point de controle (non-membre / ancien membre / invitation : 404 neutre ; demande en attente : seule la page du groupe ; suspendu : 403 sauf `mes-sanctions` et `quitter`) ; layouts projet et sujet : 404 neutre (l'API repond 403 pour non-membre ET suspendu, on ne les distingue pas) ; page du groupe : 403 quand l'API refuse (suspension par sanction, statut stocke inchange) avec lien « Voir mes sanctions » ; 403 pour un membre sans le role sur inviter, membres, projets/nouveau, moderation, cloturer, rouvrir. Les anciens etats « inconnu » / « suspendu » de la page du groupe et les pages « forbidden » de cloturer/rouvrir sont supprimes. Tests de statut (`tests/accessGuards.test.ts`).
- **M4 debordement** : `overflow-wrap: anywhere` sur `main` (herite par tous les textes) et `main :global(*) { min-width: 0 }`. Mesure reelle dans Chrome headless sur une page statique reproduisant la structure (flex + 600 « W » a 375 px) : 18735 px de debordement sans la regle, aucun avec. Test automatise = verification de la regle CSS (jsdom ne calcule aucune mise en page).
- **(a)** classe commune `.standalone-link` (inline-flex, min-height 44 px) sur 40 liens autonomes ; test qui interdit un lien seul dans son paragraphe sans la classe. **(b)** `FormErrorFocus` (dans la mise en page) deplace le focus sur le premier `main [role=alert]` (`tabindex=-1`) quand `page.form` porte une erreur. **(c)** `/groupes?depart=1` apres un depart : « Vous avez quitte le groupe. » dans le `role=status`. **(d)** 403 `PROJECT_CLOSED` documente sur 51 routes d'ecriture du contrat (description de la reponse 403, le schema d'erreur reste commun) ; signalement et masquage exemptes ; contrat regenere. **(e)** le point sr-only supprime (les enfants du flex sont des blocs distincts). **(f)** `plural` : zero au singulier (« 0 sujet realise »), carte d'un projet clos « sujets non termines », lien « Rejoindre » unique sur l'accueil vide, bouton « Proposer un sujet » en double retire de la page projet (le « + » reste). **(g)** choix documente dans `hooks.server.ts`.

## Verification (iteration 003)
```
cd api && npx vitest run                                        # 69 fichiers, 710 tests verts
cd api && npm run typecheck                                     # exit 0
cd web && npx vitest run                                        # 20 fichiers, 111 tests verts
cd web && npx vitest run --config vitest.component.config.ts    # 10 fichiers, 68 tests verts
npm run check --workspace=web                                   # 644 fichiers, 0 erreur, 0 avertissement
cd web && npx vite build                                        # OK
cd api && npm run openapi:print                                 # contrat regenere et commite
```

## Non verifie / reserves (iteration 003)
- Aucun parcours navigateur complet rejoue (pas de serveurs de dev lances, pas de Playwright dans le depot) : seuls le debordement (page statique, Chrome headless) et l'API injoignable (build node + curl) ont ete verifies pour de vrai. Le flux SSE `home` est verifie de bout en bout jusqu'au `sseHub` (Postgres reel) mais pas dans un navigateur.
- Evenement `home` non emis pour les transitions paresseuses (echeance d'un vote depassee : l'accueil calcule deja l'action comme disparue a la lecture, le sondage de 60 s la rattrape) ni pour une sanction de suspension (le sondage / retour d'onglet la rattrape).
- Un suspendu par sanction (statut stocke Actif) voit /groupes/[id]/parametres (statut stocke) : seules les pages qui appellent l'API (groupe, membres, projet, sujet) le renvoient en 403.
- Des branches `forbidden` des sous-pages de sujet / projet sont devenues inatteignables (la mise en page leve 404 avant) ; laissees en place.
- Fenetre de course cloture / ecriture hors votes (documentee) et enchainement Caddy / `ORIGIN` : non traites sur consigne.

---

# Generator State — Tranche 8, iteration 002 (correctifs de revue)

Les sections de l'iteration 001 (ci-dessous) restent valables ; ce bloc liste ce qui a change. Commits `fix(slice8): ...` apres `3ffc0f8` (voir `git log 3ffc0f8..HEAD`). Aucune modification de `mobile/`. `gan-harness/feedback/feedback-001.md` (rapport partiel d'un evaluateur interrompu) n'a ni ete lu ni commite : il reste modifie dans l'arbre de travail, comme a l'arrivee.

## Corrections de l'iteration 002
- **DB-M1 derniere garde administrateur** : helper `repositories/groupMembershipLock.ts` (`lockGroupMembership`, `hasOtherActiveAdmin`) utilise par `leaveMembershipUnlessLastAdmin`, `excludeMembership` (leve `LastAdminError`) et `updateMembershipStatus` (retrait d'un administrateur Actif). `moderationService.applySanction` fait l'exclusion AVANT de creer la sanction et renvoie `LAST_ADMIN` (409, ajoute a l'OpenAPI) sans sanction ni journal. Tests Postgres deterministes : l'ecriture doit ATTENDRE le verrou du groupe puis refuser ; plus une course reelle quitter/exclure.
- **DB-M2** : index `notifications(userId, groupId, createdAt DESC)` (migration `notifications_user_group_created_idx`), derniere notification par groupe via `LEFT JOIN LATERAL ... LIMIT 1` partant des memberships.
- **DB-M3** : `loadHomeFacts` = une seule `$transaction` batch (une connexion, requetes en serie) : BEGIN + 10 lectures (memberships + son include de groupe = 2) + COMMIT = **12 requetes, constant** (1 ou 20 groupes), mesure en test. Les groupBy (compteurs) sont devenus des `$queryRaw` pour garder le typage du batch.
- **DB-M4 / SEC-5** : `repositories/projectWriteGuard.ts` : `SELECT ... FOR SHARE OF projects` + controle `status='EN_COURS'` dans la transaction d'ecriture de `upsertVoteInteret`, `ChoixRepository.upsertVote`, `VoteFinalRepository.upsertVote` (`ProjectClosedError` -> `PROJECT_CLOSED`). Test : une cloture non validee tient le verrou, le vote attend puis est refuse. **Fenetre restante documentee dans `permissions.ts`** : toutes les autres ecritures (arguments, questions, problemes, options, points d'accord, comptes rendus, realisations, sujets) restent protegees par la seule garde lecture-puis-ecriture non atomique (quelques ms).
- **SEC-1** : `web/src/lib/server/apiPath.ts` (`u` gabarit etiquete qui applique `encodeURIComponent` a chaque valeur, `withQuery`, `isValidId` = `/^[A-Za-z0-9_-]{1,64}$/`) ; les chemins de `api.ts` passent par `u`/`withQuery` (un test lit le source et interdit tout gabarit de chemin non encode) ; identifiants valides (400 sans appel API) dans les actions de l'accueil, de la page groupe, de `/membres` et `groupes/[id]/lu`. Les autres actions (`argumentId`, etc.) ne sont PAS validees par regex mais sont encodees par `u`.
- **SEC-2** : `joinViaInvitation` refuse (`REQUEST_REFUSED`, 403, message neutre, aucune notification) une demande refusee depuis moins de 30 jours (`REFUSAL_COOLDOWN_DAYS`, horloge injectee) ; un depart volontaire peut revenir tout de suite.
- **SEC-4** : `hooks.server.ts` + `lib/server/originGuard.ts` : toute methode non sure doit avoir `Origin` = origine de l'app, ou, sans `Origin`, `Sec-Fetch-Site` absent / `same-origin` / `none` (couvre `POST /groupes/[id]/lu` sans corps).
- **SEC-6** (choix : coherence plutot que droit de marquer lu) : bloc d'un groupe suspendu = `nouveautes: 0`, indicateur AUCUN, pas d'epingle affichee (la ligne d'epingle en base est conservee) ; son menu ne propose ni « Marquer comme lu » ni epingle.
- **TS-M1** : marquage `lu` de la page groupe en `$effect` sur une valeur primitive derivee (`openedGroupId`), `AbortController` au nettoyage ; test A -> B (second POST, premier annule) et pas de re-POST pour le meme groupe.
- **TS-M2, m1, m2, m3** : accueil : store `lastHomeEvent` (un nouvel objet a chaque evenement SSE, y compris quand le compteur ne change pas), **un seul canal** de rechargement (`reload`, plus d'`invalidateAll` au retour d'onglet), requete precedente annulee, `generatedAt` expose par `+page.server.ts`, snapshot plus ancien que les donnees serveur ignore, `pendingFresh` remis a null a chaque nouveau `data.groupes`, `sameGroup` / `hasMeaningfulChange` (plus de JSON.stringify), pas d'annonce pour un simple changement de `derniereActiviteAt`. 7 tests de la page.
- **TS-m4** : le `<fieldset disabled>` est remplace par l'action `readOnlyForms` : seuls les formulaires POST hors liste blanche sont desactives ; restent actifs signaler / masquer (`signalerArgument`, `signalerProbleme`, `masquerCommentaire`) et les formulaires GET. `getSujetOnce` / `getProjectOnce` (cache par requete, `WeakMap` sur l'event) : layout + page ne lisent plus le sujet / projet qu'une fois. Limite : la desactivation se fait cote client (MutationObserver) ; avant hydratation ou sans JavaScript les formulaires de contribution d'un projet clos restent soumis (l'API refuse avec `PROJECT_CLOSED`).
- **TS-m6** : `AuthRepository.findUsersByIds` ; participants, `members/names` et `membership-requests` lisent les utilisateurs en une requete (test de comptage).
- **TS-m7** : `refuseMembership` : un echec de notification est journalise sans annuler le refus ; `cancelMembershipRequest` : si plus aucune demande n'est en attente, les notifications `NOUVELLE_DEMANDE_ADHESION` du groupe sont marquees lues (`markTypeReadForGroup`) ; s'il en reste, elles restent (la liste n'est pas vide). Limite : la notification n'identifie pas le demandeur, donc on ne cible pas une demande precise.
- **TS-m10** : `svelte` ^5.25.0 (web/package.json + package-lock.json ; version installee 5.57.2 inchangee) ; `accueil/donnees` journalise les erreurs non-ApiError et envoie `Vary: Cookie`.
- **DB-mineurs** : (a) CHECK `projects_closed_consistency` (migration ecrite a la main ; `migrate dev` ne signale aucune derive) ; (b) FKs de `group_pins` en `ON DELETE CASCADE` ; (c) `pinToTop` verifie l'appartenance Actif/Suspendu sous le verrou des epingles (retourne `null` sinon, soit 403), depart et exclusion retirent l'epingle (ordre des verrous : groupe puis epingles, documente dans `pinLock.ts`), `pruneOrphans` en SQL (`DELETE ... NOT EXISTS`) ; (d) `move()` echange dans le tableau puis reecrit les positions par index (repare trous et doublons, teste).

## Verification (iteration 002)
```
cd api && npx vitest run                                        # 65 fichiers, 693 tests verts
cd api && npm run typecheck                                     # propre
cd web && npx vitest run                                        # 15 fichiers, 83 tests verts
cd web && npx vitest run --config vitest.component.config.ts    # 8 fichiers, 50 tests verts
npm run check --workspace=web                                   # 635 fichiers, 0 erreur, 0 avertissement
cd web && npx vite build                                        # OK
rejeu des 14 migrations sur base jetable laccord_replay_x + migrate diff vide + contrainte CHECK presente, base supprimee
npm run openapi:print                                           # contrat regenere
```
Note d'environnement : le Postgres de dev (:5433) etait arrete a mon arrivee ; je l'ai redemarre avec `pg_ctl` (cluster `.devdata/pgcluster`, non reinitialise). `prisma generate` a fonctionne cette fois (aucun serveur de dev ne tournait) : le moteur Prisma est a jour. Aucun serveur de dev n'est lance : `cd api && npm run dev` puis `cd web && npm run dev` avant evaluation.
Un enregistrement de test (projet « P » cree par mon propre test de CHECK avant que la contrainte existe) a ete remis a l'etat EN_COURS dans `laccord_dev` pour permettre la migration.

## Non traite volontairement (sur consigne)
- `closedByUserId` sans FK (coherent avec `createdByUserId`) ; oracle 403/404 sur ids de projet (cuid non enumerables) ; `CREATE INDEX` non CONCURRENTLY (tables petites) ; duplication de `calendarDay` web/api ; m9 : la ligne d'information EVENEMENT affiche la derniere notification meme lue — la fiche `doc/interface-ecran-accueil.md` (l.59) dit « a defaut le dernier evenement », laisse tel quel.

## Non verifie / reserves (iteration 002)
- Aucun test dans un vrai navigateur n'a ete rejoue pour cette iteration (ni Chromium, ni serveurs lances) : les comportements de page sont couverts par des tests de composants jsdom (accueil, page groupe, bloc, formulaires en lecture seule). L'enchainement hook d'origine + proxy Caddy (`ORIGIN`) n'a pas ete teste en conditions reelles.
- La garde d'exclusion / statut ne compte que les administrateurs au statut STOCKE Actif : un administrateur suspendu par sanction (statut stocke inchange) compte comme administrateur.
- Le depart / l'exclusion retirent l'epingle ; `updateMembershipStatus` (setter brut, surtout utilise par les tests) ne le fait pas : `pruneOrphans` rattrape a l'action suivante.
- Le test de course « quitter vs exclure » (Promise.all) peut passer sans verrou ; ce sont les tests « attend le verrou » qui sont deterministes (je n'ai pas fait de mutation en retirant le verrou pour le constater, mais sans verrou l'ecriture se termine avant la liberation et l'assertion `settled` echoue).
- Le test du hook d'origine (SEC-4) et celui de `slice8Actions` ont ete ecrits avec/apres l'implementation : seul le test d'actions a ete vu en echec avant le correctif.

---

# (Historique) Generator State — Tranche 8 (navigation web, accueil, groupe, projet), iteration 001

Base : tranches 1 à 7 en production. Aucune modification de `mobile/`. Commits atomiques `feat(slice8): ...` / `fix(slice8): ...` (voir `git log c36710c..HEAD`).

## What Was Built

### API (api/)
- **Migration `20261015142827_slice8_navigation`** : `ProjectStatus` (EN_COURS/CLOS) + `closedAt` + `closedByUserId` sur `projects` ; table `group_pins` (unique `(userId, groupId)`, index `(userId, position)` et `(groupId)`) ; `memberships.refuseAt` / `refusVuAt` ; index `projects(groupId, status)` (remplace `projects(groupId)`) et `responsables(userId, statut)`. Rejeu complet verifie sur base jetable `laccord_replay_*` (11 migrations appliquees, `prisma migrate diff` vide), base supprimee ensuite.
- **Clôture de projet** (R-320 a R-322) : `POST /projects/{id}/close` et `/reopen` (administrateur ou moderateur actif, transitions conditionnelles `closeProjectIfOpen` / `reopenProjectIfClosed`, 409 si deja dans l'etat). `Sujet.projectClosedAt` est derive par `SujetRepository` (jointure sur le projet). Garde centrale `isSujetReadOnly` / `PROJECT_CLOSED_MESSAGE` dans `domain/permissions.ts`, appliquee apres le controle d'appartenance dans **53 methodes d'ecriture** (sujet, argument, question, probleme, choix, point d'accord, compte rendu, vote final, realisation). `PROJECT_CLOSED` est renvoye en **403** avec le code explicite dans le corps. Test systemique `projectReadOnly.systemic.test.ts` : chaque methode avant cloture (jamais PROJECT_CLOSED), apres cloture (toujours), non-membre (FORBIDDEN, rien revele), apres reouverture.
- **Quitter / annuler / refuser** : `POST /groups/{id}/quitter` (atomique, verrou consultatif par groupe, `LAST_ADMIN` -> 409 avec message explicite, jamais zero administrateur meme en concurrence) ; `POST /groups/{id}/demande/annuler` ; `POST /groups/{id}/members/{mid}/refuse` (notification ADHESION_DECISION/REFUSEE) ; `POST /groups/{id}/demande/refus-vu` (message unique puis le bloc disparait). Un ancien membre (depart volontaire ou refus) peut refaire une demande par invitation (retour a EN_ATTENTE/MEMBRE) ; un exclu reste refuse (R-1257).
- **Epingles** : `POST /groups/{id}/epingle`, `/desepingle`, `/epingle/monter`, `/epingle/descendre`. Positions denses 0..n-1 par utilisateur, ecritures sous verrou consultatif par utilisateur (transaction) ; epingles orphelines purgees avant chaque action ; monter/descendre aux bornes = `moved:false` sans erreur, groupe non epingle = 409.
- **Accueil** : `GET /accueil` (une lecture agregee, **10 requetes constantes** mesurees avec 1 ou 20 groupes). Calcul pur `domain/homeLifecycle.ts` (horloge injectee) : actions attendues derivees (vote d'interet ouvert non vote, vote final ouvert non vote, designation de responsable en attente, demandes d'adhesion pour un administrateur actif ; echeance depassee, projet clos, membre suspendu ou non actif = aucune action), ligne d'information (action la plus urgente, sinon dernier evenement, sinon « Aucune nouveaute »), « se termine aujourd'hui/demain/dans N jours/le 30 octobre » en jours calendaires a Paris, indicateurs R-230 (actions seules si les deux) et R-231 (« 99+ », texte accessible exact), tri R-220 (epingles par position, puis groupes avec action par echeance, puis activite recente, puis demandes en attente, puis refus a acquitter). Aucun contenu de vote expose.
- Routes annexes : `GET /groups/{id}/participants` (membres actifs + role), `GET /projects/{id}/a-faire` (carte « A faire pour vous »), `GET /groups/{id}/projects` enrichi (statut, resume `enCours/valides/refuses`, `actionsAttendues`, `ligneAction`), `Sujet.projectClosedAt` dans les reponses.
- `openapi/openapi.json` regenere (`npm run openapi:print`), titre/version 0.8.0.

### Web (web/)
- **Mise en page globale** : en-tete (nom, « Mes groupes » avec `aria-current`, cloche, avatar a initiales vers les parametres, deconnexion), fil d'Ariane (`nav aria-label`, `aria-current="page"`), lien d'evitement fonctionnel, `main#contenu tabindex=-1`, pied de page, bandeau hors ligne (`role=status`), squelettes de chargement de l'accueil. Cloche = composant `NotificationBell` (flux SSE existant, annonce temporisee, alignement sur le compteur serveur apres action).
- **Accueil** (`/groupes`, inchangee comme adresse) : blocs de groupe (initiale coloree, nom, ligne d'information, indicateur forme+couleur+texte), menu « ⋯ » accessible (marquer comme lu, epingler/desepingler, monter/descendre, parametres de notification ; pas de « Quitter », R-242), clic droit, etats vide / demande en attente (grise, non cliquable, annulation) / refusee (message unique + « J'ai compris ») / erreur (« Reessayer ») / chargement ; mise a jour en direct sans reordonner (R-222 : `mergeHomeUpdate`, bouton « Actualiser la liste », application au retour sur l'ecran) ; saisie d'un lien ou code d'invitation (`/rejoindre`).
- **Creation de groupe** : types affiches, seul « Village » actif, les autres desactives « Bientot disponible » ; redirection vers la **page du groupe** (plus de cul-de-sac), invitation accessible depuis le groupe.
- **Page du groupe** (`/groupes/[id]`) : onglets Projets / Projets clos / Participants (navigation par liens `?onglet=`, `aria-current`), cartes projet avec indicateur d'action, etat vide qui invite a creer un projet, recherche simple sur le nom des projets clos, participants + demandes en attente (Accepter/Refuser) pour l'administrateur, bouton « + » selon le role (R-360 : une seule option = ouverture directe). Les nouveautes du groupe sont marquees lues **cote navigateur** a l'affichage (`POST /groupes/{id}/lu`), jamais dans un `load` (le prechargement au survol declencherait l'effet de bord).
- **Page projet** : sujets groupes par etape (sections vides masquees, « Termines » repliee avec icone + mot), frise, temps restant, « A faire pour vous » avec bouton, bandeau et bilan pour un projet clos, menu « ⋯ » (Clore / Rouvrir) avec **pages de confirmation** `/projets/{id}/cloturer` (avertissement listant les sujets non termines) et `/rouvrir`.
- **Sujets** : layout commun `sujets/[sujetId]` = fil d'Ariane a 4 niveaux + bandeau « projet clos » + `fieldset disabled` (formulaires neutralises nativement).
- **Parametres du groupe** pour tous les membres (notifications, sanctions, quitter) + sections admin existantes ; `/groupes/[id]/quitter` (confirmation R-300, refus du dernier administrateur R-301) ; redirections `/groupes/[id]/projets` -> page du groupe et `/groupes/[id]/sanctions` -> `mes-sanctions` (lien de notification) ; refus d'une demande depuis `/membres`.
- Accessibilite : un seul `h1`, reperes `header`/`nav` libelles/`main`/`footer`, cibles >= 44 px (global : boutons, champs), `prefers-reduced-motion`, formulaires `(obligatoire)` + erreurs `role=alert`, annonces `role=status` sans deplacer le focus.

## Decisions et ecarts a la spec
- `PROJECT_CLOSED` -> **403** (et non 409) : evite de changer les reponses declarees de dizaines de routes ; le code est explicite (`error: "PROJECT_CLOSED"`).
- **Exceptions volontaires a la lecture seule** : signalement/moderation (signaler, traiter, sanctions, reveler l'identite) et masquage d'un commentaire de vote restent possibles sur un projet clos (protection des personnes, pas une contribution). Documente dans `permissions.ts`.
- R-451 : la cloture **n'a pas** de « Non determine » pour les sujets non termines (le statut n'existe pas dans le modele) : l'avertissement les liste et ils restent consultables en lecture seule.
- Onglets du groupe en navigation par liens (motif accepte par la spec) ; l'accueil garde l'adresse `/groupes`.
- Refus de demande d'adhesion ajoute (liste en rubrique « demande refusee ») alors que la spec ne le listait pas dans les routes.
- Le bilan de projet clos n'a ni photo ni nombre de participants (donnees absentes) ; la recherche des projets clos porte sur le nom seulement.
- `HomeService` recoit `projectRepo` ; `ProjectService` recoit `sujetRepo` (deps obligatoires, pas de fail-open).
- Test de flakiness corrige : `pgRealtime.integration.test.ts` publiait avant que le LISTEN soit etabli (intermittent, preexistant) ; il attend maintenant l'ecoute par sondes.

## Commandes de verification (resultats de cette iteration)
```
cd api && npm run typecheck          # tsc src + typecheck:tests : propre
cd api && npx vitest run             # 65 fichiers, 667 tests verts (560 avant la tranche) ; 3 executions consecutives stables
cd api && npm run openapi:print      # openapi/openapi.json regenere
node <script de rejeu> (base jetable laccord_replay_N) # 11 migrations appliquees depuis une base vierge + migrate diff vide, base supprimee
cd web && npm run check              # svelte-check : 622 fichiers, 0 erreur, 0 avertissement
cd web && npm test                   # vitest node 53 tests + vitest composants 33 tests (16 avant la tranche)
cd web && npx vite build             # build adapter-node OK
```
Verification dans un vrai navigateur (Chromium sans interface, API sur :3101 et web sur :3100, donnees de demonstration, cookies de session signes localement) : accueil (ordre, indicateurs, menu au clavier, Echap/retour du focus, epingler, R-232), page du groupe et onglets, page projet, projet clos (bandeau, formulaire neutralise, API 403 PROJECT_CLOSED), cloture/reouverture, quitter (refus du dernier administrateur), demande en attente / refusee / annulee, creation de groupe -> page du groupe -> projet -> sujet, mise a jour en direct par SSE (bloc devient cliquable, cloche, annonce), chargement et hors ligne, audit automatique de 21 pages a 420 px et 320 px (un `h1`, `main`, `footer`, navs libelles, ids uniques, pas de defilement horizontal, cibles >= 44 px, noms accessibles).

## Known Issues / points non traites
- **Non verifie** : lecteurs d'ecran reels (NVDA/VoiceOver), zoom 200 % reel (approche par viewport 320 px), contrastes de chaque couleur ad hoc (seules les palettes d'initiales et d'indicateurs sont calculees par test), comportement Safari/Firefox, deploiement de production.
- Non implemente (hors perimetre ou non demande) : glisser-deposer (R-224), QR code, logos, palettes personnalisees, sous-groupes/acces restreints, modifier/historique/acces/regles d'un projet, annonces/evenements/sondages, taches du projet (R-437+), « Accès retiré » en direct, R-412 (confirmation + « Annuler » apres une action), R-436, R-435 cote API (la recherche de sujets se fait cote serveur web), vue « par sous-groupe » des participants.
- Les pages groupe et projet ne se mettent pas a jour en direct (seuls l'accueil et la cloche le font) ; R-434 n'est donc applique que par construction (rechargement a l'ouverture).
- Aucun test automatise de bout en bout du chemin « changement d'ordre en temps reel » (R-222) : couvert par `mergeHomeUpdate` (tests unitaires) et par la mise a jour de contenu en direct (verifiee dans le navigateur), pas par un test navigateur de reordonnancement.
- Le test de concurrence « deux administrateurs quittent en meme temps » reussit meme sans le verrou consultatif (course non reproductible de facon fiable) ; les tests de concurrence des epingles, eux, echouent bien sans verrou (verifie par mutation).
- `prisma generate` n'a pas pu remplacer `query_engine-windows.dll.node` (verrouille par l'API de dev :3001 deja en cours, que je n'ai pas le droit d'arreter) : le client JS/types est regenere (les tests tournent dessus), le binaire de moteur est inchange. Relancer `npx prisma generate` apres arret du serveur 3001.

## Dev Server
- L'API de dev historique sur **:3001 (PID 11284) tourne toujours sur l'ancien code** (sans routes /accueil, epingles, cloture...) : elle doit etre **redemarree** (`cd api && npm run dev`) avant evaluation. Le web de dev :3000 n'etait pas lance (`cd web && npm run dev`).
- Postgres de dev (:5433, `laccord_dev`) non reinitialise ; la migration slice8 y est appliquee ; des donnees de demonstration (`s8-*@example.org`, groupes « ... mv9o... ») y ont ete creees pendant la verification (aucune donnee existante modifiee).
