# Slice 1 — Authentification, groupes, invitations, validation des membres

Source: doc/specification-fonctionnelle-v1.md (sections 3, 4), doc/interface-connexion-inscription.md, doc/interface-ecran-accueil.md, doc/choix-techniques.md.

## Objectif

Un chemin de bout en bout, exécutable, couvrant :

1. Un visiteur arrive sur `/connexion`, saisit son e-mail, reçoit un code à 6 chiffres + un lien instantané, se connecte, saisit son nom (première connexion uniquement).
2. Il crée un groupe de type "Village" → il en devient administrateur.
3. Il génère une invitation (lien), consultable/copiable.
4. Un second utilisateur suit le lien, se connecte par e-mail (même parcours), voit le contexte d'invitation ("Vous êtes invité à rejoindre : <nom du groupe>"), demande à rejoindre → statut "En attente".
5. L'administrateur voit la demande sur une page d'administration minimale et la valide → le membre passe "Actif".
6. Écran d'accueil minimal (`/groupes`) listant les groupes de l'utilisateur connecté (sans tri avancé, épinglage ni SSE).

## Hors périmètre (ne pas implémenter dans cette tranche)

- OAuth Google / Apple / Microsoft / Infomaniak
- Scan de QR code (seule la saisie de lien/code est supportée)
- Verrouillage biométrique
- Tri avancé, épinglage, SSE temps réel, réglages de notification sur l'accueil
- UI de modération (le rôle Modérateur existe en base/permissions, pas d'écran dédié)
- Application mobile Flutter
- Certification de groupe (Q-13)

## Stack imposée (voir doc/choix-techniques.md)

- API : Hono (TypeScript) + Zod, décrite en OpenAPI (`@hono/zod-openapi`)
- ORM / DB : Prisma + PostgreSQL
- Web : SvelteKit (rendu serveur)
- Files d'attente : pg-boss (envoi d'e-mails en arrière-plan, jamais pendant la requête API)
- Conteneurs : Docker Compose (postgres, api, web), Caddy en reverse proxy (dev : docker-compose.yml suffit, pas besoin de Caddy en local)
- Monorepo : `api/`, `web/`, `openapi/`, `doc/` (existant, conservé)

## Règles métier à respecter précisément

- R-01 : seul un membre au statut Actif peut voter/contribuer (poser les fondations du contrôle, même si le vote n'existe pas encore dans cette tranche).
- R-02 : un compte ne peut être membre qu'une seule fois d'un même groupe (contrainte unique `(userId, groupId)`).
- R-03 : une invitation (lien) peut être désactivée à tout moment par l'administrateur, et peut avoir une date d'expiration.
- R-100/R-101/R-102 : le contexte d'invitation n'est affiché que si le lien est valide ; si expiré/désactivé, message clair mais connexion normale toujours possible ; l'invitation est conservée côté serveur pendant tout le parcours de connexion pour déclencher la demande d'adhésion à la fin, quel que soit l'appareil/méthode.
- R-110 : message identique après saisie de l'e-mail, que le compte existe ou non (ne jamais révéler si une adresse est inscrite).
- R-111/R-112 : code et lien d'une même demande de connexion forment une seule demande ; utiliser l'un invalide l'autre ; une nouvelle demande invalide les précédentes.
- R-113 : code et jeton du lien stockés **hachés** en base, jamais en clair.
- R-114 : le jeton du lien n'est validé que par une action explicite (clic utilisateur dans l'app/la page web), jamais par une simple requête HTTP automatique (anti-virus de messagerie qui pré-visite les liens) — nécessite une page de confirmation intermédiaire, pas une redirection automatique au chargement.
- R-115 : l'invitation éventuelle est rattachée à la demande de connexion côté serveur (pas seulement côté client).
- R-120 : le nom affiché est obligatoire pour accéder à l'application après la première connexion.
- R-121 : aucune information propre à un groupe n'est demandée à l'inscription, seulement au moment de rejoindre un groupe.
- R-140 : si l'e-mail est déjà associé à un compte, la connexion s'y rattache (pas de doublon).
- R-251 : tout utilisateur peut créer un groupe ; il en devient administrateur.
- Rate limiting (sécurité) : 6 chiffres pour le code ; validité 15 minutes (code et lien) ; usage unique (code OU lien, pas les deux) ; 5 tentatives de code max puis invalidation ; délai de 60s avant un nouvel envoi ; max 5 e-mails/heure par adresse.

## Décisions d'implémentation pour le scaffold (dev local)

- Envoi d'e-mail réel désactivé en local : le worker pg-boss écrit le contenu de l'e-mail (code + lien) dans les logs serveur en mode dev (variable `MAIL_DRIVER=console`). Le driver SMTP Infomaniak reste codé mais non requis pour faire tourner/tester la tranche localement.
- Les rôles (Administrateur / Modérateur / Membre) et les statuts de membre (Invité / En attente / Actif / Suspendu / Parti) sont modélisés en base dès cette tranche, même si seuls Administrateur/Membre et En attente/Actif sont réellement exercés par l'UI de cette tranche.
- Pas de session cookie "lourde" à inventer : session simple (cookie signé httpOnly) posée après validation du code ou clic sur le lien.

## Modèle de données minimal attendu (Prisma)

- `User` (id, email unique, name nullable, createdAt)
- `AuthRequest` (id, email, codeHash, linkTokenHash, expiresAt, attempts, consumedAt, invitationToken nullable)
- `Group` (id, name, type = "village" pour l'instant, createdAt)
- `Membership` (id, userId, groupId, role enum[Administrateur, Modérateur, Membre], status enum[Invité, EnAttente, Actif, Suspendu, Parti], createdAt) — contrainte unique (userId, groupId)
- `Invitation` (id, groupId, token unique, expiresAt nullable, revokedAt nullable, createdByUserId, createdAt)

## Endpoints attendus (contrat OpenAPI, Zod)

- `POST /auth/request-code` { email, invitationToken? } → 200 (toujours, même message)
- `POST /auth/verify-code` { email, code } → session + { isNewUser }
- `GET /auth/verify-link?token=...` → page de confirmation (ne consomme pas automatiquement), puis `POST /auth/consume-link` { token } → session
- `POST /auth/complete-profile` { name } → requiert session, remplit User.name
- `GET /me` → utilisateur courant + ses memberships
- `POST /groups` { name } → crée Group + Membership(role=Administrateur, status=Actif)
- `GET /groups` → liste des groupes de l'utilisateur courant (pour l'écran d'accueil)
- `POST /groups/:groupId/invitations` → requiert role Administrateur → crée Invitation
- `GET /invitations/:token` → infos publiques du groupe si le lien est valide (pour afficher le contexte avant connexion)
- `POST /invitations/:token/join` → requiert session → crée/retrouve Membership(status=EnAttente)
- `GET /groups/:groupId/membership-requests` → requiert role Administrateur, liste des Membership(status=EnAttente)
- `POST /groups/:groupId/members/:membershipId/validate` → requiert role Administrateur → Membership.status = Actif

## Pages web attendues (SvelteKit)

- `/connexion` (+ contexte d'invitation si présent)
- `/connexion/code` (saisie du code à 6 chiffres)
- `/connexion/confirmer` (page de confirmation pour le lien, clic explicite requis — R-114)
- `/bienvenue` (saisie du nom, première connexion)
- `/groupes` (liste des groupes de l'utilisateur)
- `/groupes/nouveau` (création de groupe)
- `/groupes/[id]/inviter` (génération/affichage du lien d'invitation, admin)
- `/groupes/[id]/membres` (liste des demandes en attente + validation, admin)
- `/rejoindre/[token]` (arrivée par lien d'invitation : contexte groupe + bouton demander à rejoindre)

## Définition de "fini" pour cette tranche

- Le parcours complet (1 à 6 ci-dessus) fonctionne de bout en bout en local via `docker-compose up` (postgres + api + web).
- Tests automatisés couvrant au minimum : hachage et validation du code/lien, unicité (userId, groupId), rate limiting, transitions de statut de membership, permissions (seul un Administrateur valide/invite).
- Aucune donnée sensible (code, token) stockée en clair.
- Accessibilité de base respectée sur les pages listées (étiquettes de champs, focus clavier, le code à 6 chiffres annoncé comme un seul champ — voir doc/accessibilite-rgaa.md section 2.11).
