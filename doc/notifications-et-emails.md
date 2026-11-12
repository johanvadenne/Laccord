# Notifications et e-mails

*Version 0.1 — 6 octobre 2026 — document de travail*

Cette fiche décrit le centre de notifications, les règles d'envoi, le catalogue des notifications et les e-mails envoyés par l'application.

---

## 1. Canaux

| Canal | Description |
| --- | --- |
| Push | Notification sur le téléphone (Firebase Cloud Messaging, Apple Push) |
| E-mail | Envoyé par le SMTP Infomaniak |
| Centre de notifications | Liste dans l'application, accessible par la cloche |

Toute notification push ou e-mail est aussi enregistrée dans le centre de notifications.

---

## 2. Centre de notifications

```
┌─────────────────────────────────┐
│ (←)    Notifications  [Tout lire]│
├─────────────────────────────────┤
│ AUJOURD'HUI                      │
│ ● 🗳 Le vote sur la zone         │
│   d'apiculture se termine demain │
│   Village de Saint-X · 9 h       │
│ ● 💬 3 nouvelles réponses à votre│
│   argument · Zone d'apiculture   │
│ HIER                             │
│   📢 Coupure d'eau jeudi 8 h-12 h │
│   Village de Saint-X · 18 h      │
└─────────────────────────────────┘
```

- R-1600 : la cloche est placée dans l'en-tête de l'écran d'accueil, à côté de la photo de profil ; un point indique la présence de notifications non lues.
- R-1601 : les notifications sont groupées par jour ; les non lues sont signalées par un point et une mise en évidence.
- R-1602 : un appui ouvre directement l'écran concerné et marque la notification comme lue.
- R-1603 : un bouton « Tout lire » marque toutes les notifications comme lues.
- R-1604 : les notifications sont conservées 90 jours (proposition).
- R-1605 : un filtre permet d'afficher toutes les notifications ou seulement celles d'un groupe.

---

## 3. Règles d'envoi

### 3.1 Anti-saturation

- R-1610 : **regroupement** : les notifications de même nature sur un même élément sont regroupées (« 5 nouvelles réponses dans Zone d'apiculture »).
- R-1611 : **limite par sujet** : une notification non importante au maximum par heure et par sujet ; les suivantes sont regroupées.
- R-1612 : **heures calmes** respectées, sauf annonces urgentes (R-1310, R-1311).
- R-1613 : **réglages de l'utilisateur** respectés : généraux, par groupe (R-1315).
- R-1614 : un utilisateur ne reçoit jamais de notification pour sa propre action.

### 3.2 Rédaction

- R-1620 : style unique : **qui, quoi, où**, en deux lignes maximum (« Marie a répondu à votre question · Zone d'apiculture »).
- R-1621 : vocabulaire courant (fiches d'interface, sections « Vocabulaire »).
- R-1622 : en mode anonyme, le nom de l'auteur est remplacé par « Un membre ».
- R-1623 : **jamais le contenu d'un vote** ni la position d'un votant.

### 3.3 Écran verrouillé

- R-1625 : une option « Masquer le contenu sur l'écran verrouillé » (désactivée par défaut) remplace le texte par « Nouvelle notification de *nom de l'application* ».

### 3.4 Autorisation des notifications push

- R-1630 : l'autorisation n'est **pas demandée au premier lancement**, mais juste après l'arrivée dans un premier groupe, précédée d'une explication : « Activez les notifications pour savoir quand un vote vous attend. »
- R-1631 : si l'utilisateur refuse, un rappel discret est proposé plus tard dans les paramètres de notification, avec la marche à suivre pour l'activer.

---

## 4. Catalogue des notifications

*I = notification importante (envoyée même avec le réglage « Importantes seulement »).*

### 4.1 Débat et votes

| Déclencheur | Destinataires | Push | E-mail | I |
| --- | --- | :---: | :---: | :---: |
| Nouveau sujet en « Faut-il en discuter ? » | Membres ayant accès | ✅ | ❌ | ✅ |
| Sujet ouvert au débat | Membres ayant accès | ✅ | ❌ | ❌ |
| Nouvelle contribution dans un sujet suivi | Intéressés | Regroupé | ❌ | ❌ |
| Réponse à mon argument, ma question, ma solution | Auteur | ✅ | ❌ | ✅ |
| Réponse retenue à ma question | Auteur de la réponse | ✅ | ❌ | ❌ |
| Amélioration de la solution que je soutiens | Soutiens | ✅ | ❌ | ❌ |
| Sous-débat clôturé ou transformé | Intéressés | Regroupé | ❌ | ❌ |
| Point d'accord validé | Intéressés | ❌ | ❌ | ❌ |
| Compte rendu à relire | Membres ayant accès | ✅ | ✅ | ✅ |
| Vote final ouvert | Membres ayant accès | ✅ | ✅ | ✅ |
| Vote se termine dans 24 h | Non-votants | ✅ | ❌ | ✅ |
| Résultats disponibles | Membres ayant accès | ✅ | ❌ | ✅ |
| Vote prolongé (égalité) | Membres ayant accès | ✅ | ❌ | ✅ |
| Proposition de sujet validée ou refusée | Auteur | ✅ | ✅ | ✅ |

### 4.2 Réalisation et tâches

| Déclencheur | Destinataires | Push | E-mail | I |
| --- | --- | :---: | :---: | :---: |
| Désignation comme responsable | Membre désigné | ✅ | ✅ | ✅ |
| Tâche attribuée | Responsable | ✅ | ❌ | ✅ |
| Échéance d'une tâche dans 48 h | Responsables | ✅ | ❌ | ✅ |
| « Je peux aider » sur ma tâche | Responsables | ✅ | ❌ | ❌ |
| Aide acceptée ou déclinée | Membre volontaire | ✅ | ❌ | ❌ |
| Nouvelle d'avancement | Intéressés du sujet | Regroupé | ❌ | ❌ |
| Rappel de créneau bénévole (veille) | Inscrits | ✅ | ❌ | ✅ |

### 4.3 Annonces, événements, sondages

| Déclencheur | Destinataires | Push | E-mail | I |
| --- | --- | :---: | :---: | :---: |
| Annonce information | Membres concernés | Selon réglages | ❌ | ❌ |
| Annonce importante | Membres concernés | ✅ | ✅ | ✅ |
| Annonce urgente | Membres concernés | ✅ (même en heures calmes) | ✅ | ✅ |
| Nouvel événement | Membres concernés | ✅ | ❌ | ❌ |
| Rappel d'événement (veille) | « Je viens », « Peut-être » | ✅ | ❌ | ✅ |
| Événement modifié ou annulé | « Je viens », « Peut-être » | ✅ | ✅ | ✅ |
| Place libérée (liste d'attente) | Membre inscrit | ✅ | ✅ | ✅ |
| Nouveau sondage | Membres concernés | ✅ | ❌ | ✅ |
| Sondage se termine dans 24 h | Non-répondants | ✅ | ❌ | ❌ |
| Proposition d'événement validée ou refusée | Auteur | ✅ | ✅ | ✅ |

### 4.4 Groupe et adhésion

| Déclencheur | Destinataires | Push | E-mail | I |
| --- | --- | :---: | :---: | :---: |
| Nouvelle demande d'adhésion | Administrateurs | ✅ | ❌ | ✅ |
| Adhésion acceptée ou refusée | Demandeur | ✅ | ✅ | ✅ |
| Nouveau rôle attribué | Membre | ✅ | ❌ | ✅ |
| Ajout ou retrait d'un sous-groupe | Membre | ❌ | ❌ | ❌ |
| Proposition de sujet ou d'événement à valider | Administrateurs, modérateurs | ✅ | ❌ | ✅ |

### 4.5 Modération

| Déclencheur | Destinataires | Push | E-mail | I |
| --- | --- | :---: | :---: | :---: |
| Nouveau signalement | Administrateurs, modérateurs | ✅ | ❌ | ✅ |
| Contenu masqué | Auteur | ✅ | ✅ | ✅ |
| Avertissement, restriction, suspension, exclusion | Membre concerné | ✅ | ✅ | ✅ |
| Contestation reçue | Administrateur examinateur | ✅ | ✅ | ✅ |
| Décision sur une contestation | Membre concerné | ✅ | ✅ | ✅ |
| Signalement traité | Auteur du signalement | ❌ | ❌ | ❌ |

### 4.6 Compte et abonnement

| Déclencheur | Destinataires | Push | E-mail | I |
| --- | --- | :---: | :---: | :---: |
| Connexion depuis un nouvel appareil | Utilisateur | ❌ | ✅ | ✅ |
| Dépassement de palier | Administrateurs du groupe | ✅ | ✅ | ✅ |
| Stockage utilisé à 80 % | Administrateurs du groupe | ✅ | ✅ | ✅ |
| Échec de paiement | Gestionnaire de l'abonnement | ✅ | ✅ | ✅ |
| Renouvellement à venir | Gestionnaire de l'abonnement | ❌ | ✅ | ✅ |

---

## 5. E-mails

### 5.1 Familles

| Famille | Exemples | Désinscription |
| --- | --- | --- |
| Transactionnels | Connexion (code et lien), vérification d'adresse, invitations, adhésion acceptée, nouvelle connexion, suppression de compte, export des données, invitations externes | Non (indispensables) |
| Notifications | Notifications marquées « E-mail » dans le catalogue | Oui, par les réglages |
| Résumé | Résumé quotidien ou hebdomadaire | Oui |
| Facturation | Factures, échec de paiement, renouvellement, dépassement de palier | Non |

### 5.2 Résumé

- Contenu : actions attendues, décisions prises, nouveaux sujets, prochains événements, par groupe.
- R-1650 : un résumé vide n'est pas envoyé.

### 5.3 Conception

- R-1655 : modèles simples, lisibles sur téléphone, avec une **version texte** et conformes aux règles d'accessibilité.
- R-1656 : les invitations portent **l'identité du groupe** (logo, nom) et le nom de la personne qui invite.
- R-1657 : chaque e-mail non indispensable contient un lien de désinscription en un clic.
- R-1658 : pied de page : nom de l'application, lien vers les paramètres de notification, mentions légales.
- R-1659 : adresse d'expédition dédiée (par exemple `notifications@tonsite.fr`) ; les réponses sont dirigées vers le support.

### 5.4 Délivrabilité

- R-1665 : le domaine d'envoi est configuré avec **SPF, DKIM et DMARC**, pour éviter que les e-mails (notamment les liens de connexion) arrivent dans les courriers indésirables.
- R-1666 : les adresses en erreur permanente sont désactivées pour les envois non indispensables.
- R-1667 : les envois en nombre passent par la file d'attente (pg-boss) et sont étalés dans le temps.

---

## 6. Impacts sur les autres documents

- **Fiche écran d'accueil, section 2** : ajouter la cloche dans l'en-tête, à côté de la photo de profil.
- **Fiche paramètres de l'utilisateur, section 4** : ajouter l'option « Masquer le contenu sur l'écran verrouillé ».
- **Choix techniques** : configuration SPF, DKIM, DMARC ; modèles d'e-mails ; centre de notifications en base.
