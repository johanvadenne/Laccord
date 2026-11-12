# Grille d'évaluation — Tranche 15 (Profil, paramètres, mes données, fiche membre, découverte)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Aucun serveur de dev n'est supposé lancé : démarrer les tiens (API 3201, web 3200) avec `MAIL_DRIVER=console`, des bases JETABLES (copies de `laccord_dev` via `node scripts/copy-dev-db.mjs`) — **ne jamais modifier ni réinitialiser `laccord_dev`** — et des secrets de dev bidons >= 32 caractères et DIFFÉRENTS entre eux (voir `api/src/env.ts`). Utilisateurs `@example.test`. Chromium sans interface (playwright ou CDP, profil temporaire, fermer uniquement ton propre processus). **Interdictions : jamais `taskkill` ni arrêt d'un processus qui n'est pas le tien (par PID) ; jamais lire/copier/afficher `api/.env` ; aucune requête vers la production ; aucun envoi réel d'e-mail ; jamais d'attaque destructive sur `laccord_dev`.** Si une limite d'API ou une erreur réseau interrompt l'évaluation, écrire d'abord les résultats partiels dans `gan-harness/feedback/feedback-001.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (5) Paramètres : navigation par sections, profil (nom principal modifiable et validé), **nom par groupe** (priorité sur le nom principal partout où le nom est affiché ; interdit si le groupe exige nom et prénom ; l'administrateur voit aussi le nom principal ; « Membre anonyme » / « Un membre » jamais contournés)
- [ ] (4) Changement d'adresse e-mail : code envoyé à la NOUVELLE adresse, bascule, notification à l'ancienne, unicité, réponse neutre si l'adresse existe, limites, sessions conservées
- [ ] (4) Affichage : thème clair/sombre/automatique persistant sans flash, bulles activables (avertissement R-262), palettes (protanopie, deutéranopie, tritanopie, contraste élevé) avec contrastes vérifiés ; réglages relus après reconnexion sur un autre appareil
- [ ] (6) **Télécharger mes données** : e-mail avec lien valable 7 jours (jeton haché), contenu complet de la personne, **aucun vote secret** (vote final, sondages anonymes, bulletins), aucune donnée d'autrui, une demande active à la fois, lien expiré/révoqué → réponse neutre, tâche idempotente et reprise après crash
- [ ] (7) **Supprimer mon compte** : confirmation forte, délai de 30 jours, annulation par reconnexion, e-mails ; à l'échéance anonymisation EN PLACE : **aucune PII résiduelle dans aucune table, ni pg-boss, ni journaux**, contributions « Ancien membre », sondages nominatifs anonymisés, inscriptions aux événements à venir supprimées (liste d'attente promue), responsabilités retirées avec notification, adresse réutilisable, dernier administrateur bloqué avec message clair, totaux et historique de modération intacts
- [ ] (4) Fiche d'un membre : accessible depuis participants/contributions/annonces/événements/sondages nominatifs, **aucune fiche pour un membre anonyme**, pas de groupes en commun, pas de statistiques d'activité, rôle propre au groupe, permissions négatives (non-membre, en attente, suspendu, ancien membre)
- [ ] (3) Découverte : explications une seule fois et revoyables, invitation jamais détournée, étapes du créateur de groupe cochées automatiquement et carte fermable
- [ ] (2) Alerte e-mail d'appareil inconnu : jamais à la première connexion, une par nouvel appareil, sans adresse IP en clair, plafond d'envoi

## 2. Règles et cas limites (25 pts)
- [ ] (6) Aucune fuite entre utilisateurs (IDOR sur export, suppression, fiche, nom par groupe, préférences) ; l'export n'expose pas les noms d'autres membres au-delà de l'affiché ; les données d'un compte supprimé n'apparaissent plus nulle part
- [ ] (5) Validation : noms (longueur, NUL/bidi/contrôles/invisibles, usurpation évidente), adresses, JSON mal formé → 400/404 typées, jamais de 500 ; XSS échappé ; identifiants validés côté web ; limites de débit atomiques en parallèle (changement d'adresse, export, suppression)
- [ ] (5) Bornes d'horloge (30 jours, 7 jours, expiration de code) avec horloge injectée ; concurrence suppression/connexion/export ; reprise après crash des tâches
- [ ] (5) Anonymat et secret : la suppression de compte et l'export ne créent aucune corrélation votant↔valeur ; les enveloppes/bulletins existants restent intacts ; vérifier sur Postgres réel avant/après suppression
- [ ] (4) Non-régression des tranches 1 à 14 (sessions, appareils, vote final secret, sondages, événements, annonces, accès extérieurs, accueil à nombre de requêtes constant)

## 3. Intégrité des données (15 pts)
- [ ] (5) Migrations rejouables depuis base vierge (`scripts/replay-migrations.mjs`) ET sur une copie de l'état actuel sans perte ; `prisma migrate diff` vide
- [ ] (5) Anonymisation en place cohérente avec les FK (RESTRICT conservés), aucun orphelin, contraintes d'unicité de l'adresse libérée, index sur les nouvelles clés
- [ ] (5) Jetons d'export et codes de changement d'adresse stockés hachés, usage et expiration bornés, nettoyage des expirés (tâche planifiée)

## 4. Qualité technique (10 pts)
- [ ] (4) `scripts/ci.sh` complet vert de bout en bout ; typecheck/`svelte-check`/`flutter analyze` propres ; pas de `any`
- [ ] (3) Suites API/web/composants/mobile entièrement vertes (au moins 1799 + 312 + 266 + 863 existants plus les nouveaux), 3 exécutions API de suite ; `openapi.json` régénéré
- [ ] (3) Nouvelle variable d'environnement éventuelle déclarée partout (env.ts, compose `:?`, `.env.prod.example`) et signalée ; documentation (`doc/`) mise à jour (export, suppression, sauvegardes)

## 5. Accessibilité (15 pts)
- [ ] (5) Écrans de paramètres, suppression de compte et export : formulaires étiquetés, erreurs `role="alert"` + focus, confirmations `role="status"`, confirmation de suppression accessible au clavier, jamais piégeante
- [ ] (5) Thème/palettes : contrastes ≥ 4,5:1 / 3:1 calculés pour chaque palette (clair et sombre), `prefers-color-scheme` et `prefers-contrast` respectés en mode automatique, bulles avec équivalent texte
- [ ] (5) Fiche membre et découverte : clavier, repères, h1 unique ; cibles ≥ 44 px ; aucun débordement à 375 px ; lisible à 200 % (vérifié dans un vrai navigateur)

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2 (toute PII résiduelle après suppression, fuite d'un export, fiche d'un membre anonyme ou corrélation votant↔valeur est BLOQUANTE).
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
