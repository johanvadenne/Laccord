# Tâches typées

*Version 0.1 — 30 septembre 2026 — document de travail*

Dans la plupart des outils, une tâche se résume à un titre et une case à cocher. Ici, chaque tâche a un **type**, et chaque type a son propre contenu et son propre affichage : une tâche « Lieu » montre une carte, une tâche « Devis » montre le devis, une tâche « Communication » montre la publication. L'utilisateur comprend la tâche d'un coup d'œil et peut agir sans quitter l'application.

---

## 1. Éléments communs à toutes les tâches

| Élément | Description | Obligatoire |
| --- | --- | --- |
| Titre | Ce qu'il faut faire | Oui |
| Type | Simple, Lieu, Devis, Communication, Date, Matériel, Bénévoles, Document | Oui (Simple par défaut) |
| Rattachement | Un sujet ou le projet | Oui |
| Description | Précisions, consignes | Non |
| Responsable(s) | Un ou plusieurs membres | Non |
| Échéance | Date limite | Non |
| Statut | À faire / En cours / Fait | Oui |
| Cherche de l'aide | Active le bouton « Je peux aider » | Non |
| Nouvelles | Fil de mises à jour avec photos (« Les bancs sont arrivés ! ») | Non |

**Affichage en deux niveaux**

- **Ligne compacte** (dans les listes) : icône du type, titre, responsable, statut ou bouton « Aider », et un aperçu propre au type (nom de la ville, montant du devis, nom du réseau social…).
- **Vue détaillée** (à l'ouverture) : tout le contenu propre au type, les nouvelles et les personnes qui ont proposé leur aide.

**Règles communes**

- R-500 : les tâches sont créées et modifiées par les administrateurs, les modérateurs et les responsables de la tâche.
- R-501 : un membre peut appuyer sur « Je peux aider » ; le responsable est notifié et peut accepter l'aide (le membre devient alors co-responsable) ou la décliner poliment.
- R-502 : seuls les responsables, les administrateurs et les modérateurs peuvent changer le statut d'une tâche.
- R-503 : le type d'une tâche peut être changé ; un avertissement indique que le contenu propre à l'ancien type sera perdu.
- R-504 : une tâche peut être déplacée entre le projet et un sujet du même projet.

---

## 2. Catalogue des types (V1)

| Type | Icône | Usage |
| --- | --- | --- |
| Simple | ☑️ | Tâche classique, titre et case à cocher |
| Lieu | 📍 | Trouver ou indiquer un endroit |
| Devis | 💶 | Recueillir des devis ou établir un budget |
| Communication | 📣 | Faire connaître le projet |
| Date | 📅 | Trouver un créneau |
| Matériel | 🧰 | Réunir des objets ou du matériel |
| Bénévoles | 🙋 | Organiser des créneaux de participation |
| Document | 📄 | Produire ou partager un fichier |

---

## 3. Type « Lieu »

**Contenu**

| Champ | Description |
| --- | --- |
| Niveau | Pays, Région, Département, Ville ou Adresse |
| Lieu | Saisie avec suggestions automatiques, adaptées au niveau choisi |
| Nom du lieu | Facultatif (« Salle des fêtes », « Parking du lac ») |
| Précisions | Facultatif (« Entrée côté église ») |
| Propositions | Plusieurs lieux possibles peuvent être proposés avant d'en retenir un |

**Affichage**

- Ligne compacte : 📍 + nom du lieu ou ville (« Salle des fêtes, Saint-X »).
- Vue détaillée : carte centrée sur le lieu, adresse en texte, bouton « Itinéraire » qui ouvre l'application de navigation du téléphone.
- Pour un niveau Région, Département ou Pays : la carte affiche la zone entière.

**Règles**

- R-510 : la saisie propose des suggestions dès les premiers caractères, filtrées selon le niveau (une ville quand le niveau est Ville, une adresse précise quand le niveau est Adresse).
- R-511 : l'adresse est toujours affichée en texte sous la carte (accessibilité, et utile si la carte ne charge pas).
- R-512 : si plusieurs lieux sont proposés, ils apparaissent tous sur la carte ; le responsable peut en retenir un, ou **lancer un vote** pour choisir (création d'un sondage rapide ou d'un dilemme).
- R-513 : un lieu peut être réutilisé dans une autre tâche ou un événement du même projet.

**Sources de données envisagées**

| Besoin | Source |
| --- | --- |
| Adresses en France | Base Adresse Nationale (service public gratuit) |
| Communes, départements, régions | Référentiel du découpage administratif (service public gratuit) |
| Lieux hors de France | Service de géocodage international (à choisir) |
| Fond de carte | Fournisseur de cartes basé sur OpenStreetMap (les serveurs publics d'OpenStreetMap interdisent l'usage intensif par une application) |
| Affichage de la carte | Leaflet ou MapLibre sur le web, flutter_map sur mobile |

*Les adresses et conditions d'utilisation des services publics ont évolué ces dernières années : vérifier les points d'accès actuels au moment du développement.*

---

## 4. Type « Devis »

Deux formes, car juridiquement un devis est émis par un fournisseur.

### 4.1 Devis reçu

| Champ | Description |
| --- | --- |
| Fournisseur | Nom de l'entreprise ou du prestataire |
| Fichier | PDF ou photo du devis |
| Montant | Montant total TTC, saisi manuellement |
| Date et validité | Date du devis et date de fin de validité |
| Note | Facultatif (« Livraison comprise ») |

**Affichage**

- Ligne compacte : 💶 + fournisseur et montant (« Menuiserie Martin · 1 250 € »).
- Vue détaillée : aperçu du document directement dans l'application, avec zoom, et les informations saisies.

### 4.2 Budget prévisionnel

| Champ | Description |
| --- | --- |
| Lignes | Article, quantité, prix unitaire |
| Total | Calculé automatiquement |
| Export | Génération d'un PDF |

**Affichage**

- Ligne compacte : 💶 + « Budget prévisionnel · 860 € ».
- Vue détaillée : tableau des lignes et total, bouton « Télécharger en PDF ».

### 4.3 Comparer et choisir

Une tâche « Devis » peut contenir plusieurs devis reçus.

- R-520 : à partir de deux devis, un bouton « Comparer » les affiche côte à côte (fournisseur, montant, validité, notes).
- R-521 : depuis la comparaison, le responsable ou un administrateur peut **lancer un vote** pour choisir : l'application crée un dilemme (ou un sondage rapide) dont les options sont les devis.
- R-522 : le devis retenu est mis en avant ; les autres restent consultables.
- R-523 : un devis dont la date de validité est dépassée est signalé (« Devis expiré »).

---

## 5. Type « Communication »

**Canaux proposés**

| Canal | Contenu propre |
| --- | --- |
| Réseau social (Facebook, Instagram, autre) | Lien de la publication |
| Site internet (mairie, association) | Lien de la page |
| Affiche | Photo de l'affiche, lieux d'affichage (type Lieu, facultatif) |
| Flyer | Fichier ou photo, nombre d'exemplaires, zone de distribution |
| Bulletin municipal | Numéro ou date de parution, fichier facultatif |
| Presse locale | Nom du journal, lien de l'article ou photo |
| Panneau d'affichage | Emplacement, photo |

**Affichage**

- Ligne compacte : 📣 + canal (« Publication Facebook », « 4 affiches posées »).
- Vue détaillée pour un lien : un **aperçu** (image, titre, nom du site) et un bouton « Ouvrir la publication » qui ouvre directement la publication dans l'application du réseau social, ou dans le navigateur.
- Vue détaillée pour une affiche : photo de l'affiche en grand, et carte des lieux d'affichage si renseignés.

**Règles**

- R-530 : l'aperçu d'un lien est généré par le serveur de l'application, à partir des informations publiques de la page. Les modules d'intégration officiels des réseaux sociaux ne sont pas utilisés, car ils déposent des traceurs chez les utilisateurs (RGPD).
- R-531 : si le réseau social ne fournit pas d'aperçu, une carte simple s'affiche avec le nom du réseau et le bouton « Ouvrir la publication ».
- R-532 : une tâche Communication peut regrouper plusieurs canaux (ex. une publication Facebook + 4 affiches).

---

## 6. Type « Date »

**Contenu** : une date retenue, ou plusieurs créneaux proposés.

**Affichage**

- Ligne compacte : 📅 + date retenue (« Samedi 12 octobre, 10 h ») ou « 3 créneaux proposés ».
- Vue détaillée : liste des créneaux, bouton « Ajouter à mon agenda » une fois la date retenue.

**Règles**

- R-540 : à partir de plusieurs créneaux, le responsable peut lancer un sondage rapide de dates.
- R-541 : une date retenue peut créer un événement dans le projet en un appui.

---

## 7. Type « Matériel »

**Contenu** : liste d'éléments à réunir, avec pour chacun une quantité souhaitée (ex. « Tables : 10 », « Rallonges : 3 »).

**Affichage**

- Ligne compacte : 🧰 + avancement (« 7 éléments sur 10 trouvés »).
- Vue détaillée : liste avec, pour chaque élément, un bouton « J'apporte » et les noms de ceux qui apportent.

**Règles**

- R-550 : un membre peut indiquer la quantité qu'il apporte (« J'apporte 2 tables »).
- R-551 : un élément complet est coché automatiquement.

---

## 8. Type « Bénévoles »

**Contenu** : des créneaux avec un nombre de places (« Samedi 9 h-12 h : 5 personnes »).

**Affichage**

- Ligne compacte : 🙋 + places restantes (« 3 places sur 10 »).
- Vue détaillée : liste des créneaux, bouton « Je m'inscris » sur chacun, et noms des inscrits.

**Règles**

- R-560 : un membre peut s'inscrire ou se désinscrire jusqu'au début du créneau.
- R-561 : les inscrits reçoivent un rappel la veille du créneau.
- R-562 : un créneau complet affiche « Complet » ; une liste d'attente est facultative.

---

## 9. Type « Document »

**Contenu** : un ou plusieurs fichiers (PDF, image, document bureautique), avec une version en cours.

**Affichage**

- Ligne compacte : 📄 + nom du fichier.
- Vue détaillée : aperçu du fichier dans l'application, bouton de téléchargement, historique des versions.

**Règles**

- R-570 : une nouvelle version remplace l'affichage de la précédente, qui reste consultable dans l'historique.

---

## 10. Suggestion automatique du type

À la saisie du titre, l'application propose un type adapté, que l'utilisateur peut accepter ou ignorer.

| Mots dans le titre | Type suggéré |
| --- | --- |
| lieu, salle, endroit, adresse, trouver un… | Lieu |
| devis, budget, prix, coût | Devis |
| affiche, publication, communiquer, flyer, Facebook | Communication |
| date, créneau, quand | Date |
| apporter, matériel, tables, chaises, outils | Matériel |
| bénévoles, volontaires, aide, nettoyage | Bénévoles |
| document, autorisation, dossier, plan | Document |

- R-580 : la suggestion est discrète (« Type suggéré : Lieu · Utiliser ») et n'est jamais imposée.

---

## 11. Notes techniques

- Chaque tâche stocke son **type** et un **contenu propre au type**, validé par un schéma (Zod) partagé entre l'API et le web. Ajouter un nouveau type ne demande pas de modifier les autres.
- Les fichiers (devis, photos, affiches, documents) demandent un **espace de stockage** à prévoir, en plus de la base de données, avec une taille maximale par fichier et par groupe.
- La génération des PDF (budget prévisionnel) se fait côté serveur.
- Les aperçus de liens sont générés et mis en cache par le serveur.

---

## 12. Accessibilité

- Une carte n'est jamais la seule source d'information : l'adresse est toujours affichée en texte.
- Les tableaux (budget, comparaison de devis) sont de vrais tableaux avec en-têtes, lisibles par les lecteurs d'écran.
- Les icônes de type sont toujours accompagnées du nom du type pour les lecteurs d'écran (« Tâche de type Lieu : réserver la salle »).
- Les photos (affiches, nouvelles) peuvent recevoir une description.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 13. Questions ouvertes

- **Q-30** : quel espace de stockage pour les fichiers (stockage objet chez Infomaniak, ou disque du VPS au démarrage) et quelles limites de taille ?
- **Q-31** : quel fournisseur de fond de carte et quel service de géocodage international ?
- **Q-32** : faut-il permettre aux membres de proposer un lieu ou un devis dans une tâche dont ils ne sont pas responsables ?
- **Q-33** : d'autres types sont-ils utiles en V1 (par exemple « Transport » ou « Contact d'un prestataire ») ?
