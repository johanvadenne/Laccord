# Evaluation tranche 15 - iteration 002

Mode atteint : execution reelle. API (3201) et web (3200) lances par l'evaluateur sur une copie jetable `laccord_copy_ev15b` de laccord_dev (migrations appliquees), MAIL_DRIVER=console, secrets bidons differents, utilisateurs @example.test, Chromium sans interface a profil temporaire (playwright). Pour contourner la limite de debit par IP des connexions locales, mon API a ete relancee avec `TRUSTED_PROXY_CIDRS` sur la boucle locale (variable de test, aucun changement de code). laccord_dev non modifiee, api/.env jamais lu, aucune requete vers la production, copie supprimee et deux processus (PID 11204, 8488) arretes par PID en fin d'evaluation. Code non corrige.

## Verdict : FAIL par le critere d'arret (score 91/100 >= 85, mais une case de la section 1 reste non cochee : regression de la promotion de la liste d'attente a la suppression)

| Section | Pts | It. 1 | It. 2 |
|---|---|---|---|
| 1. Parcours fonctionnel | 35 | 28 | 31 |
| 2. Regles et cas limites | 25 | 20 | 24 |
| 3. Integrite des donnees | 15 | 13 | 14 |
| 4. Qualite technique | 10 | 9 | 9 |
| 5. Accessibilite | 15 | 12 | 13 |
| Total | 100 | 82 | 91 |

Le bloquant de l'iteration 1 (PII dans pg-boss) est corrige. Un nouveau defaut bloquant, introduit par la correction (reordonnancement de `execute`), est apparu : la liste d'attente n'est plus promue. Un second point (nom de la personne dans ses propres textes libres) est un choix documente mais reste, a la lettre de la grille, une PII residuelle : decision a prendre.

## Defauts bloquants

1. **Suppression de compte : la liste d'attente d'un evenement n'est plus promue (regression de l'iteration 1).**
   Repro (deterministe, 2 essais) : evenement a venir `placesMax=1`, `listeAttenteActive=true` ; H s'inscrit (VIENT), carol s'inscrit (EN_ATTENTE, position 1) ; H demande la suppression ; `deletionRequestedAt` recule de 31 jours ; tache `sweep-account` inseree dans `pgboss.job`. Resultat : H anonymise, sa ligne `event_responses` supprimee, mais `GET /agenda/evenements/{id}` pour carol renvoie encore `{reponse:"EN_ATTENTE", positionAttente:1}` (`promuAt=null`) ; une tache `sweep-events` forcee ne change rien. A l'iteration 1 carol etait promue.
   Cause : dans `accountDeletionService.execute`, `memberInactivity.onMemberInactive` (liberation des places) est maintenant appele APRES `repo.anonymize`, or `anonymize` supprime deja les `event_responses` a venir de la personne (`prismaAccountDeletionRepo.ts` etape 3, dont le commentaire affirme a tort que "la promotion a deja eu lieu via le port d'inactivite") ; `releaseSeatsOf` ne trouve plus de place a liberer et le filet `sweepInactiveSeats` non plus. Les 1941 tests verts ne couvrent pas ce cas.
   Correction : liberer les places (ou promouvoir) DANS la transaction d'anonymisation, ou ne pas supprimer les `event_responses` dans `anonymize` et laisser `onMemberInactive` le faire ; ajouter un test d'integration "H confirme + carol en attente, suppression de H -> carol CONFIRMEE".

## Defauts majeurs

2. **Le nom de la personne reste dans les textes libres qu'elle a ecrits elle-meme** (decision documentee dans `doc/donnees-personnelles.md`, "Non reecrits, honnetement"). Apres suppression de bob : `arguments.text` = "Argument nominatif de Zephyrine Bobinot", `argument_replies.text` = "Je reponds, signe Zephyrine Bobinot" ; idem pour gg ("Gaspi Quenouille", "Gaspard Quenouille"). Scan public + pgboss apres suppression : 0 occurrence des adresses (ancienne et saisie), 0 dans sanctions.motif et signalements.commentaire (corriges), 0 dans le journal et pg-boss, mais ces textes restent. Le texte d'un tiers citant le nom (annonce d'alice "Bienvenue a Gaspi Quenouille") reste aussi (limite documentee, acceptable). Pour la grille ("aucune PII residuelle dans aucune table"), le texte propre de la personne est le point litigieux. Correction : appliquer `scrubText` aux contributions dont la personne est l'auteur, ou trancher explicitement (produit/juridique) et le consigner dans la grille.
3. **Bordures des champs select/textarea a 1,42:1 (clair) et 1,66-1,85:1 (sombre) dans les 4 palettes non "contraste eleve"** : `rgb(216,210,195)` sur blanc ; WCAG 1.4.11 et la spec ("composants >= 3:1 verifies") exigent 3:1. Constate sur `/parametres/notifications` (2 select) et `/sujets/{id}` (textarea, select, input text). Le champ d'adresse de `/parametres/connexion` a bien une bordure `#7b8794` : la correction n'a pas ete appliquee aux select/textarea globaux. Le test statique du generateur ne couvre que le texte. Correction : bordure >= 3:1 sur le fond pour `select, textarea, input` (par palette et par theme) et l'ajouter au test statique.
4. **Course sur l'usurpation de nom** : deux membres posent en parallele "Zorglub Neuf" (carol) et "zorglub  neuf" (jk) : `PUT /groups/{g}/me/display-name` renvoie 200 et 200 (controle puis ecriture non atomiques). Correction : verrou consultatif par groupe (comme `lockGroupMembership`) autour du controle et de l'ecriture, ou contrainte d'unicite sur la cle normalisee (`groupId`, cle).

## Defauts mineurs

5. Usurpation : "Alice Adm1n" (substitution leet) et "Admin Alice" acceptes (200) ; les homoglyphes cyrilliques/pleine chasse/accents/ponctuation/casse sont bien refuses (409 `NAME_TAKEN`). Ajouter 0->o, 1->i/l, 3->e, 5->s a la cle.
6. Une anonymisation qui echoue (declencheur de test qui leve une exception sur un compte) est consignee dans le journal mais la tache `sweep-account` pg-boss finit `completed` : pas de signal d'echec pour un suivi (le compte est repris au passage suivant, constate). Faire echouer la tache apres les etapes (l'erreur agregee annoncee n'est pas observable).
7. `/parametres/appareils` (table) deborde a 375 px avec un texte agrandi a 200 % (scrollWidth 540 px) et l'infobulle de decouverte sur `/sujets/{id}` aussi (488 px) ; a 200 % de zoom reel (640 px) et 400 % (320 px) : aucun debordement sur 13 pages.
8. Un 403 est renvoye (document HTML) quand un simple membre ouvre `/groupes/{id}/membres` : page d'erreur attendue, mais non verifiee visuellement.

## Defauts de l'iteration 1 : etat

| # | Defaut | Etat | Preuve |
|---|---|---|---|
| 1 | PII pg-boss (changement d'adresse puis suppression) | CORRIGE | bob et gg : changement d'adresse en attente + 2e appareil + export + suppression + echeance + balayage ; scan de 84 tables public + pgboss pour `bob.ev15`, `bobnew`, `gg.ev15`, `ggnew` = 0 occurrence ; aucune tache pg-boss ne contient plus l'adresse saisie ni le code (envoi direct, adresse masquee dans les journaux `b***@example.test`). Le seul residu (`send-email` a `bob.ev15`) vient de ma propre nouvelle connexion apres suppression (adresse liberee, comportement de connexion preexistant). |
| 2 | Noms dans sanctions.motif / signalements.commentaire | CORRIGE ("Avertissement a Ancien membre", "signalement de Ancien membre", journal identique) ; textes de la personne : voir majeur 2 |
| 3 | Usurpation | CORRIGE pour l'essentiel : "Alice Admin", casse, espaces, ponctuation, accents, pleine chasse, cyrillique (`аlice`, `Alіce Admіn`), nom principal ET nom de groupe, nom d'1 caractere (400), mots d'autorite ("Administrateur", "Moderateur", "Support Laccord"). Restes : majeurs 4, mineur 5 |
| 4 | authorUserId des reponses en sujet anonyme | CORRIGE : `GET /arguments/{id}/replies` renvoie `null` pour carol et alice, l'id pour l'auteur ; page web : aucun lien de fiche, "Membre anonyme" x2, l'id de bob n'apparait que comme auteur public du sujet et "Ancien membre" dans les participants |
| 5 | Export incomplet | CORRIGE : sanctions recues (sans l'auteur), signalements emis, designations/aides, epingles, reactions, `rubriquesTronquees` ; aucun vote ni nom/id d'autrui (recherche de "Alice", "Admin", "Capitaine", ids) ; reponse a un sondage anonyme et vote final absents |
| 6 | NUL dans les identifiants de chemin | CORRIGE : 12 routes (`/groups/%00/...`, `/me/export/%00/revoquer`, `/arguments/%00/replies`...) = 400 `INVALID_INPUT` |
| 7 | Support inexistant dans l'e-mail | CORRIGE ("prevenez au plus vite les administrateurs de vos groupes") |
| 8 | Adresse des demandeurs | CORRIGE : `membership-requests` = membershipId, userId, userName, principalName, createdAt |
| 9 | Radios/cases < 24 px | CORRIGE : 24x24 mesures dans Chromium |

## Nouveaux comportements verifies

- **Suppression -> e-mail/notifications seulement apres anonymisation reussie** : conforme (ordre observe : anonymisation, notification a l'organisateur "responsabilite de nouveau libre", e-mail definitif envoye une fois a l'adresse capturee). **Exception : la promotion de la liste d'attente (bloquant 1).**
- **Annulation concurrente sans envoi** : verrou consultatif du compte tenu par une session de test, annulation commitee pendant que le balayage attend : compte non anonymise, 0 e-mail "supprime", 0 notification, responsabilite et adhesion intactes. Course reelle (annulation 0 et 400 ms apres le balayage) : annulation 200 puis 404, etat coherent.
- **Balayage en etapes isolees** : declencheur SQL qui leve une exception sur le compte A, B due dans le meme balayage : B anonymise, A non, export expire (`EXPIREE`, charge effacee), anciennes `auth_requests` purgees, un seul e-mail "supprime" ; apres retrait du declencheur A est anonymise au passage suivant (2 e-mails au total). Voir mineur 6.
- **Verrou de groupe** : verrou `group-leave:<id>` tenu pendant l'arrivee simultanee du depart de B et de l'anonymisation de A (administrateurs A et B, membre C), 4 essais, ordre de depart alterne : toujours exactement 1 administrateur actif (C designe automatiquement, entree `ADMINISTRATEUR_DESIGNE_AUTO`, ou 409 `LAST_ADMIN` pour B).
- **Fermeture des autres sessions au changement d'adresse** : 2e appareil (Firefox/macOS) connecte, changement d'adresse confirme -> session courante 200, l'autre 401 "Cette session a ete fermee". Reponse neutre si l'adresse existe (0 e-mail), code a la nouvelle adresse, information a l'ancienne.
- **Alerte d'appareil** : 0 a la premiere connexion, 1 pour Firefox/macOS, 0 pour la meme combinaison la fois suivante, sans IP.

## Bornes et expirations (non verifiees a l'iteration 1)

- 30 jours : `deletionRequestedAt = now - 30 j + 14 s` : balayage a environ -9 s = non anonymise ; balayage a environ +7 s = anonymise. A -1 s apres l'echeance : anonymise.
- Code de changement d'adresse (15 min) : expiration reglee a +3 s, confirmation a +3,5 s = 400 ; expiration a +6 s, confirmation a -3 s = 200 (bascule).
- Export : `expiresAt - requestedAt` = exactement 7 jours ; telechargement a -0 s 200, apres expiration 404 (donnees et lisez-moi) ; balayage -> `EXPIREE`, charge nulle ; lisez-moi x3 ne consomme aucun telechargement ; 12 telechargements : 10 x 200 puis 404 (`downloads=10`, `downloadsLeft=0`) ; purge des lignes `EXPIREE` dont `expiresAt` date de plus de 30 jours : 1 ligne -> 0 apres balayage. Entetes `Cache-Control: no-store`, `Content-Disposition: attachment; filename="laccord-donnees-AAAA-MM-JJ.json"`.

## Navigateur (Chromium sans interface)

- **Decouverte** : sur `/sujets/{id}` deux explications s'ouvrent a la 1re visite ; "Compris" ferme et persiste (rechargement, autre sujet : plus d'explication deja vue) ; le bouton "?" la rouvre ; "Revoir la decouverte guidee" (Aide) confirme par `role=status` et les explications reviennent ; 0 erreur console ; `/rejoindre/{jeton}` (connecte ou non) : aucune redirection, aucune bulle, h1 "Rejoindre un groupe".
- **Carte "Prochaines etapes"** : 4 etapes ("A faire :" / "Fait :" en texte, pas de couleur seule) cochees automatiquement par l'API (projet, invitation, annonce, parametres) ; "Fermer cette carte" la retire et persiste au rechargement ; toutes les etapes faites : la carte disparait seule.
- **Clavier** : 13 pages parcourues a la touche Tab (9 a 50 arrets), lien d'evitement en premier, aucun element sans anneau de focus visible, aucun element hors ecran, aucun piege ; suppression de compte 100 % clavier (Tab jusqu'au champ, Entree avec mauvaise confirmation -> alerte `role=alert` focalisee, SUPPRIMER + Entree -> ecran d'annulation, Tab jusqu'a "Annuler" + Entree -> retour a "Mes groupes").
- **Zoom** : 200 % reel (640 px), 400 % (320 px), texte seul 200 % a 1280 px : 0 debordement ni texte coupe sur 13 pages ; seul le cumul 375 px + texte 200 % deborde (mineur 7).
- **Contrastes** : 5 palettes x clair/sombre + Automatique (sombre, `contrast: more` clair et sombre) sur 14 pages, 7 917 noeuds de texte : 0 contraste de texte insuffisant (4,5:1, 3:1 grand texte) ; `data-theme`/`data-palette` poses au rendu serveur. Echec des bordures de champs (majeur 3).

## Non-regression des tranches 1 a 14

- Empreintes md5 + comptes de 24 tables de votes/bulletins/participations/avis/pseudonymes/enveloppes/choix/sondages avant et apres suppression de bob et gg (donnees de dev + miennes, dont vote final POUR/CONTRE et abstention, sondages nominatif et anonyme) : seules `polls` et `vote_final_seals` different, et uniquement a cause des balayages horaires de mon API sur les donnees de dev (nouveaux scellements de votes finaux echus, aucun pour mes sujets ; un comparatif ligne a ligne de `polls` autour d'une suppression isolee : 0 ligne modifiee). Les 2 participations au vote final restent, sans valeur ; aucune correlation votant-valeur creee. Export : aucune valeur de vote.
- Suites : API 160 fichiers / 1941 tests verts, 3 executions consecutives ; web 43 fichiers / 344 tests ; composants 19 fichiers / 290 tests ; `svelte-check` 0 erreur, 0 avertissement ; `scripts/replay-migrations.mjs` OK, `migrate diff` vide. `scripts/ci.sh` complet, flutter analyze/test et verification d'`openapi.json` non rejoues par moi.
- Fiche : 403 non-membre et en attente, 404 membre en attente / inconnu / ancien membre, `principalName` visible seulement de l'administrateur, aucune fiche pour un membre anonyme.

## Non verifie

`scripts/ci.sh` integral et mobile (flutter), test de charge de l'anonymisation d'un tres gros compte, lecteur d'ecran reel, comportement de la tache `sweep-account` en cas de crash du processus en pleine anonymisation (reprise simulee seulement par exception SQL), envoi SMTP reel.

## Suggestions pour l'iteration 3

1. Corriger le bloquant 1 (promotion de la liste d'attente) et ajouter le test d'integration associe.
2. Decider du sort des textes libres de la personne (majeur 2) et l'inscrire dans la grille ou le code.
3. Bordures >= 3:1 pour select/textarea/input (majeur 3) et etendre le test statique de contraste aux composants.
4. Rendre atomique le controle d'usurpation (majeur 4) et etendre la normalisation aux substitutions leet (mineur 5).
