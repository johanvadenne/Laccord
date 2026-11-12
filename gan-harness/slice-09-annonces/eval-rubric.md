# Grille d'évaluation — Tranche 9 (Annonces et bloc « À la une »)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Aucun serveur de dev n'est supposé lancé : démarrer ses propres serveurs sur des ports libres (API 3201, web 3200 par exemple) avec `MAIL_DRIVER=console`, `DATABASE_URL=postgresql://laccord@127.0.0.1:5433/laccord_dev?schema=public` (Postgres de dev déjà démarré, ne jamais le réinitialiser) et des secrets de dev bidons ; ne jamais lire, afficher ni copier `api/.env`. Utilisateurs de test `@example.test` uniquement. Chromium sans interface via playwright (déjà installé dans `node_modules` ou le scratchpad).

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (5) Un administrateur publie une annonce (titre, texte, niveau, rattachement groupe ou projet, date de fin par défaut 14 jours) ; elle apparaît dans « À la une » et dans « Toutes les annonces »
- [ ] (4) Notifications : un membre reçoit une notification `ANNONCE_PUBLIEE` (jamais l'auteur) ; Important = notification importante ; Information selon réglages
- [ ] (5) Urgent : confirmation obligatoire avant publication (web ET API) ; l'e-mail part même si la préférence du membre est « Aucune » (forçage) mais pas à un membre sans adresse
- [ ] (4) Confirmation de lecture : « J'ai lu » idempotent ; action attendue sur l'accueil tant que non confirmé ; disparaît après confirmation ; l'auteur/l'admin voit « Vu par X » et la liste des non-confirmés
- [ ] (4) Archivage à la date de fin : sort de « À la une » et de la page projet, reste dans « Toutes les annonces » (archives) avec filtres projet/niveau et recherche par mot-clé
- [ ] (4) Publication programmée : invisible (et sans notification) avant l'heure sauf pour l'auteur/administrateurs avec « Programmée pour le … » ; notifiée exactement une fois à l'heure (tâche différée) ; retirée avant l'heure → rien envoyé
- [ ] (4) Modifier, retirer, épingler/désépingler ; tri de « À la une » (urgente, épinglée, importante, récente) ; le bloc disparaît s'il est vide, les liens « Toutes les annonces » et « Agenda » restent
- [ ] (5) Permissions négatives : membre simple ne publie pas ; modérateur ne publie pas d'Urgent sauf paramètre ; non-membre, membre en attente, suspendu refusés ; aucune fuite entre groupes ; projet clos refuse une annonce rattachée

## 2. Règles et cas limites (25 pts)
- [ ] (5) Bornes de l'horloge injectée (`publishAt == now`, `endsAt == now`) ; aucun `new Date()` dans le domaine ; statut dérivé correct
- [ ] (5) Paramètres du groupe : modérateurs-Urgent, confirmation de lecture par défaut par niveau, durée par défaut, compteur d'Urgent sur 30 jours ; modifiables par un administrateur seulement
- [ ] (5) Validation : longueurs (titre 1-120, texte 1-5000), `endsAt > publishAt`, niveau/rattachement invalides, projet d'un autre groupe → erreurs typées 400/403/404 sans cast `as <code>`
- [ ] (5) Texte échappé (essai XSS dans titre/texte), recherche sûre (essai `%`, `_`, quotes), pagination bornée
- [ ] (5) Accueil : action attendue annonce non confirmée, ligne d'information « Annonce urgente : … », nombre de requêtes constant avec 1 puis 20 groupes (le mesurer), événement SSE `home` à la publication/retrait/confirmation

## 3. Intégrité des données (15 pts)
- [ ] (5) Unicité (annonce, utilisateur) des vues et confirmations sous concurrence réelle ; vue jamais enregistrée pour l'auteur ni un non-membre
- [ ] (5) Migrations Prisma (dont l'enum `ANNONCE_PUBLIEE`) rejouables depuis une base vierge (vérifier le rejeu réel, base jetable supprimée ensuite) ; index sur les nouvelles clés étrangères et filtres
- [ ] (5) Tâche pg-boss de publication programmée idempotente (double exécution = une seule notification) ; échec de diffusion n'annule pas la publication

## 4. Qualité technique (10 pts)
- [ ] (4) `npm run typecheck` (api, avec `typecheck:tests`) et `npm run check --workspace=web` propres ; pas de `any`
- [ ] (3) Suites API et web entièrement vertes (au moins 710 + 111 + 68 existants, plus les nouveaux)
- [ ] (3) `openapi/openapi.json` régénéré et cohérent ; aucune dépendance lourde ajoutée ; `mobile/` non modifié

## 5. Accessibilité (15 pts)
- [ ] (4) Niveau annoncé en premier (« Annonce urgente : … »), icône + libellé, jamais la couleur seule ; un seul `h1`, fil d'Ariane `aria-current`, région « À la une » nommée
- [ ] (4) Confirmation d'annonce urgente et formulaire de création utilisables au clavier (focus, Échap, erreurs `role="alert"` avec focus)
- [ ] (4) « J'ai lu » : libellé explicite, annonce `role="status"`, focus conservé
- [ ] (3) Cibles ≥ 44 px, contrastes ≥ 4,5:1 calculés, pas de débordement horizontal avec un long texte (375 px), lisible à 200 %

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
