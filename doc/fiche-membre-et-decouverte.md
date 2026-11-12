# Fiche d'un membre et découverte de l'application

*Version 0.1 — 6 octobre 2026 — document de travail*

---

# Partie A — Fiche d'un membre

## A.1 Ouverture

- Un appui sur le nom ou la photo d'un membre (contribution, liste des participants, responsable d'une tâche) ouvre une fenêtre légère depuis le bas de l'écran.
- R-1700 : un appui sur « Membre anonyme » n'ouvre aucune fiche.

## A.2 Contenu

```
┌─────────────────────────────────┐
│            (photo)               │
│          Marie Dupont            │
│     Membre depuis mars 2026      │
│         Modératrice              │
├─────────────────────────────────┤
│ [ Signaler ]                     │
└─────────────────────────────────┘
```

| Information | Visible par |
| --- | --- |
| Photo, nom dans le groupe | Tous |
| Membre depuis | Tous |
| Rôle (administrateur, modérateur) | Tous, en texte discret (R-726d) |
| Nom principal du compte | Administrateurs (R-1303) |
| Sous-groupes | Administrateurs, modérateurs |
| Réponses aux questions d'entrée | Administrateurs, modérateurs |
| Sanctions en cours | Administrateurs, modérateurs |

## A.3 Actions

| Action | Disponible pour |
| --- | --- |
| Signaler | Tous |
| Attribuer ou retirer un rôle | Administrateurs *(tranche 17 : fait, section « Rôle dans le groupe » de la fiche)* |
| Ajouter ou retirer d'un sous-groupe | Administrateurs |
| Avertir, restreindre | Administrateurs, modérateurs |
| Suspendre, exclure | Administrateurs |

## A.4 Ce que la fiche n'affiche pas

- R-1705 : **pas de groupes en commun** : ils pourraient révéler des appartenances sensibles (religieuses, politiques, de santé…).
- R-1706 : **pas de statistiques d'activité** (nombre de contributions, de votes) : elles créent de la comparaison et peuvent intimider ceux qui participent peu.

---

# Partie B — Premier lancement et découverte

## B.1 Principes

1. **Pas de série d'écrans de présentation** au démarrage.
2. **Expliquer au bon moment** : chaque fonction est expliquée la première fois qu'on la rencontre.
3. **Demander les autorisations au bon moment**, avec une explication.
4. **Montrer plutôt qu'expliquer** : un groupe de démonstration permet d'essayer sans risque.

## B.2 Premier lancement

**Écran d'accueil unique**

```
┌─────────────────────────────────┐
│          [Logo]                  │
│    Décidons ensemble,            │
│    simplement.                   │
│                                 │
│ Débattez, votez et passez à      │
│ l'action avec votre village,     │
│ votre association, vos voisins.  │
│                                 │
│  [ Continuer avec Google ]       │
│  [ Continuer avec Apple ]        │
│  Autres options de connexion     │
│                                 │
│  Découvrir avec un exemple →     │
└─────────────────────────────────┘
```

*Le slogan est un exemple, à définir avec l'identité du projet.*

**Parcours selon l'arrivée**

| Arrivée | Parcours |
| --- | --- |
| Par une invitation (QR code, lien, e-mail) | Connexion → nom → groupe directement (ou demande d'adhésion) |
| Sans invitation | Connexion → nom → écran d'accueil vide (« Scanner une invitation », « Créer un groupe », « Découvrir avec un exemple ») |

- R-1710 : une personne arrivée par une invitation n'est jamais détournée vers d'autres écrans avant d'atteindre son groupe.

## B.3 Autorisations

| Autorisation | Moment de la demande | Explication affichée avant |
| --- | --- | --- |
| Notifications | Juste après l'arrivée dans un premier groupe | « Activez les notifications pour savoir quand un vote vous attend. » |
| Appareil photo | Au premier appui sur « Scanner un QR code » | « L'appareil photo sert uniquement à lire le QR code. » |
| Photos | Au premier ajout d'une image | « Choisissez une photo à partager avec le groupe. » |
| Localisation | Jamais demandée en V1 | — |

- R-1715 : l'explication s'affiche dans l'application **avant** la demande du système, avec les boutons « Activer » et « Plus tard » ; la demande du système n'est déclenchée que si l'utilisateur choisit « Activer ».

## B.4 Explications au bon moment

| Première fois que… | Explication |
| --- | --- |
| On ouvre un sujet | Trois bulles : la frise, l'avis, le bouton « Participer » |
| On participe | « Choisissez ce que vous voulez faire. Une phrase suffit. » |
| On vote | « Votre vote est secret : personne ne saura ce que vous avez choisi. » |
| On ouvre un projet | Trois bulles : « À faire pour vous », les étapes, le bouton « + » |
| On voit un point d'accord | « Ce point est approuvé par des membres des deux camps. » |
| On ouvre une tâche | « Proposez votre aide en un appui. » |

- R-1720 : chaque explication n'apparaît qu'une fois ; elle peut être passée à tout moment.
- R-1721 : toutes les explications restent accessibles par le bouton « ? » de l'écran concerné, et peuvent être revues depuis les paramètres (« Revoir la découverte guidée »).

## B.5 Liste d'étapes du créateur de groupe

Après la création d'un groupe, une carte « Prochaines étapes » s'affiche en haut de la page du groupe pour les administrateurs :

- [ ] Inviter des membres
- [ ] Créer un premier projet
- [ ] Publier une première annonce
- [ ] Personnaliser la charte

- R-1725 : les cases se cochent automatiquement quand l'action est faite ; la carte disparaît quand tout est fait, ou si l'administrateur la ferme.

## B.6 Groupe de démonstration

Un village fictif (« Village de Démo ») avec des projets, un débat en cours, des arguments, des points d'accord, un vote terminé avec ses résultats, une réalisation en cours, des annonces et des événements.

- R-1730 : accessible depuis l'écran de connexion (« Découvrir avec un exemple »), l'écran d'accueil vide et le site vitrine, **sans création de compte**.
- R-1731 : le visiteur peut tout consulter et essayer les actions (donner un avis, réagir, voter) ; ses actions ne sont visibles que par lui et sont effacées à la fin de sa visite.
- R-1732 : un bandeau permanent indique « Groupe de démonstration : les données sont fictives », avec un bouton « Créer mon groupe ».
- R-1733 : le contenu du groupe de démonstration est géré depuis la console d'administration de la plateforme.

---

## Impacts sur les autres documents

- **Fiche connexion et inscription** : ajouter le lien « Découvrir avec un exemple » et la phrase de présentation.
- **Fiche écran d'accueil, section 8** : ajouter « Découvrir avec un exemple » à l'état « Aucun groupe ».
- **Fiche page d'un groupe** : ajouter la carte « Prochaines étapes » pour les administrateurs d'un nouveau groupe.
- **Console d'administration** : gestion du groupe de démonstration.

---

## Mise en œuvre (tranche 15)

- **Fiche d'un membre** : `GET /groups/:id/members/:userId/fiche`, page `/groupes/:id/membres/:userId`. Visible des seuls membres **actifs** non suspendus ;
  404 (identique) pour une demande en attente, un ancien membre, un compte supprimé ou un autre groupe. Contenu : nom dans le groupe, ancienneté,
  rôle dans CE groupe ; nom principal (administrateurs, s'il diffère) ; sanctions en cours sans motif (administrateurs et modérateurs). **Jamais** de
  groupes en commun (R-1705), de statistiques (R-1706) ni d'adresse. Aucun lien n'est posé sur « Membre anonyme » / « Membre N » (aucun identifiant n'est
  fourni à l'écran) ni sur un ancien membre (`linkable: false`). Les actions de modération renvoient au centre de modération existant ; « signaler »
  reste attaché aux contributions (aucune fonction nouvelle).
- **Découverte (B.4, R-1720, R-1721)** : six explications (sujet, participer, vote, projet, point d'accord, tâche), montrées une seule fois (`user_preferences.decouverteVue`,
  ajout atomique et idempotent), rouvrables par le bouton « ? », réinitialisables depuis Paramètres, Aide. Aucune redirection n'est ajoutée au parcours :
  une personne arrivée par une invitation atteint son groupe sans détour (R-1710).
- **Étapes du créateur (B.5, R-1725)** : carte « Prochaines étapes » pour les administrateurs ; cases cochées d'après les données (invitation ou autre
  membre, projet, annonce, paramètre modifié) ; disparaît quand tout est fait ou après « Fermer cette carte » (`groups.etapesFermeesAt`). La charte du groupe
  n'existant pas encore, l'étape « Personnaliser la charte » est remplacée par « Régler les paramètres du groupe ».
- Hors périmètre : groupe de démonstration, autorisations système, QR.

- **Noms et usurpation** : un nom (principal ou par groupe) égal à celui d'un autre membre du groupe est refusé, après normalisation (NFKC, casse, accents, ponctuation, homoglyphes cyrilliques/grecs courants), de même que les mots d'autorité en préfixe (Administrateur, Modération, Équipe, Support, Laccord…) ; 2 caractères au moins.
