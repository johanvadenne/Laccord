# Grille d'évaluation — Tranche 11 (Sondages rapides)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Aucun serveur de dev n'est supposé lancé : démarrer ses propres serveurs sur des ports libres (API 3201, web 3200 par exemple) avec `MAIL_DRIVER=console`, `DATABASE_URL=postgresql://laccord@127.0.0.1:5433/laccord_dev?schema=public` (Postgres de dev déjà démarré, ne jamais le réinitialiser) et des secrets de dev bidons ; ne jamais lire, afficher ni copier `api/.env`. Utilisateurs de test `@example.test` uniquement. Chromium sans interface via playwright ou CDP (chercher dans `node_modules` et le scratchpad). Si une limite d'API ou une erreur réseau interrompt l'évaluation, écrire d'abord les résultats partiels dans `gan-harness/feedback/feedback-001.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (4) Un admin/modérateur crée un sondage à choix (2-10 options, unique/multiple) ; il apparaît dans la liste, « À la une » (ligne 📊) et la page projet avec la mention « Sondage indicatif » ; notification aux membres concernés (jamais le créateur)
- [ ] (4) Sondage de dates (2-10 créneaux, Oui / Si besoin / Non) : réponse par ligne, modification jusqu'à la clôture, refus après l'échéance
- [ ] (5) Anonymat : le mode est affiché avant de répondre ; en mode anonyme, **inspecter réellement la base** après réponses et modifications : aucun lien utilisateur→choix reconstituable (tables, journaux, notifications, API, HTML) ; un admin non plus
- [ ] (4) Résultats : barres, nombres, pourcentages ; visibilité « après réponse » vs « à la fin » (aucune donnée de résultat dans l'API avant l'autorisation, pas seulement masquée visuellement) ; seuil minimal de répondants pour l'anonyme ; meilleure date mise en évidence (Oui puis Si besoin, égalités gérées)
- [ ] (4) Action attendue sur l'accueil tant que non répondu ; disparaît après réponse ; événement SSE `home` ; ligne 📊 de « À la une » (non répondu d'abord, sinon le plus récent)
- [ ] (5) Clôture (échéance et anticipée) : notification des résultats exactement une fois (tâche différée rejouée, crash simulé → pas de doublon, pas de perte) ; rappel avant clôture aux non-répondants une seule fois
- [ ] (4) Passerelle débat (aucune réponse > seuil du groupe) : crée un sujet dans un projet choisi avec question et résumé ; « Créer l'événement » depuis un sondage de dates terminé crée un événement à la date retenue (droits relus)
- [ ] (5) Permissions négatives : membre simple ne crée pas/ne clôture pas ; non-membre, en attente, suspendu refusés ; aucune fuite entre groupes ; projet clos refuse la création rattachée ; participants nominatifs jamais visibles en anonyme

## 2. Règles et cas limites (25 pts)
- [ ] (5) Bornes d'horloge (`endsAt == now` fermé), fuseau Europe/Paris pour les dates, aucun `new Date()` dans le domaine
- [ ] (5) Validation : 2-10 options, doublons refusés, option/valeur inexistante, réponse multiple sur choix unique, longueurs, NUL/surrogates/contrôles, JSON mal formé → 400/404 typées, jamais de 500 ; XSS échappé ; identifiants validés côté web
- [ ] (5) Plafonds de création atomiques sous concurrence réelle (40 créations parallèles), limite de débit sur les routes d'écriture, messages d'erreur adaptés
- [ ] (5) Accueil à nombre de requêtes constant avec 1 puis 20 groupes (mesurer) ; paramètres de groupe (durée par défaut, seuil de débat) pris en compte
- [ ] (5) Non-régression des tranches 1 à 10 (flux SSE `/evenements/flux`, annonces, événements, accueil, notifications)

## 3. Intégrité des données (15 pts)
- [ ] (5) Unicité (poll, user) sous 50 réponses concurrentes ; modification de réponse anonyme sans fuite ni doublon
- [ ] (5) Migrations (dont nouveaux types de notification) rejouables depuis base vierge (vérifier le rejeu réel, base jetable supprimée ensuite) ; FK, CHECK, index
- [ ] (5) Notifications dédupliquées par objet source/type ; clôture et rappel idempotents ; reprise après crash ; échec d'émission n'annule pas l'opération métier

## 4. Qualité technique (10 pts)
- [ ] (4) `npm run typecheck` (api, avec `typecheck:tests`) et `npm run check --workspace=web` propres ; pas de `any`
- [ ] (3) Suites API/web/composants entièrement vertes (au moins 1186 + 215 + 181 existants, plus les nouveaux) ; suite de composants avec code de sortie 0 et aucune Unhandled Rejection
- [ ] (3) `openapi/openapi.json` régénéré et cohérent ; aucune dépendance lourde ; `mobile/` non modifié

## 5. Accessibilité (15 pts)
- [ ] (4) « Sondage indicatif » en texte, `h1` unique, fil d'Ariane `aria-current`, `fieldset`/`legend` pour les choix
- [ ] (4) Sondage de dates : tableau accessible (caption, en-têtes, groupe radio par ligne annoncé), navigation clavier, état annoncé via `role="status"` sans perdre le focus
- [ ] (4) Résultats : valeurs textuelles + barres, meilleure date en texte, secret expliqué ; formulaire de création étiqueté avec erreurs `role="alert"` + focus, ajout/suppression d'options au clavier
- [ ] (3) Cibles ≥ 44 px, contrastes ≥ 4,5:1 calculés, aucun débordement à 375 px avec long libellé, lisible à 200 %

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
