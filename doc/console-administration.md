# Console d'administration de la plateforme

*Version 0.1 — 6 octobre 2026 — document de travail*

La console est l'espace réservé à l'équipe de la plateforme (l'éditeur de l'application). Elle n'est pas accessible aux utilisateurs, ni aux administrateurs de groupes.

---

## 1. Principes

1. **Un espace séparé** : application web distincte, à une adresse dédiée (par exemple `admin.tonsite.fr`), construite avec SvelteKit.
2. **Le moindre accès** : l'équipe voit les informations de gestion, **jamais le contenu des débats privés**, sauf le contenu précis d'un signalement escaladé.
3. **Tout est tracé** : chaque action de l'équipe est inscrite dans un journal d'audit.
4. **Des rôles** : chaque membre de l'équipe ne voit que ce dont il a besoin.

---

## 2. Sécurité d'accès

- R-1500 : connexion par compte nominatif, avec **double authentification obligatoire** (application d'authentification ou clé de sécurité).
- R-1501 : les comptes de la console sont distincts des comptes utilisateurs de l'application.
- R-1502 : session courte (proposition : déconnexion après 30 minutes d'inactivité).
- R-1503 : l'accès peut être restreint à certaines adresses réseau (option).
- R-1504 : toute connexion à la console est inscrite au journal d'audit.

---

## 3. Rôles de l'équipe

| Rôle | Accès |
| --- | --- |
| Administrateur de la plateforme | Tous les modules, gestion de l'équipe |
| Support | Utilisateurs, groupes (informations de gestion), aide au compte |
| Modération | Signalements escaladés, bibliothèque de modèles |
| Comptabilité | Abonnements, devis, factures, vérifications d'associations |

- R-1510 : une même personne peut cumuler plusieurs rôles (au lancement, l'éditeur les a tous).

---

## 4. Modules

### 4.1 Tableau de bord

- Nombre de groupes (par palier), de membres, d'utilisateurs actifs.
- Abonnements actifs, revenus du mois, échecs de paiement.
- Éléments en attente : signalements, vérifications d'associations, devis, certifications (V2).

### 4.2 Groupes

| Visible | Non visible |
| --- | --- |
| Nom, type, commune, périmètre, date de création | Contenu des débats, contributions, votes |
| Palier, nombre de membres actifs, stockage utilisé | Liste nominative des membres (sauf administrateurs du groupe) |
| Administrateurs du groupe (pour le contact) | Annonces, événements et sondages privés |
| Abonnement, statut associatif, certification | Comptes rendus non publics |

Actions : contacter les administrateurs, modifier le palier (geste commercial, prix fondateur), archiver un groupe en cas d'abus grave (avec motif).

### 4.3 Utilisateurs

- Recherche par adresse e-mail.
- Informations : date d'inscription, méthodes de connexion, groupes administrés, statut du compte.
- Actions de support : renvoyer un e-mail de connexion, retirer une méthode de connexion compromise, suspendre un compte (abus grave), traiter une demande liée au RGPD (accès, suppression).
- R-1520 : l'équipe ne voit pas la liste des groupes dont l'utilisateur est simple membre, sauf pour traiter une demande RGPD de l'utilisateur lui-même.

### 4.4 Abonnements et facturation

- Liste des abonnements, palier, canal (site, facture, application), statut.
- **Devis des communes** : création, envoi, suivi (envoyé, accepté, bon de commande reçu).
- **Factures** : émission, dépôt sur Chorus Pro, suivi du paiement, relances.
- Prix fondateurs et gestes commerciaux, avec motif.
- Échecs de paiement et délais de régularisation (R-1430).

### 4.5 Vérifications

- **Associations** : contrôle du numéro RNA ou du SIREN, correspondance du nom (R-1441, R-1442) ; validation ou refus motivé.
- **Certifications (V2)** : vérification des documents officiels, revendications de groupes, retraits, renouvellements après les élections municipales.

### 4.6 Signalements escaladés

- File des signalements remontés par les membres (R-1265) : abus graves, contenus illégaux, litiges impliquant des administrateurs de groupe.
- R-1530 : l'équipe voit **uniquement le contenu signalé** et son contexte immédiat (le message signalé et ceux auxquels il répond), jamais le reste du groupe.
- Actions : masquer le contenu, suspendre un compte, archiver un groupe, contacter les administrateurs du groupe, signaler aux autorités en cas de contenu illégal.
- R-1531 : chaque décision est motivée et notifiée aux personnes concernées.

### 4.7 Bibliothèque de modèles

- Modération des modèles publiés et signalés (R-B30).
- Gestion des modèles de la plateforme (R-B01).
- Certification des modèles (V2, R-B31).

### 4.8 Réglages de la plateforme

- Charte type proposée aux nouveaux groupes.
- Valeurs par défaut des règles (seuils, durées).
- Textes des e-mails et notifications.
- Prix des paliers et réduction associative.
- Noms réservés (R-1205).

### 4.9 Journal d'audit

- R-1540 : chaque action de l'équipe est enregistrée : auteur, date, module, action, élément concerné, motif.
- R-1541 : tout **accès exceptionnel** à un contenu (au-delà d'un signalement) exige une justification écrite et est signalé à l'administrateur de la plateforme.
- R-1542 : le journal ne peut pas être modifié ni supprimé.

---

## 5. Impacts sur les autres documents

- **Choix techniques** : ajouter la console (application SvelteKit séparée, double authentification, journal d'audit non modifiable).
- **Politique de confidentialité** : décrire les accès de l'équipe de la plateforme et le principe du moindre accès.
- **Contrat avec les communes** : mentionner les engagements d'accès de l'éditeur aux données.
