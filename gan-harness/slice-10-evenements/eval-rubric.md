# Grille d'évaluation — Tranche 10 (Événements et agenda)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Aucun serveur de dev n'est supposé lancé : démarrer ses propres serveurs sur des ports libres (API 3201, web 3200 par exemple) avec `MAIL_DRIVER=console`, `DATABASE_URL=postgresql://laccord@127.0.0.1:5433/laccord_dev?schema=public` (Postgres de dev déjà démarré, ne jamais le réinitialiser) et des secrets de dev bidons ; ne jamais lire, afficher ni copier `api/.env`. Utilisateurs de test `@example.test` uniquement. Chromium sans interface via playwright ou CDP (chercher dans `node_modules` et le scratchpad). Si une limite d'API ou une erreur réseau interrompt l'évaluation, écrire d'abord les résultats partiels dans `gan-harness/feedback/feedback-001.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (4) Un admin/modérateur crée un événement (titre, début, fin, lieu, catégorie, rattachement groupe ou projet, inscription, visibilité) ; il apparaît dans l'agenda, la page projet et « À la une » (prochain événement)
- [ ] (4) Notification de publication aux membres actifs concernés (jamais l'organisateur) ; événement modifié (date/heure/lieu) → notification avec le détail du changement aux « Je viens »/« Peut-être » seulement
- [ ] (5) Réponses Je viens / Peut-être / Non avec nombre de personnes ; modifiables jusqu'au début (ou date limite) ; refusées après ; état annoncé
- [ ] (5) Limite de places + liste d'attente FIFO : jamais de dépassement sous concurrence ; désistement / réduction de personnes / hausse de limite → promotion de la première personne en attente + notification
- [ ] (4) Annulation avec motif : événement visible « Annulé », participants notifiés, plus de réponses possibles ; rappel de la veille envoyé à l'heure aux « Je viens »/« Peut-être » exactement une fois (annulé ou passé → rien ; déplacé → suit la nouvelle date)
- [ ] (4) Proposition par un membre simple → « En attente de validation » (visible de lui + admins/modérateurs) ; validation (il devient organisateur) ou refus avec motif obligatoire notifié
- [ ] (4) Agenda : liste groupée par mois, à venir puis « Passés », filtres projet/catégorie, vue calendrier mensuel web, pagination bornée ; « Ajouter à mon agenda » télécharge un `.ics` valide
- [ ] (5) Permissions négatives : membre simple ne crée/modifie/annule pas ; non-membre, en attente, suspendu refusés ; aucune fuite entre groupes ; proposés/refusés invisibles aux autres membres ; mode `NOMBRE` ne révèle aucun nom à un simple membre (API, HTML, notifications) ; projet clos refuse la création rattachée

## 2. Règles et cas limites (25 pts)
- [ ] (5) Bornes d'horloge (`startsAt == now`, `repondreAvant == now`, minuit, passage heure d'été/hiver, fuseau Europe/Paris) ; aucun `new Date()` dans le domaine
- [ ] (5) `.ics` conforme RFC 5545 : échappements, pliage 75 octets, UID stable, DTSTAMP, UTC/TZ, aucune injection de propriété via titre/lieu/description (essais `\r\nATTENDEE:`), importable (validation par parseur)
- [ ] (5) Validation : longueurs, `endsAt > startsAt`, `placesMax ≥ 1`, personnes 1-20, NUL/surrogates/contrôles → 400 typée (pas de 500), catégories invalides, projet d'un autre groupe → erreurs typées sans cast `as <code>` ; XSS échappé ; identifiants validés/encodés côté web
- [ ] (5) Accueil : date limite non répondue = action attendue ; proposition à valider pour les admins ; événement SSE `home` aux bons destinataires ; requêtes constantes avec 1 puis 20 groupes (mesurer)
- [ ] (5) Plafonds de débit de création ; droits revérifiés au moment des envois différés (rappel) ; messages d'erreur adaptés (création vs lecture)

## 3. Intégrité des données (15 pts)
- [ ] (5) Unicité (event, user) ; jamais plus de places que `placesMax` sous 50 réponses concurrentes (test réel Postgres) ; promotion atomique
- [ ] (5) Migrations (dont nouveaux types de notification) rejouables depuis base vierge (vérifier le rejeu réel, base jetable supprimée ensuite) ; FK, CHECK, index (groupId, startsAt) et filtres
- [ ] (5) Notifications dédupliquées par objet source/type ; rappel et promotions idempotents ; reprise après crash ; échec d'émission n'annule pas l'opération métier

## 4. Qualité technique (10 pts)
- [ ] (4) `npm run typecheck` (api, avec `typecheck:tests`) et `npm run check --workspace=web` propres ; pas de `any`
- [ ] (3) Suites API/web/composants entièrement vertes (au moins 888 + 158 + 117 existants, plus les nouveaux)
- [ ] (3) `openapi/openapi.json` régénéré et cohérent ; aucune dépendance lourde ; `mobile/` non modifié

## 5. Accessibilité (15 pts)
- [ ] (4) Date/heure/lieu en texte, `<time datetime>`, statuts avec texte (Annulé, Complet, Liste d'attente, En attente), `h1` unique, fil d'Ariane `aria-current`
- [ ] (4) Boutons de réponse : groupe accessible, état annoncé via `role="status"`, focus conservé ; nombre de personnes étiqueté
- [ ] (4) Calendrier mensuel : vrai tableau accessible (caption, en-têtes, cellule annoncée), navigation clavier, alternative liste ; formulaire étiqueté avec erreurs `role="alert"` + focus
- [ ] (3) Cibles ≥ 44 px, contrastes ≥ 4,5:1 calculés, aucun débordement à 375 px avec long texte, lisible à 200 %

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
