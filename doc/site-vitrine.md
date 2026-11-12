# Site vitrine

*Version 0.1 — 6 octobre 2026 — document de travail*

Le site vitrine présente l'application, affiche les tarifs et permet de souscrire un abonnement. Il est indispensable puisque les abonnements se vendent sur le site (fiche « Modèle économique », section 6).

---

## 1. Technique

- Construit avec **SvelteKit**, comme l'application web, pour rester sur une seule technologie.
- Rendu côté serveur, adapté au référencement dans les moteurs de recherche.
- Même domaine que l'application (par exemple `tonsite.fr` pour le site, `app.tonsite.fr` pour l'application web).
- Respect des règles d'accessibilité (fiche « Accessibilité (RGAA) »).
- Aucun traceur publicitaire ; mesure d'audience respectueuse de la vie privée, sans bandeau de cookies si possible (outil exempté de consentement, à vérifier).

---

## 2. Pages

| Page | Contenu |
| --- | --- |
| **Accueil** | La promesse en une phrase, une démonstration animée du parcours (sujet → débat → vote → réalisation), le témoignage du groupe pilote, les boutons « Essayer la démo » et « Créer mon groupe » |
| **Fonctionnalités** | Le débat (balance, points d'accord), les votes, les comptes rendus, la réalisation (tâches typées), les annonces et événements |
| **Pour qui** | Trois parcours : communes, associations, voisins et collectifs, avec des exemples concrets |
| **Tarifs** | Grille transparente, calculateur, réduction associative, questions fréquentes sur le paiement |
| **Confiance** | Hébergement en Suisse, RGPD, réversibilité, pas de publicité ni de revente, accessibilité, moindre accès de l'équipe |
| **Démonstration** | Accès au groupe de démonstration, prise de rendez-vous pour les mairies |
| **Aide** | Questions fréquentes, guides (créer un groupe, inviter, organiser un débat), contact |
| **Pages légales** | Mentions légales, conditions d'utilisation, conditions générales de vente, politique de confidentialité, déclaration d'accessibilité |

---

## 3. Page Tarifs

### 3.1 Calculateur

```
┌─────────────────────────────────┐
│ Combien de membres compte votre  │
│ groupe ?                         │
│ [────────●──────────]  320       │
│                                 │
│ ☐ Nous sommes une association    │
│                                 │
│ Votre palier : Palier 2          │
│ 9,99 € par mois                  │
│ 1 Go → 5 Go de stockage          │
│                                 │
│ [ Souscrire ] [ Demander un devis]│
└─────────────────────────────────┘
```

- R-1800 : le calculateur affiche le palier, le prix mensuel et annuel, et le prix associatif si la case est cochée.
- R-1801 : la grille complète est affichée sous le calculateur, avec la liste des fonctionnalités de chaque palier.
- R-1802 : le bouton « Demander un devis » est mis en avant pour les communes et pour les groupes de plus de 2 000 membres.

---

## 4. Espace client

Accessible avec le même compte que l'application.

| Fonction | Description |
| --- | --- |
| Mes groupes | Liste des groupes dont l'utilisateur est administrateur, avec leur palier et leur nombre de membres |
| Souscrire ou changer de palier | Choix du groupe, palier proposé automatiquement selon le nombre de membres, paiement |
| Statut associatif | Saisie du numéro RNA ou SIREN, suivi de la vérification |
| Moyens de paiement | Carte bancaire, prélèvement SEPA |
| Factures | Téléchargement des factures |
| Résiliation | Résiliation en ligne, effective à la fin de la période payée |

### 4.1 Parcours de souscription

1. Choix du groupe.
2. Palier proposé selon le nombre de membres actifs (modifiable vers un palier supérieur).
3. Statut associatif (facultatif) : saisie du numéro RNA ou SIREN.
4. Périodicité : mensuelle ou annuelle (annuelle obligatoire pour le palier 1 associatif, R-1403b).
5. Acceptation des conditions générales de vente, avec la demande de démarrage immédiat et la renonciation au droit de rétractation (R-1436).
6. Paiement.
7. Confirmation et facture par e-mail ; l'abonnement est actif immédiatement dans l'application.

### 4.2 Demande de devis (communes)

1. Formulaire : nom de la commune (suggestions issues du référentiel des communes), nombre d'habitants, contact (nom, fonction, e-mail, téléphone), besoin (nombre de groupes, accompagnement souhaité).
2. Le devis est généré et envoyé par e-mail, et suivi dans la console d'administration.
3. Après réception du bon de commande, l'abonnement est activé ; la facture est déposée sur Chorus Pro.

---

## 5. Page d'invitation

Quand une personne scanne un QR code ou ouvre un lien d'invitation sans avoir l'application :

```
┌─────────────────────────────────┐
│     [Logo du groupe]             │
│  Rejoignez le Village de Saint-X │
│  Invitation de Paul R.           │
│                                 │
│  [ Télécharger sur l'App Store ] │
│  [ Télécharger sur Google Play ] │
│  [ Continuer sur le web ]        │
└─────────────────────────────────┘
```

- R-1810 : la page affiche le nom et le logo du groupe, et le nom de la personne qui invite (pour une invitation nominative).
- R-1811 : l'invitation est conservée après l'installation de l'application, pour que la personne arrive directement dans le groupe (R-102).
- R-1812 : si le lien est expiré ou désactivé, la page l'indique clairement (R-101).

---

## 6. Pages publiques

Le site héberge aussi les pages publiques en lecture seule :

- comptes rendus publiés par lien public (fiche « Compte rendu », R-863) ;
- annonces et événements publiés par lien public (fiche « Annonces, événements et sondages », R-1120) ;
- pages d'invitation personnelle des personnes extérieures (R-1130).

---

## 7. Impacts sur les autres documents

- **Choix techniques** : ajouter le site vitrine et l'espace client (SvelteKit), le prestataire de paiement, la génération des devis et factures, la gestion des liens d'invitation différés (arrivée dans le groupe après installation).
- **Juridique** : rédiger les conditions générales de vente et les pages légales du site.
