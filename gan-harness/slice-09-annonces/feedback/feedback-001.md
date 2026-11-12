# Evaluation Tranche 9 (annonces et bloc « A la une ») - iteration 001

Mode atteint : **playwright** (Chromium sans interface, vrai navigateur) + HTTP direct sur l'API (port 3201) + SQL sur `laccord_dev` + suites completes. Web : `vite dev` port 3200. Les contrastes ont ete calcules dans le navigateur (parcours de tous les noeuds texte, mixage alpha).

## Score : 92 / 100 (seuil 85)

Verdict sur le score : atteint. **Verdict sur les criteres d'arret : NON passe**, car deux cases des sections 1-2 ne sont pas pleinement cochees (voir plus bas : 500 sur caractere NUL, adresse e-mail vide). Les deux sont de petites corrections.

## Grille case par case

### 1. Parcours fonctionnel (33/35)
- (5/5) Publication admin : titre/texte/niveau/rattachement/fin par defaut. `endsAt - publishAt = 14 jours` mesure ; apparait dans `/a-la-une` et la liste (23 annonces) ; en UI : formulaire, redirection `?publiee=1`.
- (4/4) Notifications `ANNONCE_PUBLIEE` (SQL) : jamais l'auteur (adm absent de ses propres annonces, mod absent des siennes) ; Important = `important=true`, Information `important=false`, mail selon prefs (mem2 « TOUTES » recoit le mail Information ; mem « AUCUNE » non). Pending/suspendu/non-membre/autre groupe : 0 notification.
- (4/5) Urgent : API sans `confirmeUrgent` ou `false` -> 400 `URGENT_CONFIRMATION_REQUIRED` ; web : etape `#h-confirm-urgent` avec le message R-1021, focus sur le titre, Tab -> Envoyer puis Revenir, Echap rend le focus a `#titre` en gardant la saisie. Forcage : mem en preference generale `AUCUNE` recoit le mail console « Annonce urgente : ... » (et pas celui de l'Important). **-1** : sans adresse. Test : `update users set email=''` puis Urgent -> log `À : ` (vide) <= « Annonce urgente : Urgent sans adresse » et `emailEnvoyeAt` renseigne. `notificationService.emit` ne protege que « utilisateur introuvable », pas l'adresse vide.
- (4/4) « J'ai lu » : 1re fois `alreadyConfirmed:false`, ensuite `true` ; auteur 409 `NOT_REQUIRED` ; action attendue sur l'accueil : 4 -> 3 -> disparait (indicateur passe a `NOUVEAUTE`) ; `GET /lecture` donne vuPar/destinataires/confirmes/nonConfirmes pour adm et mod, 403 pour un membre ; UI : « Vu par 0 personnes », « N'ont pas encore confirme (4) ».
- (4/4) Archivage : annonce avec fin dans 12 s -> `EN_COURS` puis `ARCHIVEE` ; sort de `/a-la-une`, de la page projet, reste dans l'onglet Archives (UI : « Archivee depuis le ... ») ; filtres projet+niveau+q combines OK.
- (4/4) Programmee : 3 annonces a +30 s. Avant l'heure : 0 notification, membre 404 (GET), absente des listes/`a-la-une`, mod non-auteur 404, adm la voit « Programmee pour le 19 octobre 2026 a 22 h 47 ». A l'heure : notifications apparues **218 ms** apres `publishAt`, 4 destinataires, 1 chacune, `notifiedAt` pose ; la retiree (B) : 0 notification. Doublon : insertion SQL d'un second job `publish-announcement` pour A -> etat `completed`, notifications 4 -> 4. Urgente programmee : mail force a mem.
- (3/4) Modifier/retirer/epingler : UI et API OK (modifier -> h1 mis a jour, Urgent depuis la modif -> etape de confirmation ; epingle : ordre Urgent > epinglee > Important ; retrait -> `?retiree=1`, membre 404, adm voit « Retiree »). **-1** : une annonce retiree n'est listee nulle part dans l'UI (aucune section « Retirees » alors que l'API `section=RETIREES` existe ; `Retiree` = 0 occurrence dans la liste adm) ; le bloc vide qui disparait n'a pas ete rejoue en vrai (couvert seulement par les tests de composants).
- (5/5) Permissions : membre 403 (API et page 403) ; mod Urgent 403, Info/Important 201 ; apres reglage `moderateursPeuventPublierUrgent` mod Urgent 201 (+ confirmation exigee), radio Urgent desactive pour le mod dans l'UI ; en attente/suspendu/non-membre/adm d'un autre groupe : 403 sur creation, lecture, vue, lue, lecture, liste, a-la-une, parametres, patch, retirer, epingler (web : 403/403/404/404) ; projet d'un autre groupe 404 ; projet clos : creation et modification vers un projet clos -> 403 `PROJECT_CLOSED` ; mod ne modifie pas l'annonce d'un autre (403) mais l'epingle/desepingle (200).

### 2. Regles et cas limites (22/25)
- (5/5) Horloge : `grep new Date` dans `domain/announcement*.ts`, `homeLifecycle`, `homeService`, `homeInvalidation` : seulement `new Date(publishAt.getTime()+...)` / `now.getTime()-30j` (calculs derives de l'horloge injectee). `deriveStatus` : `publishAt > now` programmee, `endsAt <= now` archivee ; tests des bornes verts (842).
- (5/5) Parametres : GET (tous les membres, `urgentesSur30Jours` = null sauf admin), PUT admin seul (mem/mod 403, autre groupe 403), `.strict()` (cle inconnue 400), duree 0 et 366 -> 400, duree 3 j appliquee (`endsAt-publishAt=3`), confirmation par defaut modifiee (Info -> true) appliquee, valeur explicite `false` respectee, `endsAt:null` = sans fin ; compteur Urgent 2 -> 3 apres la publication du mod.
- (3/5) Validation : titre 120 OK / 121 400 ; texte 5000 OK / 5001 400 ; titre vide 400 ; niveau invalide 400 ; `endsAt <= publishAt` (egalite, passe) 400 `INVALID_INPUT` ; projet autre groupe/inconnu 404 ; date invalide 400. **-2** : un caractere NUL (`"a\u0000b"`) dans titre ou texte, ou un surrogate isole, donne **500 INTERNAL_ERROR** (3 appels). Les erreurs de schema Zod sortent en `{success:false,error:{issues...}}` (forme differente des erreurs metier `{error,message}`, mais c'est le comportement global de l'application).
- (4/5) XSS / recherche / pagination : titre `<script>...<img onerror>` + `{@html}` : `window.__xss` undefined, 0 `<script>` et 0 `<img>` dans `main`, texte affiche en clair (liste, detail, confirmation). Recherche `%`, `_`, `'`, `"`, `\`, `a_b`, `100%`, `' OR 1=1 --`, `; DROP TABLE` : jokers litteraux (`%` -> uniquement « 100% sur », `_` -> uniquement les titres avec `_`), table intacte, q 101 car. -> 400. limit 0/51/abc, offset -1/100001 -> 400 ; offset 99999 -> vide ; `limit=3&offset=3` coherent ; pager UI « 21-24 sur 24 ». **-1** : `q=%00` -> **500** (API) et page « Un probleme est survenu (500) » en web ; `?projet=zzz` donne 403 « Acces refuse » au lieu d'un 404/filtre ignore.
- (5/5) Accueil : requetes SQL mesurees (moteur Prisma journalise via preload dans une 2e instance API) : **13 requetes pour 1 groupe, 13 pour 20 groupes** (chaque groupe avec 1 Urgent + 1 Info), 2 mesures chacune ; ligne « Annonce urgente : ... » ; action attendue (compte 1 puis 3...). SSE `home` (8 flux ouverts) : publication -> mem, mem2, mod, adm (pas pend/out/adm2/susp) ; confirmation -> le seul confirmant ; modification, retrait, publication programmee (a l'heure, rien avant) -> idem publication. Epingler n'emet rien (acceptable : non demande). Liste 10 requetes (23 annonces), a-la-une 5, detail 6 : pas de N+1.

### 3. Integrite des donnees (14/15)
- (5/5) Concurrence : 25x vue + 25x lue par 2 utilisateurs en parallele -> 50 reponses `recorded:true`, 2 `first`, 48 `already` ; SQL : exactement 1 ligne vue et 1 confirmation par (annonce, utilisateur). Vue de l'auteur `recorded:false`, aucune ligne ; non-membres 403 sans ligne.
- (5/5) Migrations : base jetable `laccord_eval_replay`, `prisma migrate deploy` -> 16 migrations appliquees, `migrate diff` -> « No difference detected », enum contient `ANNONCE_PUBLIEE`, index `(groupId,publishAt)`, `(projectId)`, `(createdByUserId)`, `(notifiedAt,publishAt)`, uniques `(annonce,user)` + index `userId` ; base supprimee ensuite.
- (4/5) pg-boss idempotent : verifie en vrai (voir 1.6) ; test reel du generateur vert. **-1** : « echec de diffusion n'annule pas la publication » non reproduit par moi (verifie seulement par lecture/tests du generateur).

### 4. Qualite technique (10/10)
- (4/4) `npm run typecheck` (api, avec `typecheck:tests`) exit 0 ; `npm run check --workspace=web` : 678 fichiers, 0 erreur, 0 avertissement ; pas de `any` dans les fichiers d'annonces.
- (3/3) API 75 fichiers / 842 tests verts ; web 23 fichiers / 142 ; composants 11 fichiers / 105.
- (3/3) `openapi:print` -> `git status` propre ; aucune modif de `package.json` depuis `2b1080b` ; `git diff 2b1080b HEAD -- mobile` vide.

### 5. Accessibilite (13/15)
- (4/4) Niveau en premier : `h1` « Annonce urgente : ... », `<span class=sr-only>Annonce urgente :</span>` dans la liste/a la une, badge icone+libelle (`aria-hidden` sur le badge, texte porte par le sr-only) ; un seul `h1` sur chaque page (11 pages) ; fil d'Ariane `aria-current="page"` ; region `section[aria-labelledby=h-une-...]` « À la une » avec `ul` de 3 `li`.
- (4/4) Formulaire : soumission vide -> `role=alert` « Le titre est obligatoire. » et **focus dessus** ; etape urgente au clavier (focus sur le h2, Tab, Echap) ; labels avec « (obligatoire ...) ».
- (2/4) « J'ai lu » : libelle explicite « J'ai lu cette annonce », `role=status` « Merci, votre lecture est confirmee. » OK ; **mais le focus est perdu** : apres le clic `document.activeElement` = `BODY` (le bouton disparait, rien ne recoit le focus). Meme symptome apres « Epingler / Desepingler » (focus sur BODY) et apres le retrait. Le focus doit etre reporte sur le message de statut ou sur un titre.
- (3/3) Contrastes calcules sur 12 pages x 4 viewports : 0 texte sous 4,5:1 (3:1 grand texte) ; aucun debordement horizontal (hscroll 0) a 1280, 375, 640 (= 200 %) et 320 (= 400 %), y compris avec un titre de 110 « T » et un texte de 1200 car. sans espace + URL de 400 car. ; cibles : tous les liens/boutons >= 44 px ; seuls les `input` radio/checkbox font 20x20 mais leur `label` fait >= 44 px (min-height), acceptable.

## Problemes

### A corriger (bloquent la case 4.2 / 2.3)
1. **500 sur NUL / surrogate isole** (creation, modification, recherche `q=%00`) : ajouter au schema Zod (titre, texte, `q`) un `.refine(s => !s.includes("\u0000") && s.isWellFormed())` -> 400 typee ; verifier aussi les autres routes qui prennent du texte libre.
2. **Perte du focus** apres « J'ai lu », epingler/desepingler : apres `update()` dans l'`enhance`, `tick()` puis focus sur le `role=status` (tabindex -1) ou sur le nouveau bouton.
3. **E-mail vide** : dans `notificationService.emit`, ne pas enqueue ni `markEmailSent` si `user.email.trim() === ""`.

### Mineurs
- Annonces retirees introuvables dans l'UI (section « Retirees » pour auteur/admin).
- `?projet=zzz` -> 403 « Acces refuse » (devrait etre ignore ou 404).
- Message de refus de creation pour en attente/suspendu : « peut consulter ses annonces » (texte de lecture reutilise).
- `<summary>Retirer l'annonce</summary>` ressemble a du texte simple (pas de marqueur ni bordure) : faible affordance.
- Etiquette « Confirmation de lecture » apparait deux fois sur le detail (ligne de definition + encart).

## Etat laisse
- Serveurs arretes (3200, 3201, 3202). Base jetable `laccord_eval_replay` supprimee.
- Base de dev `laccord_dev` : donnees de test conservees (ni reinitialisee ni purgee) : 33 utilisateurs `s9*@example.test`, 42 groupes « S9 ... » (dont « S9 Groupe A/B mvfnnbcu » et 20 groupes « S9 cnt ... »), 110 annonces, 198 notifications `ANNONCE_PUBLIEE`, projets « Projet Alpha / Clos / B », lignes `pgboss.job` (dont un job injecte a la main pour tester le doublon). Mon utilisateur `nomail` a eu son e-mail mis a '' puis restaure. Les roles mod/suspendu ont ete poses par SQL sur mes seules donnees.
- Fichiers temporaires : dossier `scratchpad\s9` (scripts, logs, captures) supprime si le hook l'autorise (sinon : `C:\Users\johan\AppData\Local\Temp\claude\c--Users-johan-Desktop-DEV-Laccord\3a0462b0-84bd-4757-8fcd-cc336b4b895a\scratchpad\s9`). Aucun code applicatif modifie.
