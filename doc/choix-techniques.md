# Choix techniques — [Nom]

*Version 0.2 — 7 octobre 2026 — document de travail*

Ce document recense les technologies retenues, les raisons de ces choix et les points d'attention. Il intègre les besoins apparus dans les fiches d'interface (paiement, facturation, stockage, PDF, QR codes, cartes, aperçus de liens, jetons d'invitation, SMS). Les noms de services tiers sont des propositions à confirmer au moment du développement.

---

## 1. Stack retenue

| Couche | Choix | Rôle |
| --- | --- | --- |
| Serveur | VPS Infomaniak (4 Go de RAM recommandés) | Héberge l'ensemble des services |
| Conteneurs | Docker (Docker Compose) | Isole et déploie chaque service |
| Reverse proxy | Caddy | Oriente les requêtes, gère le HTTPS automatiquement |
| Base de données | PostgreSQL | Données, file d'attente (pg-boss), temps réel (LISTEN/NOTIFY) |
| ORM | Prisma | Accès à la base depuis TypeScript, migrations |
| API | Hono (TypeScript), décrite en OpenAPI | Logique métier, règles, sécurité |
| Application web | SvelteKit | Application responsive |
| Site vitrine et espace client | SvelteKit | Présentation, tarifs, souscription, pages publiques |
| Console d'administration | SvelteKit (application séparée) | Gestion de la plateforme par l'équipe |
| Mobile | Flutter | Applications iOS et Android |
| Authentification | Better Auth (ou équivalent) : Google, Apple, Microsoft, Infomaniak, e-mail (code + lien) | Connexion |
| Tâches en arrière-plan | pg-boss (worker séparé) | Notifications, e-mails, images, PDF, exports |
| Temps réel | SSE + PostgreSQL LISTEN/NOTIFY | Mise à jour des écrans |
| E-mails | SMTP Infomaniak, modèles MJML | E-mails transactionnels et notifications |
| Notifications push | Firebase Cloud Messaging + Apple Push | Alertes mobiles |
| Stockage de fichiers | Stockage objet compatible S3 (Infomaniak) | Photos, devis, documents, PDF générés |
| Traitement d'images | sharp (libvips) | Compression, redimensionnement, vignettes |
| Génération de PDF | Typst (ou Chromium sans interface, à défaut) | Comptes rendus, résultats, affiches, devis, factures |
| QR codes | Bibliothèque de génération (serveur), lecture par mobile_scanner (Flutter) | Invitations, affiches, comptes rendus |
| Cartes | MapLibre (web), flutter_map (mobile), tuiles OpenStreetMap | Tâches Lieu, événements |
| Géocodage | Base Adresse Nationale, référentiel des communes ; service international à choisir | Saisie d'adresses et de communes |
| Paiement | Stripe (cartes, prélèvement SEPA, abonnements) | Abonnements vendus sur le site |
| Abonnements mobiles (après lancement) | App Store, Google Play, synchronisés (RevenueCat ou équivalent) | Achat dans l'application |
| Facturation des communes | Factures générées par l'application, dépôt sur Chorus Pro | Paiement par les collectivités |
| SMS (V2) | Prestataire européen à choisir | Invitations par SMS |
| Mesure d'audience du site | Outil respectueux de la vie privée (Plausible ou Matomo configuré) | Statistiques du site vitrine |
| Supervision | Uptime Kuma (ou équivalent), journaux centralisés | Disponibilité, alertes |
| Sauvegardes | pg_dump chiffré + sauvegarde du stockage objet, hors du VPS | Restauration |

**Principe directeur** : une stack légère, un seul langage côté serveur et web (TypeScript), aucun service superflu (pas de Redis), adaptée à un petit VPS et à un petit budget.

---

## 2. Architecture générale

```mermaid
flowchart LR
    M[Mobile Flutter] -->|HTTPS| C[Caddy]
    W[Web SvelteKit] -->|HTTPS| C
    S[Site vitrine SvelteKit] -->|HTTPS| C
    AD[Console admin SvelteKit] -->|HTTPS + 2FA| C
    C --> A[API Hono]
    A -->|Prisma| P[(PostgreSQL)]
    A -->|LISTEN/NOTIFY| P
    A -->|SSE| C
    A --> O[(Stockage objet S3)]
    J[Worker pg-boss] -->|file d'attente| P
    J --> O
    J -->|SMTP| E[E-mails Infomaniak]
    J -->|Push| F[Firebase / Apple Push]
    J -->|PDF| T[Typst]
    A -->|Paiement| ST[Stripe]
    ST -->|Webhooks| A
```

Tous les services tournent dans des conteneurs Docker sur le même VPS ; Caddy est le seul point d'entrée exposé. Les adresses proposées : `tonsite.fr` (site), `app.tonsite.fr` (application web), `api.tonsite.fr` (API), `admin.tonsite.fr` (console).

---

## 3. Justification des choix de base

Les choix de la version 0.1 sont maintenus (PostgreSQL, Prisma, Hono, SvelteKit, Flutter, Caddy, SSE). Rappel des raisons principales :

- **PostgreSQL** : votes simultanés, contraintes fortes (une personne = un vote), recherche plein texte (doublons, contributions similaires), LISTEN/NOTIFY et file d'attente sans service supplémentaire.
- **Hono** : un seul langage avec SvelteKit, partage des schémas de validation (Zod), SSE natif, contrat OpenAPI pour générer le client Dart de Flutter. Actix Web écarté : la charge attendue ne le justifie pas.
- **Flutter** : rendu identique sur iOS et Android. PWA écartée.
- **Caddy** : HTTPS automatique, configuration simple, compatible SSE sans réglage.
- **SSE** : le temps réel va du serveur vers l'application ; les actions passent par l'API classique.

---

## 4. Authentification et jetons

### 4.1 Méthodes de connexion

| Méthode | Protocole |
| --- | --- |
| Google | OAuth 2.0 / OpenID Connect |
| Apple | Sign in with Apple (obligatoire sur iOS si d'autres connexions sociales sont proposées) |
| Microsoft | OpenID Connect (comptes personnels et professionnels) |
| Infomaniak | OAuth 2.0 / OpenID Connect |
| E-mail | Code à 6 chiffres + lien instantané (une seule demande de connexion) |

### 4.2 Jetons

| Jeton | Génération | Stockage | Validité |
| --- | --- | --- | --- |
| Code de connexion | 6 chiffres aléatoires | Haché, avec compteur de tentatives (5 max) | 15 minutes, usage unique |
| Lien de connexion | 32 octets aléatoires (base64url) | Haché (SHA-256) | 15 minutes, usage unique, lié au code |
| Invitation nominative (e-mail, SMS) | 32 octets aléatoires | Haché | 30 jours, usage unique |
| Invitation externe (événement, sondage) | 32 octets aléatoires | Haché | Jusqu'à la clôture de l'élément |
| QR code et lien du groupe | Identifiant aléatoire | En clair (non secret), désactivable | Facultative |
| Lien public (compte rendu, annonce, événement) | Identifiant aléatoire | En clair, désactivable | Facultative |

- Les jetons secrets ne sont jamais stockés en clair.
- Le lien de connexion n'est validé que par l'application ou par une action de la page web (protection contre les anti-virus qui visitent les liens).
- Limites de rythme sur toutes les demandes (connexion, invitations, renvois).

### 4.3 Liens profonds

- **Universal Links** (iOS) et **App Links** (Android) : fichiers de vérification publiés sur le domaine (`apple-app-site-association`, `assetlinks.json`).
- **Arrivée après installation** : le service Firebase Dynamic Links a été arrêté en 2025. Solutions retenues : l'invitation nominative est retrouvée automatiquement par l'adresse e-mail après la connexion ; pour un QR code, la page d'invitation propose de rescanner ou de saisir un code après installation. Un service spécialisé de liens différés pourra être étudié plus tard.

---

## 5. Stockage des fichiers

- **Stockage objet compatible S3** chez Infomaniak, plutôt que le disque du VPS : capacité extensible, sauvegarde facilitée, et le VPS reste léger. Une couche d'abstraction permet de changer de fournisseur.
- **Accès aux fichiers par liens signés** à durée limitée : aucun fichier n'est public sans lien public explicite.
- **Quotas par groupe** : 10 Mo (gratuit), 1 Go, 5 Go, 10 Go (paliers payants), calculés après compression. Le logo et les photos de profil ne comptent pas.
- **Types autorisés** : images (JPEG, PNG, WebP, HEIC), PDF, documents bureautiques courants ; taille maximale par fichier à définir.
- **Analyse antivirus** des fichiers déposés (ClamAV, dans le worker), recommandée dès que les documents sont partagés.

### 5.1 Compression

| Type | Traitement | Palier gratuit | Paliers payants |
| --- | --- | --- | --- |
| Images | Redimensionnement et conversion (WebP) avec sharp, suppression des métadonnées (dont la localisation GPS) | Côté le plus long limité à 1 280 px, qualité réduite | Côté le plus long limité à 2 048 px |
| Vignettes | Générées pour les listes | Oui | Oui |
| PDF | Optimisation légère si possible, sinon conservé tel quel | Taille maximale réduite | Taille maximale normale |

- Le traitement se fait dans le worker (pg-boss), pour ne pas ralentir l'API.
- La suppression des métadonnées protège la vie privée (une photo peut contenir l'adresse exacte où elle a été prise).

---

## 6. Génération de PDF et de QR codes

### 6.1 PDF

| Document | Contenu |
| --- | --- |
| Compte rendu | Version approuvée, mentions de modification, QR code (fiche « Compte rendu ») |
| Résultat | Verdict, barres, participation, QR code (fiche « Résultats ») |
| Affiche d'invitation | A4, logo, QR code, explication (fiche « Gestion des groupes ») |
| Budget prévisionnel | Lignes et total (fiche « Tâches typées ») |
| Devis et factures | Mentions légales obligatoires (fiche « Modèle économique ») |
| Export des données | Données du groupe ou de l'utilisateur |

- **Outil proposé : Typst**, rapide et peu gourmand en mémoire, adapté à un petit VPS. Le support des **PDF accessibles** (balisés) est à vérifier ; à défaut, Chromium sans interface peut être utilisé, en passant par la file d'attente pour limiter la mémoire consommée.
- Génération dans le worker ; le fichier est déposé dans le stockage objet et envoyé ou proposé au téléchargement.

### 6.2 QR codes

- Génération côté serveur en SVG (affiches, PDF) et à l'écran.
- Lecture dans Flutter avec un paquet de lecture de codes (mobile_scanner).
- Le QR code est toujours accompagné du lien en texte.

---

## 7. Cartes et géocodage

| Besoin | Solution |
| --- | --- |
| Adresses en France | Base Adresse Nationale (service public gratuit) |
| Communes, départements, régions | Référentiel officiel du découpage administratif (service public gratuit) |
| Lieux hors de France | Service de géocodage international (Photon, Nominatim avec ses limites d'usage, ou service commercial) |
| Affichage web | MapLibre |
| Affichage mobile | flutter_map |
| Fond de carte | Tuiles OpenStreetMap via un fournisseur (offre gratuite au départ), ou fichier de tuiles auto-hébergé dans le stockage objet (format PMTiles) |

- Les serveurs publics d'OpenStreetMap ne doivent pas être utilisés directement par l'application (règles d'usage).
- Les résultats de géocodage sont mis en cache.
- Les adresses et conditions d'utilisation des services publics ont évolué récemment : vérifier les points d'accès actuels.
- Aucune demande de localisation de l'utilisateur en V1.

---

## 8. Aperçus de liens

- Le serveur récupère les informations publiques de la page (balises Open Graph : titre, image, description).
- **Protections obligatoires** : interdiction d'accéder aux adresses du réseau interne (protection contre les attaques de type SSRF), délai maximal, taille maximale, nombre limité de redirections.
- L'image d'aperçu est copiée et stockée, pour ne pas faire charger aux utilisateurs des contenus de sites tiers (vie privée).
- Mise en cache des aperçus.
- Aucun module d'intégration des réseaux sociaux (traceurs).

---

## 9. Paiement et facturation

### 9.1 Site web

- **Stripe** : cartes bancaires, prélèvement SEPA, gestion des abonnements, factures récurrentes.
- Les événements de paiement (réussite, échec, renouvellement) arrivent par **webhooks**, vérifiés par signature, et mettent à jour l'abonnement du groupe.
- Le palier est recalculé chaque jour selon le nombre de membres actifs ; les changements suivent les règles de la fiche « Modèle économique ».

### 9.2 Factures

- Numérotation chronologique continue, mentions légales obligatoires d'une micro-entreprise (dont, en cas de franchise de TVA, la mention correspondante), à valider avec l'expert-comptable.
- Génération en PDF, conservation selon les durées légales.

### 9.3 Communes

- Devis et factures générés depuis la console d'administration.
- **Chorus Pro** : dépôt manuel des factures au lancement (faible volume) ; automatisation par l'interface de programmation de Chorus Pro envisagée quand le volume le justifiera.
- Suivi des paiements dans la console.

### 9.4 Application mobile (après lancement)

- Abonnements via l'App Store et Google Play.
- Synchronisation des droits entre web et mobile par un service dédié (RevenueCat ou équivalent) ou par les notifications serveur des stores.
- Règles des stores (commissions, mention de prix extérieurs) à vérifier au moment de l'intégration.

---

## 10. E-mails

- Modèles écrits en **MJML** (compatibles avec toutes les messageries), avec version texte.
- Envoi par le worker, étalé dans le temps pour les envois en nombre.
- Domaine configuré avec **SPF, DKIM et DMARC**.
- Gestion des adresses en erreur et des désinscriptions.
- Adresse d'expédition dédiée, réponses dirigées vers le support.

---

## 11. SMS (V2)

- Prestataire européen à choisir selon le prix par SMS et la délivrabilité en France.
- Usage limité aux invitations nominatives et externes.
- Coût refacturé selon la consommation (fiche « Modèle économique »).

---

## 12. Sécurité

- HTTPS partout (Caddy).
- En-têtes de sécurité, dont une politique de sécurité du contenu (CSP) stricte sur le web.
- Limites de rythme sur l'API (connexion, invitations, contributions, envois).
- Validation de toutes les entrées par schémas partagés (Zod).
- Contrôle d'accès vérifié côté serveur à chaque requête (groupe, projet, sous-groupe, rôle), y compris pour les abonnements SSE.
- Secret du vote : les votes secrets ne sont jamais reliés à l'identité dans les réponses de l'API ; seuls les totaux sont exposés, avec le seuil de 5 personnes pour les statistiques secondaires.
- Console d'administration : double authentification, journal d'audit non modifiable, principe du moindre accès.
- Mises à jour régulières des dépendances et des images Docker.

---

## 13. Sauvegardes et reprise

- Sauvegarde quotidienne de la base (pg_dump chiffré) et du stockage objet, **hors du VPS** (autre service ou autre fournisseur).
- Conservation de plusieurs générations (par exemple 7 quotidiennes, 4 hebdomadaires, 6 mensuelles).
- **Test de restauration** régulier (une sauvegarde jamais testée n'est pas une sauvegarde).
- Procédure écrite de reprise en cas de panne du VPS.

---

## 14. Dimensionnement du VPS

| Service | Consommation mémoire |
| --- | --- |
| PostgreSQL | La plus importante, à ajuster selon la RAM |
| API Hono | Moyenne |
| Application web, site vitrine, console (SvelteKit) | Moyenne chacun, ou un seul serveur Node pour plusieurs applications |
| Worker pg-boss (images, PDF, e-mails) | Variable, pics lors des traitements |
| Antivirus (ClamAV) | Importante (environ 1 Go), à évaluer |
| Caddy, supervision | Faible |

**Recommandation** : 4 Go de RAM au lancement (2 Go possibles sans antivirus et avec peu de PDF). Limites de mémoire par conteneur, fichier d'échange, configuration de PostgreSQL adaptée.

---

## 15. Organisation du code

```
/
├── apps/
│   ├── api/          API Hono
│   ├── web/          Application web SvelteKit
│   ├── site/         Site vitrine et espace client SvelteKit
│   ├── admin/        Console d'administration SvelteKit
│   ├── worker/       Traitements en arrière-plan (pg-boss)
│   └── mobile/       Application Flutter
├── packages/
│   ├── shared/       Schémas Zod, types, règles partagées
│   ├── openapi/      Contrat d'API et génération du client Dart
│   ├── ui/           Composants du système de design (web)
│   └── emails/       Modèles d'e-mails MJML
└── infra/            Docker Compose, Caddy, sauvegardes
```

- Dépôt Git **privé** (le code n'est pas publié).
- Environnement local avec Docker Compose.
- Intégration continue : vérifications, tests et tests d'accessibilité automatiques à chaque modification.

---

## 16. Ordre de développement

Voir la spécification fonctionnelle, section 2 (périmètre par version et proposition de MVP).

---

## 17. Questions ouvertes

- **T-01** : quelle offre VPS Infomaniak précise ?
- **T-02** : où stocker les sauvegardes (autre service Infomaniak, autre fournisseur) ?
- **T-03** : quel nom de domaine (lié au choix du nom, charte graphique Q-110) ?
- **T-05** : Typst produit-il des PDF suffisamment accessibles, ou faut-il Chromium ?
- **T-06** : quel fournisseur de tuiles de carte, et quel service de géocodage international ?
- **T-07** : antivirus dès le MVP, ou à partir de l'ouverture du stockage aux paliers payants ?
- **T-08** : quel prestataire SMS pour la V2 ?
