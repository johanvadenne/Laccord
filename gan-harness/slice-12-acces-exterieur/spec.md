# Tranche 12 — Accès des personnes extérieures (liens publics et invitations personnelles)

Source : doc/annonces-evenements-sondages.md §6 (R-1120 à R-1140), §5 (sondages), §4 (événements), doc/gestion-des-groupes.md, doc/notifications-et-emails.md, doc/charte-graphique.md, doc/accessibilite-rgaa.md. En cas de contradiction, doc/specification-fonctionnelle-v1.md fait foi.

**C'est la première fonction accessible SANS COMPTE** : la surface d'attaque change de nature (pages et endpoints publics, e-mails envoyés à des inconnus, données personnelles de non-membres). Chaque exigence de sécurité de cette spec est bloquante. Les tranches 1 à 11 sont en production (VPS 1 vCPU, 2 Go, derrière Caddy) : pas de dépendance lourde.

## Objectif : informer et faire répondre des personnes qui n'ont pas de compte

### A. Lecture seule par lien public (R-1120 à R-1124)
1. Un administrateur ou modérateur crée un **lien public en lecture seule** pour une **annonce** ou un **événement** (affiche, site de la mairie, QR). Il peut lui donner une **date d'expiration** et le **désactiver** à tout moment ; création, désactivation, expiration sont inscrites dans l'historique (journal de modération existant).
2. La **page publique** (web, sans connexion) affiche uniquement les informations de l'élément : titre, texte, niveau (annonces), date, heure, lieu en texte, statut Annulé/Passé pour un événement. **Aucun nom de membre**, aucun nombre de participants, aucune interaction (ni réponse, ni inscription, ni vote) (R-1121, R-1122).
3. Un bouton **« Rejoindre le groupe dans l'application »** mène au parcours de connexion/inscription puis à une **demande d'adhésion** au groupe (statut « en attente », validation par un administrateur, comme l'existant) (R-1123, R-1140) : ajouter la route d'API authentifiée qui crée la demande à partir du lien public.
4. Le lien désactivé ou expiré, un jeton inconnu et un élément retiré/annulé-archivé suivant la règle donnent **la même réponse neutre** (aucun oracle d'existence).

### B. Invitation personnelle à répondre (R-1130 à R-1137)
5. Un administrateur ou modérateur (organisateur pour un événement) saisit **l'adresse e-mail** d'une personne extérieure pour **un événement** (Je viens / Peut-être / Non + nombre de personnes) ou **un sondage** (choix ou dates). Une **invitation** = **un jeton unique, lié à une seule personne et un seul élément** ; il est **stocké haché** (jamais en clair), expire à la clôture du sondage ou à la fin de l'événement. Une même adresse ne reçoit qu'**une invitation par élément** ; **une nouvelle invitation invalide la précédente** (R-1137).
6. La personne reçoit un **e-mail** qui indique **qui envoie l'invitation, à quoi servent les données, et comment les faire supprimer** (R-1135), avec un lien vers une page de réponse **sans compte**. Elle répond, **peut modifier sa réponse avec le même lien** jusqu'à la clôture / au début de l'événement (R-1131).
7. Les réponses d'invités sont signalées aux organisateurs par la mention **« Invité extérieur »** (R-1134) ; les résultats publiés ne les distinguent pas. Pour un **sondage anonyme**, le jeton garantit une seule réponse mais **la réponse n'est jamais reliée à l'identité** (R-1133) : réutiliser la séparation participation/bulletin et le scellement de la tranche 11 (la participation référence l'invitation, pas un utilisateur), avec la même exigence de preuve (aucune jointure ne relie invitation et bulletin).
8. **Suppression automatique** des données de la personne invitée (adresse, nom éventuel, réponse nominative) **30 jours après la fin** de l'élément, **sauf les totaux** (R-1136) ; tâche différée idempotente + balayage ; la personne peut aussi **demander la suppression immédiate** depuis la page (lien « Supprimer mes données »).

## Hors périmètre (ne pas implémenter)

- Participation d'invités à des **sujets de débat** ou **votes finaux** (jamais) ; images/pièces jointes ; comptes « invités » persistants ; SMS ; envoi en masse (import CSV) ; QR code ou affiche PDF (stockage/PDF non construits) — afficher seulement le lien copiable ; statistiques de consultation ; application mobile (non modifiée).
- Plus de 50 invitations actives par élément (plafond) ; pas de « liste de diffusion » réutilisable.

## Exigences de sécurité (bloquantes, évaluées en priorité)

- **Jetons** : aléatoires cryptographiques ≥ 128 bits (32 caractères base64url ou plus), stockés **uniquement sous forme hachée** (SHA-256 + sel/pepper serveur ou HMAC dédié `PUBLIC_TOKEN_KEY` obligatoire en production, comme `POLL_BALLOT_KEY`, avec contrôle de longueur et refus des valeurs de dev, versionnage de clé) ; recherche par hash (pas de comparaison de clair), aucune fuite du jeton en clair dans les logs, `Referer`, journaux de modération, réponses d'API de liste (affiché une seule fois à la création pour le lien public ; l'e-mail seul porte le jeton d'invitation).
- **Aucun oracle** : jeton invalide, expiré, désactivé, d'un autre élément → même réponse, même code, même corps, temps comparable. Pas de listing/énumération possible.
- **Limitation de débit** (obligatoire) sur toutes les routes publiques : par IP (derrière Caddy : n'utiliser `X-Forwarded-For` que si la requête vient du réseau Docker interne ; sinon l'IP du socket) ET par jeton ; réponses 429 + `Retry-After` ; plafond d'envois d'e-mails d'invitation par administrateur/heure et par groupe/jour, par adresse destinataire/jour (anti-spam, anti-harcèlement), et un **blocage d'adresse** (liste d'opposition : la personne peut demander « ne plus jamais m'écrire » via un lien dans l'e-mail ; les futures invitations à cette adresse sont refusées sans l'expliquer à l'organisateur de façon identifiante).
- **Pages publiques** : `Cache-Control: no-store` pour les pages d'invitation, `private` ou court pour les liens publics, `X-Robots-Tag: noindex, nofollow` et `<meta name="robots">`, `Referrer-Policy: no-referrer`, pas de scripts tiers, CSP stricte ; texte utilisateur échappé (XSS) ; pas de contenu du groupe au-delà de l'élément ; le nom du groupe est affiché (décision à documenter).
- **CSRF / origine** : les formulaires publics de réponse sont des POST same-origin avec contrôle d'origine du hook existant ; aucune redirection ouverte (paramètres `next` validés) ; protection anti-rejeu de la réponse (idempotente, dernière réponse gagne avant clôture).
- **E-mail** : adresse validée (format, longueur), pas d'injection d'en-tête, domaine jetable non filtré mais plafonds appliqués ; l'organisateur ne reçoit jamais le jeton ; le contenu de l'e-mail n'inclut aucune donnée sensible du groupe au-delà de l'élément ; en `MAIL_DRIVER=console` rien ne part.
- **Données personnelles** : minimisation (adresse + nom facultatif + réponse), suppression à J+30 vérifiée par test, suppression immédiate à la demande, aucune adresse dans les journaux applicatifs ni dans les notifications des membres, export/lecture réservés aux organisateurs de l'élément.
- **Droits relus** à chaque action et à l'envoi différé (l'administrateur qui a invité est-il toujours habilité ?) ; un groupe/projet clos ou un élément retiré invalide les jetons.

## Données et API (vérifier le code existant avant d'ajouter)

- `PublicLink` : id, groupId, cible (`ANNONCE|EVENEMENT` + id), `tokenHash`, `createdByUserId`, `expiresAt?`, `disabledAt?`, `disabledByUserId?`, createdAt ; index (tokenHash unique), (cible).
- `ExternalInvitation` : id, groupId, cible (`EVENEMENT|SONDAGE` + id), `emailHash` (pour unicité et opposition) + adresse chiffrée ou en clair selon ton choix (documenter ; doit pouvoir être supprimée à J+30), `displayName?`, `tokenHash`, `invitedByUserId`, `supersededAt?`, `expiresAt`, `deletedAt?`, `lastRespondedAt?`, unique partiel (cible, emailHash) WHERE non remplacée ; `ExternalEventResponse` (invitation, réponse, personnes), réponses de sondage externes (nominatives : valeur liée à l'invitation ; anonymes : participation liée à l'invitation + bulletin non relié, scellement identique à la tranche 11).
- `EmailOptOut` : emailHash, createdAt (liste d'opposition globale).
- Routes d'API **authentifiées** (admin/modérateur/organisateur) : créer / lister (sans jeton) / désactiver un lien public ; inviter / lister / révoquer / renvoyer des invitations ; liste des réponses externes avec la mention « Invité extérieur ». Routes **publiques** (sans session) : lire un élément par lien public ; lire/répondre/modifier/supprimer ses données par jeton d'invitation ; opposition e-mail. Route **authentifiée** : demander l'adhésion depuis un lien public.
- Web : pages publiques SSR sans cookie obligatoire (`/p/[jeton]`, `/i/[jeton]`, `/ne-plus-ecrire/[jeton]`), gestion côté organisateur (onglet « Partage / Invités » sur la page de l'annonce, de l'événement, du sondage), e-mails (texte + HTML échappé) via la file existante.
- Notifications aux organisateurs : réponse d'un invité (regroupée, sans adresse, avec « Invité extérieur »), invitation expirée sans réponse (optionnel). Tâches pg-boss : suppression J+30 (idempotente, reprise après crash), expiration.
- `openapi/openapi.json` mis à jour ; ajouter `PUBLIC_TOKEN_KEY` à `docker-compose.prod.yml` et `.env.prod.example` (obligatoire en production, comme `POLL_BALLOT_KEY`).

## Règles à respecter

- Horloge `now: Date` injectée (expiration, J+30, clôture) ; bornes `expiresAt == now` = expiré ; fuseau Europe/Paris à l'affichage.
- Qui peut créer : administrateur et modérateur actifs ; organisateur de l'événement ; membre simple jamais ; suspendu refusé ; aucune fuite entre groupes ; projet clos refuse de nouvelles invitations (les jetons existants restent valides en lecture seule).
- Erreurs typées sans cast, JSON mal formé → 400, NUL/surrogates/contrôles/bidi refusés (`textSafety.ts`), identifiants validés côté web, chemins encodés.
- Aucune régression : tests API (1421), web (270) et composants (224) restent verts ; `npm run typecheck` (api, avec `typecheck:tests`) et `npm run check --workspace=web` propres ; suite de composants avec code de sortie 0 ; migrations rejouables depuis une base vierge ; index sur les FK et filtres.

## Accessibilité (obligatoire, évaluée)

- Pages publiques : `h1` unique, repères (`main`, `header`, `footer`), langue, titre de page, contraste ≥ 4,5:1, cibles ≥ 44 px, lisible à 200 %, sans débordement à 375 px ; formulaire de réponse étiqueté (`fieldset`/`legend`, radios, nombre de personnes), erreurs `role="alert"` avec focus, confirmation `role="status"` ; message clair sur « qui vous écrit, pourquoi, comment supprimer vos données » ; mentions « Invité extérieur » et statuts en texte ; page d'erreur neutre lisible (jeton invalide).
- Interface organisateur : liste des invitations accessible (tableau avec en-têtes), actions étiquetées, aucune information portée par la couleur seule.

## Tests exigés

- Unitaires : génération/hachage des jetons (entropie, jamais en clair), résolution neutre des jetons invalides, statuts (actif/expiré/désactivé/remplacé), unicité d'une invitation par adresse et par élément (la nouvelle invalide l'ancienne), calcul J+30, plafonds, opposition, droits.
- Intégration (base réelle) : aucune ligne de la base ne contient un jeton en clair ; jetons invalides/expirés/désactivés → réponses identiques ; sondage anonyme avec invités : **aucune jointure ne relie invitation et bulletin** (même rigueur que `prismaSlice11Secret`) ; suppression J+30 et suppression à la demande (réponse nominative supprimée, totaux conservés) ; tâche rejouée / crash sans doublon ; concurrence (deux invitations simultanées à la même adresse, deux réponses simultanées) ; limitation de débit par IP et par jeton ; aucune fuite de noms de membres ni de comptes de participants dans les pages publiques ; demande d'adhésion depuis un lien public.
- Composants web : pages publiques (lecture, réponse, erreur neutre), gestion organisateur, formulaire d'invitation (erreurs, focus), e-mail rendu (échappement).
