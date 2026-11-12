# Sessions révocables (tranche 14)

## Avant
Le cookie `laccord_session` était un identifiant d'utilisateur signé (HMAC `SESSION_SECRET`) valable 30 jours : la déconnexion ne faisait
que l'effacer chez le client, un cookie volé restait valable ; pas de `GET /auth/me`.

## Maintenant
- Table `sessions` : id (ligne), `userId` (FK, cascade), `tokenHash` (HMAC-SHA256 du jeton, **jamais le jeton**), `previousTokenHash`,
  `rotatedAt`, `createdAt`, `lastSeenAt`, `expiresAt`, `revokedAt`, `device` (libellé grossier « Firefox sur Windows », jamais l'agent brut ni l'IP).
  Un CHECK impose une empreinte hexadécimale de 64 caractères.
- Cookie = `s1.<256 bits en base64url>` **signé** (même `SESSION_SECRET`, aucune nouvelle variable d'environnement).
- `POST /auth/logout` révoque la session courante ; `POST /auth/logout-all` révoque toutes les sessions (et ferme les anciens cookies) ;
  `GET /auth/me` ; `GET /auth/sessions` (mes appareils) ; `DELETE /auth/sessions/{id}` (seulement les siennes, sinon 404).
- Expiration glissante 30 jours ; `lastSeenAt` écrit au plus toutes les 10 minutes ; rotation du jeton toutes les 24 h (comparaison-et-échange :
  une seule requête gagne). **Réponse de rotation perdue** (réseau, mobile) : l'ancien jeton reste valable **24 h** ; si une requête le présente plus
  de 10 minutes après la rotation, un NOUVEAU jeton est ré-émis (le client a manqué le précédent) ; au-delà de 24 h il est refusé.
  Plafond de 20 sessions actives par personne (les plus anciennes sont révoquées) et de **10 créations de sessions par personne et par minute**.
- Les flux temps réel (SSE) sont rattachés à la session : déconnexion, « déconnecter partout », révocation d'un appareil les ferment aussitôt ;
  la session est de plus revérifiée à chaque battement (25 s) pour la révocation par un autre processus et l'expiration. Le relais SSE du web
  suit : il se ferme quand l'API ferme le flux.
- Empreinte du jeton : HMAC avec préfixe de domaine `session:` (la clé `SESSION_SECRET` signe aussi le cookie) ; les sessions créées avant ce
  préfixe sont reconnues puis migrées à leur première utilisation.
- Purge : tâche pg-boss quotidienne (par lots de 500, index sur `expiresAt`/`revokedAt`) en plus du démarrage.
- Mobile : accepte un jeton renouvelé d'une réponse 2xx authentifiée (hors routes publiques), par compare-and-swap ; la déconnexion envoie le cookie
  pour que le serveur révoque.
- Messages de 401 : « Cette session a été fermée », « Votre session a expiré », « Votre connexion a été renouvelée par sécurité ».

## Migration des anciens cookies (choix : grâce courte puis refus clair)
Un ancien cookie (identifiant d'utilisateur signé) est **accepté et converti en session** pendant **7 jours à partir du DÉPLOIEMENT** (la migration
`20261026100000` enregistre la date dans `app_settings`), et au plus tard jusqu'au **15 novembre 2026** (`LEGACY_COOKIE_GRACE_END`). Passé ce délai : 401
« reconnectez-vous une fois », sans perte de données.

- **Conversion idempotente** : au plus UNE session d'origine `LEGACY` par (personne, appareil) et par fenêtre de 24 h ; les requêtes simultanées d'un même
  appareil obtiennent la même session (une seule reçoit le nouveau cookie). Côté web, le BFF convertit UNE fois en amont (`hooks.server.ts`) et réutilise
  le cookie renouvelé pour tous les appels du rendu.
- La fenêtre `users.legacyCookiesUntil` s'ouvre à la première conversion de la personne (24 h pour ses autres appareils) ; plus aucune écriture sur `users`
  aux requêtes suivantes.
- Une session issue d'un ancien cookie dure **7 jours, sans prolongation** ; ensuite la personne se reconnecte normalement.
- **Ce qui n'invalide PAS un ancien cookie** : une déconnexion simple (ou la révocation d'un appareil) ne ferme pas les anciens cookies du même compte
  avant la fin de la grâce ; seul « Déconnecter tous les appareils » le fait (`legacyCookiesUntil` = maintenant).
- Limite : un ancien cookie volé et rejoué avant la conversion du propriétaire ouvre une session (visible et révocable dans « Mes appareils »).

## Retour arrière
La migration `20261025110000_slice14_sessions` est additive (table + colonne). Redéployer l'ancienne version ignorerait la table, mais les
cookies `s1.` émis seraient refusés (l'ancienne version attend un identifiant d'utilisateur) : tout le monde se reconnecte.
**Irréversible** : aucune donnée ; seule la sécurité gagnée (les anciens cookies ne sont plus valides après la grâce).
