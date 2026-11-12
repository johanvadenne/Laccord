# Evaluation tranche 15 - iteration 001

Mode atteint : execution reelle (API 3201 et web 3200 lances par l'evaluateur sur une copie jetable `laccord_copy_ev15` de laccord_dev, migrations appliquees sur la copie, MAIL_DRIVER=console, secrets bidons differents, utilisateurs @example.test, Chrome headless a profil temporaire via CDP). laccord_dev non modifiee, api/.env jamais lu, aucune requete vers la production, copie supprimee en fin d'evaluation. Aucun code corrige.

## Verdict : FAIL - 82/100 (seuil 85), 1 case bloquante (PII residuelle dans pg-boss apres suppression)

| Section | Pts | Obtenus |
|---|---|---|
| 1. Parcours fonctionnel | 35 | 28 |
| 2. Regles et cas limites | 25 | 20 |
| 3. Integrite des donnees | 15 | 13 |
| 4. Qualite technique | 10 | 9 |
| 5. Accessibilite | 15 | 12 |
| Total | 100 | 82 |

## Defauts bloquants

1. **PII residuelle dans pg-boss apres suppression de compte** (adresse tierce + code en clair).
   Repro : un utilisateur demande un changement d'adresse (`POST /me/email/demande` newEmail=bobnew.ev15@example.test), demande la suppression, echeance depassee, balayage `sweep-account`. Scan de toutes les tables public + pgboss : `pgboss.job` contient encore la tache `send-notification-email` avec `"to": "bobnew.ev15@example.test"` et le code de confirmation en clair dans le texte et le HTML. Reproduit avec deux comptes (bob, gg). L'anonymisation ne supprime que les taches citant l'ANCIENNE adresse. Attenuant : pg-boss archive les taches terminees apres 1 h et les purge apres 2 jours, donc avec le delai reel de 30 jours le residu ne subsiste que si la demande est recente ou la tache en echec/retry. Mais le rubric le declare bloquant et la regle est contournable (changement d'adresse puis suppression avec echeance proche, tache en retry). Correction : a l'anonymisation, supprimer aussi les taches pg-boss (job et archive) citant `email_change_requests.newEmail` de l'utilisateur (avant de supprimer la demande), et ne jamais mettre le code en clair dans la charge utile (envoi direct comme pour l'export).

## Defauts majeurs

2. **Textes liberes citant le nom conserves apres suppression, alors que le meme texte est nettoye ailleurs.** Apres suppression de gg : `sanctions.motif` ("Avertissement a Gaspard Quenouille...") et `signalements.commentaire` (commentaire du signalant lui-meme) contiennent encore le nom, alors que la copie du motif dans `moderation_journal_entries.resumeJson` a bien ete nettoyee. Idem `arguments.text`, `argument_replies.text`, `tache_nouvelles.texte`, `comptes_rendus` (copie) ecrits PAR la personne et contenant son propre nom. Documente comme limite pour le texte d'autrui, mais pas pour les champs de moderation ni pour les textes ecrits par la personne. Correction : appliquer `scrubText` a sanctions.motif/contestation*, signalements.commentaire et aux contributions dont la personne est l'auteur.
3. **Usurpation de nom non bloquee.** Un membre peut choisir comme nom de groupe exactement le nom d'un autre membre ("Alice Admin") ou un homoglyphe cyrillique ("аlice Admin") : `PUT /groups/{g}/me/display-name` renvoie 200. Le rubric demande de refuser l'usurpation evidente. Correction : refuser un nom egal (apres normalisation NFKC, casse, confusables) au nom principal ou au nom de groupe d'un autre membre actif du groupe. Un nom d'un seul caractere ("a") est aussi accepte.
4. **Reponses aux arguments d'un sujet ANONYME exposent l'auteur.** `GET /arguments/{id}/replies` renvoie `authorUserId` du repondant dans un sujet en mode ANONYME (alors que la liste des arguments met `authorUserId: null`). Verifie pour un argument anonyme de bob : carol voit l'identifiant de bob sur sa reponse. Probablement anterieur a la tranche 15, mais la fiche membre (lien depuis les contributions) en fait un chemin direct vers l'identite. A verifier cote web : ne jamais lier ni afficher l'auteur des reponses en sujet anonyme.
5. **L'export n'est pas complet** (R-1330 "contenu complet") : absents les sanctions recues, signalements emis, responsabilites/aides de taches, epingles, reactions. Ajouter au moins sanctions (sans l'identite de l'auteur) et signalements emis.

## Defauts mineurs

6. Identifiant contenant un octet NUL dans le chemin (`/groups/%00/...`, `/me/export/%00/revoquer`, `/groups/%00/members/x/fiche`, `/sujets/%00`, `/projects/%00`) : 500 au lieu de 400/404 (anterieur pour les routes des tranches 1-4, herite par les routes de la tranche 15). Valider les identifiants (UUID) dans un middleware commun.
7. E-mail "adresse changee" : "contactez le support de Laccord" alors que l'ecran Aide dit qu'aucune adresse de support n'existe.
8. Radios et cases a cocher natives de 22x22 px (etiquette englobante >= 44 px, divulgue par le generateur) : sous les 24 px de la cible propre si l'etiquette n'est pas cliquable partout.
9. `GET /groups/{g}/membership-requests` renvoie l'adresse e-mail des demandeurs a l'administrateur (anterieur, a confirmer avec la spec).
10. Latence des e-mails de code observee jusqu'a plus de 40 s sur la copie de donnees (file pg-boss chargee par 667 taches d'effacement externes et les rappels du jeu de dev) : pas de preuve d'un defaut de tranche 15.

## Ce qui est verifie conforme

- Suppression : confirmation forte (adresse ou SUPPRIMER, insensible a la casse), 4 requetes concurrentes = 1 acceptee ; session restreinte (403 `ACCOUNT_DELETION_PENDING` partout sauf /me, /auth/me, etat, annulation) ; annulation par reconnexion ; re-demande possible ; dernier administrateur refuse (409 `LAST_ADMIN`, message clair) ; borne : a 120 s avant l'echeance aucune anonymisation, a -3 s anonymisation ; adresse remplacee par `supprime-<hex>@compte-supprime.invalid`, nom "Ancien membre", sessions, appareils, preferences, exports supprimes, adhesion PARTI sans nom de groupe ; adresse reutilisable (nouvelle ligne distincte) ; fiche de l'ancien membre 404 ; ancienne session 401 ; participants/sondages nominatifs/evenements affichent "Ancien membre" ; liste d'attente promue (carol), responsabilite retiree avec notification a l'organisateur ; titres de notifications nettoyes ; journal nettoye.
- Secret : 17 tables de votes, bulletins, enveloppes, scellements (vote final, sondages anonymes/nominatifs, choix, vote d'interet, avis, pseudonymes) : empreinte md5 identique avant/apres suppression. Aucune correlation votant-valeur creee par l'export (aucune valeur de vote) ni par la suppression.
- Concurrence annulation/balayage : 3 essais (annulation d'abord, annulation apres 1,2 s, apres 2,3 s) : toujours un etat coherent (annule non anonymise, ou anonymise puis 401), jamais d'etat mixte.
- Export : 4 demandes concurrentes = 1 acceptee (409 pour les autres) ; e-mail sans adresse complete (masquee) ; jeton 43 caracteres hache en base, `Cache-Control: no-store`, nosniff, nom de fichier fixe ; lien invalide/revoque/vide/5000 caracteres = meme reponse 404 neutre ; `fichier` invalide = 400 ; IDOR : revoquer l'export d'autrui = 404 sans effet ; contenu de bob : aucun vote, aucun nom d'autrui (verifie a la lecture complete du JSON).
- Changement d'adresse : reponse neutre si l'adresse existe, code envoye a la nouvelle adresse seulement, bascule atomique (2 confirmations parallelees = 1 succes), information a l'ancienne adresse, session conservee, normalisation de casse, limites (429 de 60 s), validation (400 typees).
- Alerte d'appareil : aucune a la premiere connexion, une alerte pour Firefox/macOS, aucune IP.
- Fiche : 403 non-membre et en attente, 404 membre en attente / hors groupe / identifiant inconnu, principalName visible seulement de l'administrateur, aucun groupe en commun ni statistique, aucun identifiant exposant un membre anonyme dans la liste des arguments.
- Validation : 120 corps malformes/types errones sur 8 routes = 0 erreur 5xx ; NUL/bidi/invisibles/libelles reserves/adresse/lien refuses ; `<script>` stocke tel quel (echappe a l'affichage).
- Preferences : theme/palette/bulles persistes, attributs `data-theme`/`data-palette` poses au rendu serveur (verifie dans Chrome : dark + high-contrast des le chargement).
- Non-regression : API 158 fichiers / 1917 tests verts (1 execution seulement, pas 3), web 42 fichiers / 341 tests, composants 19 fichiers / 290 tests, `svelte-check` 0 erreur, `scripts/replay-migrations.mjs` OK et `migrate diff` vide, migrations deploye sur une copie des donnees de dev (65 862 comptes) sans erreur. `scripts/ci.sh` complet, flutter, openapi et 3 executions API non rejoues par moi.
- Navigateur (Chrome headless, 375 px, 13 pages, compte carol) : 0 debordement, 1 seul h1 et 1 main par page, 0 champ sans etiquette, 0 erreur console, ariane et navigation de parametres presentes, cibles >= 44 px hors radios/cases (voir mineur 8). Rendu sobre et coherent (themes sombre/contraste eleve lisibles, avertissement R-262 visible, page de suppression claire avec mention des sauvegardes et de l'irreversibilite).

## Non verifie (a signaler)

Contrastes calcules par palette (confie au test statique du generateur), 200 % de zoom, navigation clavier complete, decouverte guidee (une seule fois, invitation non detournee) et carte "Prochaines etapes" cote navigateur, bornes exactes 30 j/7 j a la seconde avec horloge injectee (seules les bornes a +-2 min et +-3 s ont ete essayees ; les tests unitaires du depot sont verts), expiration de l'export a 7 jours, plafond de 10 telechargements, nettoyage planifie des exports expires, test de charge de l'anonymisation.

## Suggestions pour l'iteration 2

1. Corriger le bloquant 1 puis ajouter un test d'integration "changement d'adresse en attente puis suppression : scan pgboss = 0".
2. Etendre `scrubText` aux champs de moderation et aux textes ecrits par la personne (majeur 2).
3. Refuser les noms usurpant un autre membre (majeur 3).
4. Auditer `GET /arguments/{id}/replies` en sujet anonyme (majeur 4).
5. Valider les identifiants NUL dans un middleware commun (mineur 6).
