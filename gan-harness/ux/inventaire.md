# Inventaire des écrans Laccord (phase 0, audit UX)

Etat des lieux en lecture seule, produit le 2026-11-03/04. Aucune solution n'est proposée ici.

## Méthode (et limites)

- **Web** : les 67 pages `+page.svelte` de `web/src/routes` sont analysées par un script Node (parseur `svelte/compiler`, AST) qui compte, pour chaque page, en suivant les composants importés depuis `$lib/components` et les `+layout.svelte` imbriqués :
  - **Mots** : mots des noeuds texte du gabarit + des chaînes littérales dans `{...}` (hors contenu utilisateur, qui est une expression dynamique et n'est pas compté). C'est une **borne haute** : toutes les branches `{#if}` / `{:else}` sont additionnées alors qu'une personne n'en voit qu'une partie selon son rôle et l'état. La colonne « mots/tous » est cette borne ; la page `/sujets/[sujetId]` additionne ainsi tous les états du sujet.
  - **Aide permanente** : mots situés dans un élément dont la classe est `hint`, `lead`, `notice`, `note`, `muted`, `required-hint`, `optional-hint`, `choice-hint`, `description`, `small` ou la balise `<small>`.
  - **Actions** : `<button>`, `<input type=submit>`, `<a href>` (liens), champs (`input` hors hidden, `textarea`, `select`), `<form>`. Compte statique, toutes branches comprises.
  - Les textes construits dans les scripts (ex. `sujetLabels.ts`, messages d'erreur) ne sont pas dans les mots ; une colonne séparée en donne une estimation (chaînes de 3 mots ou plus dans les blocs `<script>`).
  - Mise en page racine (`+layout.svelte`) : 87 mots, 12 liens au maximum (barre haute, fil d'Ariane, pied de page), non ajoutés aux lignes ci-dessous.
- **Mobile** : script Node par expressions régulières sur les 56 fichiers de `mobile/lib/presentation` : chaînes littérales Dart contenant des lettres (identifiants, routes, clés exclus), mots comptés après retrait des interpolations ; widgets actionnables comptés par constructeur (boutons, IconButton, ListTile/InkWell/chips/menus, champs de saisie, commutateurs). Chaque classe est rattachée à l'écran public qui la précède dans le fichier ; pour l'écran de sujet, les fichiers partagés du débat sont ajoutés. Là aussi : borne haute, tous les états confondus.
- Les captures réelles (mots visibles, actions visibles à l'écran) sont décrites dans `audit.md` si elles ont pu être faites.
- Rôles : Administrateur, Modérateur, Membre (doc/specification-fonctionnelle-v1.md §4). « Visiteur » = sans session ; « Sans compte (jeton) » = accès extérieur par lien.

## Vue d'ensemble par domaine (web)

| Domaine | Pages | Mots (borne haute) | Boutons | Liens | Champs |
|---|---|---|---|---|---|
| Accueil | 2 | 71 | 1 | 6 | 0 |
| Groupes | 14 | 1460 | 27 | 67 | 23 |
| Sujets et débat | 9 | 1798 | 82 | 51 | 66 |
| Vote final | 1 | 264 | 5 | 3 | 5 |
| Annonces | 5 | 766 | 14 | 18 | 27 |
| Événements | 5 | 1262 | 17 | 30 | 39 |
| Sondages | 4 | 914 | 14 | 19 | 21 |
| Accès extérieur | 8 | 608 | 6 | 7 | 3 |
| Paramètres et compte | 13 | 1431 | 22 | 21 | 14 |
| Modération et rôles | 4 | 454 | 9 | 11 | 11 |
| Aide et découverte | 2 | 221 | 1 | 2 | 0 |

Total : 67 pages, 9249 mots (borne haute), 198 boutons, 235 liens, 209 champs.

Routes sans composant d'interface (endpoints serveur, hors inventaire) : `/accueil/donnees`, `/deconnexion`, `/decouverte/[key]`, `/notifications/sse`, `/groupes/[id]/demandes`, `/groupes/[id]/lu`, `/groupes/[id]/projets`, `/groupes/[id]/sanctions`, `/groupes/[id]/annonces/[id]/vue`, `.../calendrier.ics`, `/donnees/telechargement/[token]/[fichier]`, plus la page d'erreur `+error.svelte`.

## Web : Accueil

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/` | `+page.svelte` | Redirection vers /groupes (ou /connexion) | Tous | 1 | 0 (0 %) | 0 / 0 / 0 | 0 | 0 | /groupes |
| `/groupes` | `groupes/+page.svelte` | Liste de mes groupes avec pastille d'actions attendues, menu par groupe (lu, épingler, monter, descendre) | Tout membre actif | 70 | 0 (0 %) | 1 / 6 / 0 | 1 | 26 | /groupes/[id], /groupes/nouveau, /rejoindre, /notifications |

## Web : Groupes

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/groupes/[id]` | `groupes/[id]/+page.svelte` | Tableau du groupe : étapes créateur, à la une, onglets Projets / Clos / Participants, demandes d'adhésion | Tout membre actif (demandes et rôles : admin) | 178 | 32 (18 %) | 5 / 19 / 1 | 6 | 28 | /projets/[id], /inviter, /parametres, /annonces, /agenda, /sondages |
| `/groupes/[id]/inviter` | `groupes/[id]/inviter/+page.svelte` | Lien d'invitation (générer, désactiver) | Admin | 55 | 11 (20 %) | 2 / 2 / 1 | 0 | 0 | /groupes/[id] |
| `/groupes/[id]/membres` | `groupes/[id]/membres/+page.svelte` | Demandes d'adhésion (valider/refuser) | Admin | 51 | 1 (2 %) | 2 / 1 / 0 | 0 | 0 | /groupes |
| `/groupes/[id]/parametres` | `groupes/[id]/parametres/+page.svelte` | Paramètres du groupe : notifications, journal, anonymat, noms, modération, annonces, sondages, zone sensible, quitter | Membre (partiel) / admin (complet) | 452 | 245 (54 %) | 5 / 8 / 11 | 9 | 29 | /moderation, /transfert, /quitter |
| `/groupes/[id]/parametres/transfert` | `groupes/[id]/parametres/transfert/+page.svelte` | Choisir le nouvel administrateur | Admin | 107 | 50 (47 %) | 1 / 2 / 1 | 0 | 6 | /transfert/confirmer |
| `/groupes/[id]/parametres/transfert/confirmer` | `groupes/[id]/parametres/transfert/confirmer/+page.svelte` | Confirmer le transfert d'administration | Admin | 70 | 0 (0 %) | 1 / 1 / 0 | 1 | 0 | /parametres/transfert |
| `/groupes/[id]/projets/nouveau` | `groupes/[id]/projets/nouveau/+page.svelte` | Créer un projet (nom, pourquoi/quoi/qui/quand) | Admin + modérateur | 48 | 6 (13 %) | 1 / 1 / 5 | 0 | 0 | /groupes/[id] |
| `/groupes/[id]/quitter` | `groupes/[id]/quitter/+page.svelte` | Confirmer son départ du groupe | Tout membre actif | 77 | 45 (58 %) | 1 / 3 / 0 | 0 | 0 | /parametres, /transfert |
| `/groupes/nouveau` | `groupes/nouveau/+page.svelte` | Créer un groupe (nom) | Connecté | 46 | 19 (41 %) | 1 / 1 / 2 | 0 | 22 | /groupes |
| `/projets/[projectId]` | `projets/[projectId]/+page.svelte` | Projet : bilan, à faire, annonces, événements, sondages du projet, sujets par état | Tout membre actif (clore : modo) | 169 | 19 (11 %) | 4 / 22 / 1 | 6 | 105 | /sujets/[id], /annonces, /agenda, /sondages, /cloturer, /rouvrir |
| `/projets/[projectId]/cloturer` | `projets/[projectId]/cloturer/+page.svelte` | Clore le projet | Admin + modérateur | 58 | 26 (45 %) | 1 / 1 / 0 | 0 | 0 | /projets/[id] |
| `/projets/[projectId]/rouvrir` | `projets/[projectId]/rouvrir/+page.svelte` | Rouvrir le projet | Admin + modérateur | 23 | 12 (52 %) | 1 / 1 / 0 | 0 | 0 | /projets/[id] |
| `/rejoindre` | `rejoindre/+page.svelte` | Saisir un code/lien d'invitation | Connecté | 43 | 21 (49 %) | 1 / 1 / 1 | 0 | 0 | /rejoindre/[token] |
| `/rejoindre/[token]` | `rejoindre/[token]/+page.svelte` | Demander à rejoindre via un lien d'invitation | Visiteur ou connecté | 83 | 0 (0 %) | 1 / 4 / 0 | 0 | 0 | /connexion, /groupes |

## Web : Sujets et débat

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/projets/[projectId]/sujets/nouveau` | `projets/[projectId]/sujets/nouveau/+page.svelte` | Proposer un sujet (titre, description) | Tout membre actif | 82 | 17 (21 %) | 1 / 2 / 2 | 0 | 0 | /projets/[id] |
| `/sujets/[sujetId]` | `sujets/[sujetId]/+page.svelte` | Page unique du sujet : change de contenu selon l'état (proposé, vote d'intérêt, débat : avis, balance pour/contre, raisons, réponses, questions, points d'accord...) | Tout membre actif (validations/clôtures : admin/modo) | 733 | 208 (28 %) | 30 / 21 / 23 | 19 | 164 | choix, problèmes, questions, points-accord, compte-rendu, vote-final, réalisation |
| `/sujets/[sujetId]/choix/[choixId]` | `sujets/[sujetId]/choix/[choixId]/+page.svelte` | Choix à options : avantages/inconvénients, avis rapide, vote | Tout membre actif | 207 | 75 (36 %) | 9 / 4 / 8 | 4 | 11 | /sujets/[id] |
| `/sujets/[sujetId]/compte-rendu` | `sujets/[sujetId]/compte-rendu/+page.svelte` | Relecture du compte rendu : notes, signalements, approbation | Tout membre actif (approuver : admin) | 169 | 50 (30 %) | 9 / 6 / 7 | 7 | 4 | /sujets/[id], /vote-final |
| `/sujets/[sujetId]/points-accord` | `sujets/[sujetId]/points-accord/+page.svelte` | Autres points d'accord à valider | Tout membre actif | 57 | 11 (19 %) | 3 / 3 / 0 | 0 | 74 | /sujets/[id] |
| `/sujets/[sujetId]/problemes/[problemeId]` | `sujets/[sujetId]/problemes/[problemeId]/+page.svelte` | Problème : avis, solutions, améliorations | Tout membre actif | 175 | 54 (31 %) | 8 / 6 / 8 | 2 | 11 | /sujets/[id] |
| `/sujets/[sujetId]/questions/[questionId]` | `sujets/[sujetId]/questions/[questionId]/+page.svelte` | Question : intérêt, réponses, retenir/clore | Tout membre actif | 125 | 21 (17 %) | 5 / 4 / 4 | 1 | 11 | /sujets/[id] |
| `/sujets/[sujetId]/realisation` | `sujets/[sujetId]/realisation/+page.svelte` | Réalisation : responsables, tâches, clôture | Tout membre actif (désigner : admin) | 132 | 60 (45 %) | 5 / 3 / 5 | 3 | 4 | /realisation/[tacheId] |
| `/sujets/[sujetId]/realisation/[tacheId]` | `sujets/[sujetId]/realisation/[tacheId]/+page.svelte` | Tâche : statut, lieu, créneaux, aides, suivi | Tout membre actif | 118 | 28 (24 %) | 12 / 2 / 9 | 6 | 78 | /realisation |

## Web : Vote final

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/sujets/[sujetId]/vote-final` | `sujets/[sujetId]/vote-final/+page.svelte` | Voter (pour/contre/abstention + commentaire), voir verdict, barres, évolution, commentaires | Tout membre actif (masquer : modo) | 264 | 154 (58 %) | 5 / 3 / 5 | 5 | 88 | /sujets/[id] |

## Web : Annonces

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/groupes/[id]/annonces` | `groupes/[id]/annonces/+page.svelte` | Liste d'annonces par onglet (en cours, archives, retirées), filtres | Tout membre actif (publier : modo) | 154 | 31 (20 %) | 1 / 9 / 3 | 2 | 20 | /nouvelle, /[id] |
| `/groupes/[id]/annonces/[announcementId]` | `groupes/[id]/annonces/[announcementId]/+page.svelte` | Lecture d'une annonce, confirmation de lecture, gestion | Tout membre actif (gérer : modo/auteur) | 172 | 46 (27 %) | 4 / 6 / 0 | 3 | 0 | /modifier, /partage |
| `/groupes/[id]/annonces/[announcementId]/modifier` | `groupes/[id]/annonces/[announcementId]/modifier/+page.svelte` | Modifier une annonce | Admin ou auteur | 158 | 94 (59 %) | 3 / 1 / 11 | 1 | 0 | annonce |
| `/groupes/[id]/annonces/[announcementId]/partage` | `groupes/[id]/annonces/[announcementId]/partage/+page.svelte` | Lien public de l'annonce | Admin + modérateur | 121 | 61 (50 %) | 3 / 1 / 2 | 1 | 16 | annonce |
| `/groupes/[id]/annonces/nouvelle` | `groupes/[id]/annonces/nouvelle/+page.svelte` | Publier une annonce (11 champs) | Admin + modérateur | 161 | 95 (59 %) | 3 / 1 / 11 | 1 | 0 | /annonces |

## Web : Événements

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/groupes/[id]/agenda` | `groupes/[id]/agenda/+page.svelte` | Agenda : propositions, filtres, calendrier, liste mensuelle | Tout membre actif | 137 | 12 (9 %) | 1 / 16 / 2 | 4 | 7 | /evenements/[id], /nouveau |
| `/groupes/[id]/evenements/[eventId]` | `groupes/[id]/evenements/[eventId]/+page.svelte` | Fiche événement : réponse, participants, calendrier .ics, décision sur proposition, gestion | Tout membre actif (gérer : modo/organisateur) | 336 | 185 (55 %) | 8 / 11 / 3 | 5 | 42 | /modifier, /invites |
| `/groupes/[id]/evenements/[eventId]/invites` | `groupes/[id]/evenements/[eventId]/invites/+page.svelte` | Invités extérieurs et lien public | Admin + modérateur | 294 | 172 (59 %) | 6 / 1 / 4 | 3 | 16 | événement |
| `/groupes/[id]/evenements/[eventId]/modifier` | `groupes/[id]/evenements/[eventId]/modifier/+page.svelte` | Modifier un événement (15 champs) | Organisateur/modo | 246 | 191 (78 %) | 1 / 1 / 15 | 0 | 6 | événement |
| `/groupes/[id]/evenements/nouveau` | `groupes/[id]/evenements/nouveau/+page.svelte` | Créer ou proposer un événement (15 champs) | Tout membre actif (créer : modo, sinon proposer) | 249 | 197 (79 %) | 1 / 1 / 15 | 0 | 9 | /agenda |

## Web : Sondages

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/groupes/[id]/sondages` | `groupes/[id]/sondages/+page.svelte` | Liste des sondages (en cours, terminés) | Tout membre actif (créer : modo) | 136 | 17 (13 %) | 1 / 8 / 2 | 1 | 11 | /nouveau, /[id] |
| `/groupes/[id]/sondages/[pollId]` | `groupes/[id]/sondages/[pollId]/+page.svelte` | Répondre, résultats, noms, transformer en sujet/événement, gérer | Tout membre actif (gérer : modo) | 385 | 121 (31 %) | 5 / 9 / 4 | 7 | 13 | /invites |
| `/groupes/[id]/sondages/[pollId]/invites` | `groupes/[id]/sondages/[pollId]/invites/+page.svelte` | Invités extérieurs du sondage | Admin + modérateur | 100 | 60 (60 %) | 3 / 1 / 2 | 1 | 50 | sondage |
| `/groupes/[id]/sondages/nouveau` | `groupes/[id]/sondages/nouveau/+page.svelte` | Créer un sondage (13 champs) | Admin + modérateur | 293 | 234 (80 %) | 5 / 1 / 13 | 0 | 4 | /sondages |

## Web : Accès extérieur

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/donnees/telechargement/[token]` | `donnees/telechargement/[token]/+page.svelte` | Téléchargement de l'export de données | Détenteur du jeton | 66 | 29 (44 %) | 0 / 2 / 0 | 0 | 0 | - |
| `/i/[token]` | `i/[token]/+page.svelte` | Réponse à une invitation extérieure + information données | Sans compte (jeton) | 250 | 43 (17 %) | 2 / 2 / 3 | 4 | 172 | /supprimer, /ne-plus-ecrire |
| `/i/[token]/supprime` | `i/[token]/supprime/+page.svelte` | Confirmation de suppression | Sans compte (jeton) | 50 | 0 (0 %) | 0 / 0 / 0 | 0 | 0 | - |
| `/i/[token]/supprimer` | `i/[token]/supprimer/+page.svelte` | Confirmer la suppression de ses données | Sans compte (jeton) | 48 | 0 (0 %) | 1 / 1 / 0 | 0 | 0 | /i/[token] |
| `/ne-plus-ecrire/[token]` | `ne-plus-ecrire/[token]/+page.svelte` | Opposition à tout courriel | Sans compte (jeton) | 60 | 0 (0 %) | 1 / 0 / 0 | 0 | 0 | /fait |
| `/ne-plus-ecrire/[token]/fait` | `ne-plus-ecrire/[token]/fait/+page.svelte` | Confirmation d'opposition | Sans compte (jeton) | 32 | 0 (0 %) | 0 / 0 / 0 | 0 | 0 | - |
| `/p/[token]` | `p/[token]/+page.svelte` | Lien public en lecture seule (annonce/événement) | Sans compte (jeton) | 50 | 0 (0 %) | 0 / 1 / 0 | 1 | 12 | /p/[token]/rejoindre |
| `/p/[token]/rejoindre` | `p/[token]/rejoindre/+page.svelte` | Demander à rejoindre le groupe depuis un lien public | Connecté | 52 | 0 (0 %) | 2 / 1 / 0 | 0 | 32 | /groupes |

## Web : Paramètres et compte

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/bienvenue` | `bienvenue/+page.svelte` | Premier nom d'affichage | Nouveau compte | 28 | 12 (43 %) | 1 / 0 / 1 | 0 | 0 | /groupes |
| `/compte-en-suppression` | `compte-en-suppression/+page.svelte` | Annuler la suppression (délai 30 jours) | Compte en suppression | 73 | 31 (42 %) | 2 / 0 / 0 | 0 | 0 | /connexion |
| `/connexion` | `connexion/+page.svelte` | Saisie de l'e-mail pour recevoir code et lien | Visiteur | 59 | 25 (42 %) | 1 / 0 / 1 | 0 | 0 | /connexion/code |
| `/connexion/code` | `connexion/code/+page.svelte` | Saisie du code à 6 chiffres, renvoi | Visiteur | 55 | 10 (18 %) | 2 / 1 / 1 | 0 | 0 | /connexion, /bienvenue |
| `/connexion/confirmer` | `connexion/confirmer/+page.svelte` | Confirmation de la connexion par lien | Visiteur | 50 | 0 (0 %) | 1 / 1 / 0 | 0 | 0 | /connexion |
| `/notifications` | `notifications/+page.svelte` | Centre de notifications groupé par jour, filtre par groupe, tout lire | Tout membre actif | 57 | 0 (0 %) | 2 / 5 / 0 | 1 | 8 | /parametres/notifications, pages cibles |
| `/parametres` | `parametres/+page.svelte` | Profil : nom principal et nom par groupe | Tout membre actif | 169 | 108 (64 %) | 3 / 1 / 2 | 2 | 0 | 7 autres sections (nav locale) |
| `/parametres/affichage` | `parametres/affichage/+page.svelte` | Thème, palette, taille du texte, bulles | Tout membre actif | 154 | 69 (45 %) | 1 / 1 / 4 | 1 | 59 | /parametres |
| `/parametres/appareils` | `parametres/appareils/+page.svelte` | Sessions actives, déconnexion d'un appareil ou de tous | Tout membre actif | 115 | 30 (26 %) | 2 / 4 / 0 | 2 | 18 | /parametres |
| `/parametres/connexion` | `parametres/connexion/+page.svelte` | Changer l'adresse e-mail (code) | Tout membre actif | 116 | 40 (34 %) | 2 / 1 / 2 | 2 | 0 | /parametres |
| `/parametres/donnees` | `parametres/donnees/+page.svelte` | Export des données, accès à la suppression de compte | Tout membre actif | 205 | 62 (30 %) | 2 / 2 / 0 | 2 | 0 | /parametres/donnees/suppression |
| `/parametres/donnees/suppression` | `parametres/donnees/suppression/+page.svelte` | Conséquences et confirmation de suppression du compte | Tout membre actif | 262 | 21 (8 %) | 1 / 4 / 1 | 2 | 0 | /groupes/[id]/parametres/transfert |
| `/parametres/notifications` | `parametres/notifications/+page.svelte` | Préférence e-mail générale et par groupe | Tout membre actif | 88 | 68 (77 %) | 2 / 1 / 2 | 3 | 13 | /notifications |

## Web : Modération et rôles

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/groupes/[id]/membres/[userId]` | `groupes/[id]/membres/[userId]/+page.svelte` | Fiche membre : sanctions, rôle, actions | Tout membre actif (rôle : admin) | 122 | 27 (22 %) | 1 / 3 / 1 | 4 | 15 | /membres/[userId]/role, /moderation |
| `/groupes/[id]/membres/[userId]/role` | `groupes/[id]/membres/[userId]/role/+page.svelte` | Confirmation d'un changement de rôle | Admin | 83 | 35 (42 %) | 1 / 3 / 0 | 1 | 0 | fiche, /parametres/transfert |
| `/groupes/[id]/mes-sanctions` | `groupes/[id]/mes-sanctions/+page.svelte` | Voir et contester ses sanctions | Tout membre actif | 52 | 13 (25 %) | 1 / 1 / 1 | 0 | 16 | /parametres |
| `/groupes/[id]/moderation` | `groupes/[id]/moderation/+page.svelte` | Centre de modération : signalements, sanctions, journal | Admin + modérateur | 197 | 44 (22 %) | 6 / 4 / 9 | 3 | 60 | /mes-sanctions, fiches |

## Web : Aide et découverte

| Route | Composant principal | But | Rôles | Mots (haute) | dont aide permanente | Boutons / liens / champs | Titres h2 | Texte en script | Voisins |
|---|---|---|---|---|---|---|---|---|---|
| `/parametres/a-propos` | `parametres/a-propos/+page.svelte` | Version, mentions | Tout membre actif | 55 | 20 (36 %) | 0 / 1 / 0 | 0 | 0 | /parametres |
| `/parametres/aide` | `parametres/aide/+page.svelte` | Revoir la découverte guidée, FAQ, contact | Tout membre actif | 166 | 0 (0 %) | 1 / 1 / 0 | 3 | 0 | /parametres |

## Mobile (Flutter) : tous les écrans

Navigation : `go_router` (mobile/lib/presentation/router.dart), sans barre d'onglets inférieure : accueil, puis pile d'écrans ; barre haute avec cloche (`BellButton`) sur la plupart des écrans. Les cases « mots » ci-dessous incluent les classes d'aide du fichier.

| Route | Écran (classe) | Fichier | Domaine | But | Rôles | Mots (haute) | Boutons+icônes / tuiles cliquables / champs |
|---|---|---|---|---|---|---|---|
| `/connexion` | LoginScreen | `screens/login_screen.dart` | Accueil | Connexion e-mail + code | Visiteur | 84 | 3 / 0 / 2 |
| `/profil` | ProfileScreen | `screens/profile_screen.dart` | Paramètres et compte | Premier nom d'affichage | Nouveau compte | 30 | 1 / 0 / 1 |
| `/` | HomeScreen | `screens/home_screen.dart` | Accueil | Liste des groupes + indicateurs | Membre | 77 | 8 / 1 / 0 |
| `/notifications` | NotificationsScreen | `screens/notifications_screen.dart` | Paramètres et compte | Notifications groupées | Membre | 45 | 3 / 1 / 0 |
| `/rejoindre` | JoinGroupScreen | `screens/join_group_screen.dart` | Groupes | Rejoindre par invitation | Connecté | 128 | 4 / 0 / 1 |
| `/preferences-notifications` | PreferencesScreen | `screens/preferences_screen.dart` | Paramètres et compte | Préférences e-mail | Membre | 71 | 1 / 0 / 1 |
| `/groupes/:id` | GroupScreen | `screens/group_screens.dart` | Groupes | Groupe : à la une, liens, onglets projets/clos/participants | Membre | 120 | 6 / 3 / 1 |
| `/groupes/:id/parametres` | GroupSettingsScreen | `screens/group_screens.dart` | Groupes | Notifications du groupe et départ | Membre | 110 | 4 / 0 / 0 |
| `/groupes/:id/projet/nouveau` | ProjectFormScreen | `debate/proposal_screens.dart` | Groupes | Créer un projet | Admin/modo | 37 | 0 / 0 / 0 |
| `/groupes/:id/annonces` | AnnouncementsScreen | `screens/announcement_screens.dart` | Annonces | Liste d'annonces | Membre | 64 | 3 / 2 / 3 |
| `/groupes/:id/annonces/:id` | AnnouncementDetailScreen | `screens/announcement_screens.dart` | Annonces | Lecture + confirmation | Membre | 63 | 3 / 0 / 0 |
| `/groupes/:id/agenda` | AgendaScreen | `screens/event_screens.dart` | Événements | Agenda | Membre | 50 | 2 / 2 / 2 |
| `/groupes/:id/evenements/:id` | EventDetailScreen | `screens/event_screens.dart` | Événements | Fiche + réponse | Membre | 196 | 7 / 0 / 0 |
| `/groupes/:id/sondages` | PollsScreen | `screens/poll_screens.dart` | Sondages | Liste de sondages | Membre | 47 | 1 / 2 / 0 |
| `/groupes/:id/sondages/:id` | PollDetailScreen | `screens/poll_screens.dart` | Sondages | Répondre / résultats | Membre | 136 | 2 / 0 / 0 |
| `/projets/:id` | ProjectScreen | `screens/browse_screens.dart` | Groupes | Projet : sujets | Membre | 17 | 1 / 1 / 0 |
| `/projets/:id/sujet-nouveau` | SujetProposalScreen | `debate/proposal_screens.dart` | Sujets et débat | Proposer un sujet | Membre | 43 | 0 / 0 / 0 |
| `/sujets/:id` | SujetScreen | `debate/sujet_screen.dart` | Sujets et débat | Page du sujet (selon l'état) (avec sections partagées du débat) | Membre | 1047 | 30 / 12 / 1 |
| `/sujets/:id/choix-nouveau` | ChoixFormScreen | `debate/choix_screens.dart` | Sujets et débat | Créer un choix | Membre | 93 | 0 / 0 / 0 |
| `/sujets/:id/choix/:id` | ChoixScreen | `debate/choix_screens.dart` | Sujets et débat | Choix : options, avis, vote | Membre | 233 | 3 / 3 / 0 |
| `/sujets/:id/compte-rendu` | CompteRenduScreen | `debate/review_screens.dart` | Sujets et débat | Relecture | Membre | 87 | 1 / 0 / 0 |
| `/sujets/:id/points-accord` | PointsAccordScreen | `debate/review_screens.dart` | Sujets et débat | Points d'accord | Membre | 47 | 0 / 0 / 0 |
| `/sujets/:id/vote-final` | VoteFinalScreen | `debate/vote_final_screen.dart` | Vote final | Vote final + résultats | Membre | 163 | 4 / 1 / 0 |
| `/sujets/:id/question-nouvelle` | QuestionFormScreen | `debate/question_screens.dart` | Sujets et débat | Poser une question | Membre | 45 | 0 / 0 / 0 |
| `/sujets/:id/questions/:id` | QuestionScreen | `debate/question_screens.dart` | Sujets et débat | Question + réponses | Membre | 164 | 5 / 2 / 0 |
| `/sujets/:id/probleme-nouveau` | ProblemeFormScreen | `debate/probleme_screens.dart` | Sujets et débat | Signaler un problème | Membre | 48 | 0 / 0 / 0 |
| `/sujets/:id/problemes/:id` | ProblemeScreen | `debate/probleme_screens.dart` | Sujets et débat | Problème + solutions | Membre | 188 | 3 / 2 / 0 |
| `/sujets/:id/raison/:camp` | ArgumentFormScreen | `debate/argument_form_screen.dart` | Sujets et débat | Donner une raison pour/contre | Membre | 136 | 0 / 0 / 0 |

S'ajoutent : écran de démarrage (`_Splash`), page « Page introuvable », écran d'erreur de configuration. Total mots mobile (hors splash/404) : 3569.

### Fonctions présentes sur le web et **absentes** du mobile (aucun écran dans `router.dart`)

- Créer/modifier une annonce, un événement, un sondage (le mobile ne fait que lire et répondre).
- Inviter des membres (lien d'invitation), traiter les demandes d'adhésion, gérer les rôles, transférer l'administration.
- Centre de modération, sanctions, contestation, journal.
- Paramètres du groupe (anonymat, seuils, annonces, sondages) : le mobile n'a que notifications + quitter.
- Réalisation d'un sujet (responsables, tâches, créneaux).
- Clore/rouvrir un projet ; créer un groupe.
- Paramètres de compte : affichage, appareils, données, suppression, changement d'e-mail, aide, à-propos, découverte guidée.
- Accès extérieur (liens publics, invités, opposition) : par nature web seulement.

### Fonctions présentes sur le mobile et absentes du web

- Aucune route propre ; le mobile expose `/preferences-notifications` (équivalent de `/parametres/notifications`) et un onglet `?onglet=` dans le groupe (équivalent des onglets web).
