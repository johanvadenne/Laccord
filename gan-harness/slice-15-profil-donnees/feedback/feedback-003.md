# Evaluation tranche 15 - iteration 003 (reevaluation courte)

Mode atteint : execution reelle. Copie jetable `laccord_copy_ev15c` (migrations appliquees), API 3201 / web 3200 (vite dev) lances par moi, MAIL_DRIVER=console, secrets bidons differents, `TRUSTED_PROXY_CIDRS` local (variable de test), utilisateurs @example.test, Chromium sans interface a profil temporaire. laccord_dev non modifiee, api/.env non lu, aucune requete vers la production. Mes deux processus (PID 5892, 7652) arretes par PID, copie supprimee. Code non corrige. Suites de tests et `scripts/ci.sh` non rejoues.

## Score : 94/100 - PASS avec reserve (un defaut majeur de PII residuelle, meme famille que le bloquant 1 de l'iteration 1 mais borne dans le temps)

| Section | Pts | It. 1 | It. 2 | It. 3 |
|---|---|---|---|---|
| 1. Parcours fonctionnel | 35 | 28 | 31 | 34 |
| 2. Regles et cas limites | 25 | 20 | 24 | 25 |
| 3. Integrite des donnees | 15 | 13 | 14 | 13 |
| 4. Qualite technique | 10 | 9 | 9 | 9 |
| 5. Accessibilite | 15 | 12 | 13 | 14 |
| Total | 100 | 82 | 91 | 94 |

## Verifications demandees

1. **Bloquant (liste d'attente) : CORRIGE.** Evenement a venir placesMax=1, liste d'attente active, H inscrit (VIENT), carol puis dave en attente. H supprime (echeance reculee de 31 jours, tache `sweep-account`) : tache `completed`, H absent de `event_responses`, carol `VIENT` (`promuAt` renseigne, e-mail "Une place s'est liberee" envoye apres l'anonymisation), dave reste `EN_ATTENTE`. Annulation concurrente : annulation a +0 ms = 200 puis 404 pour les 5 suivantes, ii reste inscrit, carol et dave inchanges, seuls e-mails "demandee" et "annulee", 0 e-mail "supprime", 0 promotion. Annulation a +700 ms = 200 (meme resultat coherent). Annulation a +1500 ms = 401 (le balayage avait gagne) : compte anonymise, carol promue, un seul e-mail "supprime". Aucun etat mixte sur 3 courses.
2. **Bordures des champs : CORRIGE.** Mesure dans Chromium (contraste de `border-top-color` contre le fond effectif du parent) sur `/parametres/notifications`, `/sujets/{id}` (14 champs) et `/parametres/connexion`, preferences reellement enregistrees via l'API, 5 palettes x clair/sombre : 170 champs, 0 echec ; minimum 3,45:1 (clair, 4 palettes), 5,31:1 (sombre), 21:1 (contraste eleve).
3. **Noms.** 20 paires en parallele "Zorglub Neuf x" / "zorglub  neuf x" : exactement un gagnant a chaque fois, pour le nom par groupe ET le nom principal (0 double 200). "Alice Adm1n", "Admin Alice", "Ad-min Paul", "M0derateur Zoe", "Support Laccord", "Root" refuses (400 `INVALID_INPUT`, pas 409 ; sans consequence) ; "Marie Moderne", "Modeste", "Adam Min" acceptes (200).
4. **Echec d'anonymisation : CORRIGE.** Declencheur SQL qui leve sur le compte zed : tache `sweep-account` en `failed`, message `ACCOUNT_SWEEP_FAILED:1` (neutre, sans adresse) ; apres retrait du declencheur, le compte est anonymise au passage suivant.
5. **Debordement : CORRIGE.** 8 pages (appareils, affichage, sujet avec bulles de decouverte reinitialisees, notifications, connexion, donnees, suppression, aide) x 375 et 320 px x texte 100 % et 200 % : 0 defilement horizontal, 0 element hors cadre (hors lien d'evitement volontairement hors ecran). Tableau des appareils empile en cartes, verifie visuellement a 375 px.
6. **Regression PII / votes.** Empreintes (md5 + comptes) de 17 tables de votes/participations/enveloppes avant et apres suppression de kk (sondages nominatif et anonyme, arguments anonyme et nominatif) : aucune difference. Scan de 84 tables (public + pgboss) pour les adresses et le nom de kk apres changement d'adresse puis suppression : **3 occurrences, voir majeur 1**.
7. **Parcours de bout en bout dans le navigateur (utilisateur neuf)** : connexion (code), `/bienvenue`, nom, `/groupes`, 5 pages de parametres, theme "Sombre" + Enregistrer (applique, persiste au rechargement), demande d'export, suppression (mauvaise confirmation, puis confirmation -> `/compte-en-suppression` avec date), "Annuler la suppression" -> retour a `/groupes` ; 0 erreur console.

## Defauts

### Bloquants
Aucun.

### Majeurs
1. **L'ancienne adresse (avant un changement d'adresse) reste dans pg-boss et `auth_requests` apres la suppression.**
   Repro : kk (adresse A) se connecte (e-mail de code) et est accepte dans un groupe (e-mail d'acceptation) ; kk change d'adresse vers B (code confirme, 200) ; kk demande la suppression, echeance reculee, `sweep-account` termine `completed` (compte anonymise). Scan : `pgboss.job` contient 2 taches `completed` adressees a A (`send-email` avec le code de connexion et le lien, `send-notification-email` d'acceptation), et `public.auth_requests` 1 ligne pour A (hash du code, consommee). A n'est plus lisible qu'a cet endroit : l'anonymisation ne nettoie que l'adresse courante (B) et les adresses saisies dans un changement en attente. La retention pg-boss (`archiveCompletedAfterSeconds` 3600, `deleteAfterDays` 2) borne le residu a environ 2 jours ; `auth_requests` n'est purgee qu'a son vieillissement. Le scenario "changement d'adresse puis suppression" est justement celui de l'iteration 1 ; la verification de l'iteration 2 n'avait pas inclus d'e-mails envoyes a l'adresse d'origine avant le changement.
   Correction : a la confirmation d'un changement d'adresse, supprimer aussitot les taches pg-boss (`job` + `archive`) adressees a l'ancienne adresse et ses `auth_requests` ; ou conserver une liste d'anciennes adresses hachees pour le nettoyage a l'anonymisation ; ajouter ce cas au test d'integration de scan.
2. **Le nom ecrit par la personne dans ses propres textes reste** ("Argument de Kasimir" en clair apres suppression de kk, 1 occurrence dans `arguments`). Decision documentee et annoncee sur l'ecran de suppression ; a la lettre de la grille "aucune PII residuelle", reste un point a trancher cote produit (inchange depuis l'iteration 2, non compte comme regression).

### Mineurs
3. L'e-mail de code de changement d'adresse apparait dans le journal d'e-mails console avec l'adresse masquee ("k***@example.test") : impossible de rattacher le code a une demande dans les journaux (voulu pour la vie privee, a connaitre pour l'exploitation).
4. La demande de changement d'adresse est limitee (429 "Trop de demandes") des la 2e tentative rapprochee pour un meme compte ; non gene pour un usage normal, mais le message ne dit pas combien de temps attendre.
5. Le choix de theme s'applique en apercu avant "Enregistrer" (voulu) : un utilisateur qui ne clique pas sur Enregistrer perd son choix au rechargement ; le bouton est bien visible, simple remarque d'ergonomie.

## Etat des defauts de l'iteration 2

| # | Defaut | Etat |
|---|---|---|
| 1 | Liste d'attente non promue a la suppression | CORRIGE (verifie, course comprise) |
| 2 | Nom dans les textes de la personne | decision maintenue, annoncee a l'ecran (majeur 2) |
| 3 | Bordures select/textarea/input | CORRIGE (170 champs mesures, 0 echec) |
| 4 | Course unicite des noms | CORRIGE (20 paires x 2 portees) |
| 5 | Mots d'autorite leet | CORRIGE (sans faux positif sur Marie Moderne, Modeste) |
| 6 | Echec d'anonymisation invisible | CORRIGE (tache `failed`) |
| 7 | Debordement 375 px + texte 200 % | CORRIGE |
| 8 | Page 403 des membres non verifiee | non reverifie |

## Non verifie
Suites de tests, `scripts/ci.sh`, flutter, lecteur d'ecran reel, crash du processus en pleine anonymisation, SMTP reel. Les messages "scellement en attente (enveloppe illisible)" du journal viennent des donnees de dev copiees (cles bidons de l'evaluation) et sont sans rapport avec la tranche.

## Suggestions
1. Corriger le majeur 1 (nettoyage des taches et `auth_requests` de l'ancienne adresse a la confirmation du changement) avec un test de scan public + pgboss incluant une connexion et un e-mail d'acceptation avant le changement.
2. Trancher et consigner la decision sur les textes propres (majeur 2).
