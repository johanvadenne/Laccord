# Certification des groupes et modèles de projet

*Version 0.2 — 4 octobre 2026 — document de travail*

---

# Partie A — Certification des groupes de village (V2)

## A.1 Principe

Une commune peut compter plusieurs groupes : celui de la mairie et des groupes d'habitants (rue, impasse, hameau, quartier). La certification distingue le **groupe officiel de la commune**, reconnu par la mairie, qui affiche un badge « Groupe officiel ».

| | Groupe d'habitants | Groupe officiel (certifié) |
| --- | --- | --- |
| Création | Par n'importe quel utilisateur | Par n'importe quel utilisateur, puis certification |
| Nombre par commune | Illimité | Un seul |
| Badge | Aucun | « Groupe officiel » |
| Recherchable par commune | Non | Oui (R-1232) |
| Réponses officielles (« Réponse de la mairie ») | Non | Oui (R-725) |
| Noms réservés (« Mairie de… ») | Interdits | Autorisés |

## A.2 Parcours de certification

1. Un administrateur du groupe demande la certification depuis les paramètres du groupe (section Certification).
2. La commune du groupe est reprise (choisie à la création).
3. **Vérification principale** : l'application envoie un code à l'**adresse e-mail officielle de la mairie**, telle qu'elle figure dans l'annuaire de l'administration. La personne qui reçoit le code le saisit dans l'application.
4. **Vérification de secours** : si l'adresse officielle est inaccessible ou absente, l'administrateur envoie un document officiel (courrier signé du maire, délibération du conseil municipal), vérifié par l'équipe de la plateforme.
5. Le groupe reçoit le badge « Groupe officiel » ; ses administrateurs et membres sont notifiés.

- R-A01 : l'adresse e-mail officielle est récupérée depuis l'annuaire de l'administration, jamais saisie par le demandeur.
- R-A02 : la vérification par document est traitée depuis la console d'administration de la plateforme.

## A.3 Règles

- R-A10 : **un seul groupe certifié par commune**, identifié par son code officiel de commune.
- R-A11 : **revendication** : si un groupe existe déjà et que la mairie souhaite le faire certifier plutôt que d'en créer un nouveau, ses représentants en font la demande ; après vérification, ils en deviennent administrateurs, et les anciens administrateurs sont prévenus et conservent leur rôle sauf décision contraire de la mairie.
- R-A12 : **retrait** : la certification peut être retirée à la demande de la mairie (vérifiée par la même méthode) ou par l'équipe de la plateforme en cas d'abus.
- R-A13 : **renouvellement** : après chaque renouvellement du conseil municipal, la mairie est invitée à confirmer la certification ; sans confirmation dans un délai de 3 mois (proposition), le badge est suspendu.
- R-A14 : les noms réservés (« Mairie de… », « Commune de… ») ne sont autorisés que pour le groupe certifié de la commune concernée.

## A.4 Extension aux associations (V2 et au-delà)

- Vérification par le numéro au Répertoire national des associations (RNA).
- Badge « Association vérifiée ».

---

# Partie B — Modèles de projet

## B.1 Principe

Un modèle prépare un projet pour qu'il soit créé en moins d'une minute. Tout son contenu reste modifiable ou supprimable (R-460).

Un modèle définit :

| Élément | Exemple (Aménagement) |
| --- | --- |
| Questions guidées | Pourquoi ? (« Quel problème ou quelle envie ? »), Quoi ?, Qui est concerné ?, Pour quand ? |
| Sujets suggérés | « Faut-il aménager… ? » |
| Tâches typées proposées | Devis, Lieu, Document (autorisation), Bénévoles (travaux) |
| Réglages conseillés | Durée du débat, vote d'intérêt activé |

## B.2 Modèles de la plateforme (V1)

| Modèle | Sujets suggérés | Tâches typées proposées |
| --- | --- | --- |
| **Aménagement** | « Faut-il aménager… ? », « Où l'installer ? » | Devis, Lieu, Document (autorisation), Bénévoles |
| **Organiser un événement** | — | Sondage de dates, Lieu, Matériel, Bénévoles, Communication ; événement à compléter |
| **Achat collectif** | « Quel produit choisir ? » | Devis (comparaison et vote), Document (bon de commande), Simple (répartition) |
| **Environnement** | « Faut-il organiser… ? » (nettoyage, plantations, tri) | Lieu, Matériel, Bénévoles, Communication ; événement de chantier collectif |
| **Sécurité et voirie** | « Faut-il installer… ? » (ralentisseur, éclairage, stationnement), « Où ? » | Lieu, Devis, Document (demande à la mairie ou au département), Communication |
| **Projet libre** | — | — |

- R-B01 : les modèles de la plateforme sont maintenus par l'équipe de la plateforme et peuvent évoluer ; les projets déjà créés ne sont pas modifiés.
- R-B02 : le libellé des modèles s'adapte au type de groupe (exemple : « Sécurité et voirie » n'est proposé qu'aux groupes de type Village).

## B.3 Modèles du groupe

- R-B10 : un administrateur ou un modérateur peut **enregistrer un projet comme modèle** (« Enregistrer comme modèle »), depuis le menu « ⋯ » du projet.
- R-B11 : le modèle reprend la description, les sujets (sans leurs contributions ni leurs résultats), les tâches (sans responsables ni statut) et les réglages du projet.
- R-B12 : les modèles du groupe apparaissent dans le choix du modèle à la création d'un projet, dans une section « Modèles de votre groupe », au-dessus des modèles de la plateforme.
- R-B13 : les modèles du groupe sont gérés dans les paramètres du groupe (section « Modèles de projet ») : renommer, modifier, supprimer.
- R-B14 : les modèles d'un groupe ne sont pas visibles par les autres groupes, sauf s'ils sont publiés dans la bibliothèque en ligne (B.5).

## B.5 Bibliothèque de modèles en ligne

Une section où les groupes partagent leurs modèles avec tous les autres groupes de l'application.

**Publier un modèle**

- R-B20 : un administrateur peut publier un modèle de son groupe dans la bibliothèque, avec un titre, une description, une catégorie et le type de groupe concerné.
- R-B21 : avant publication, l'application retire automatiquement toute donnée personnelle (noms, adresses e-mail, responsables) et affiche un aperçu de ce qui sera publié.
- R-B22 : le modèle publié indique le nom du groupe qui l'a créé, sauf si l'administrateur choisit de publier anonymement.
- R-B23 : l'auteur peut mettre à jour ou retirer son modèle ; les groupes qui l'ont déjà utilisé gardent leur copie.

**Trouver et utiliser un modèle**

- R-B25 : la bibliothèque est accessible depuis le choix du modèle à la création d'un projet (« Parcourir la bibliothèque ») et depuis les paramètres du groupe.
- R-B26 : recherche par mot-clé, filtres par catégorie et par type de groupe, tri par popularité ou par date.
- R-B27 : chaque modèle affiche son **nombre d'utilisations** (« Utilisé par 42 groupes »).
- R-B28 : utiliser un modèle le copie dans les modèles du groupe ; il devient entièrement modifiable.

**Modération**

- R-B30 : tout modèle peut être signalé ; les signalements sont traités par l'équipe de la plateforme.

**Certification (V2)**

- R-B31 : l'équipe de la plateforme peut certifier des modèles de qualité, ou ceux publiés par des organisations vérifiées (fédération d'associations, association nationale vers ses antennes locales) ; ils affichent un badge « Modèle certifié » et sont mis en avant.

## B.4 Choix du modèle à la création d'un projet

```
┌─────────────────────────────────┐
│ Par quoi voulez-vous commencer ? │
├─────────────────────────────────┤
│ MODÈLES DE VOTRE GROUPE          │
│ 🎉 Fête du village (2025)        │
├─────────────────────────────────┤
│ MODÈLES PROPOSÉS                 │
│ 🏗 Aménagement                   │
│ 📅 Organiser un événement        │
│ 🛒 Achat collectif               │
│ 🌱 Environnement                 │
│ 🚦 Sécurité et voirie            │
│ ✏️ Projet libre                  │
└─────────────────────────────────┘
```

---

## Impacts sur les autres documents

- **Fiche page projet, section 11.1** : remplacer la liste des modèles par celle de la partie B, et ajouter les modèles du groupe.
- **Fiche page projet, menu « ⋯ »** : ajouter « Enregistrer comme modèle ».
- **Fiche gestion des groupes** : la section Certification des paramètres est active en V2.
- **À concevoir** : console d'administration de la plateforme (vérification des documents, revendications, retraits, escalades, modération et certification des modèles de la bibliothèque).

## Décisions

- **Q-96 (décidé)** : une bibliothèque de modèles en ligne permet aux groupes de partager leurs modèles, avec le nombre d'utilisations ; la certification des modèles est prévue en V2 (B.5).
