# Grille d'évaluation — Tranche 13 (Application mobile : vie quotidienne)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Le SDK Flutter est dans `.devdata/flutter/bin` (mettre en tête du PATH). Aucun serveur de dev n'est supposé lancé : démarrer ses propres serveurs (API port 3201, éventuellement web) avec `MAIL_DRIVER=console`, `DATABASE_URL=postgresql://laccord@127.0.0.1:5433/laccord_dev?schema=public` (Postgres de dev déjà démarré, ne jamais le réinitialiser) et des secrets de dev bidons >= 32 caractères et DIFFÉRENTS entre eux (AUTH_SECRET, SESSION_SECRET, POLL_BALLOT_KEY, PUBLIC_TOKEN_KEY, EMAIL_OPTOUT_KEY : voir `api/src/env.ts`). Utilisateurs `@example.test`. Les codes de connexion sont dans les logs de TON API. **Interdictions : jamais `taskkill` ni arrêt de processus qui ne sont pas les tiens (par PID uniquement) ; jamais lire, copier ni afficher `api/.env` ; jamais réinitialiser la base de dev ; aucun envoi réel d'e-mail.** Si une limite d'API ou une erreur réseau interrompt l'évaluation, écrire d'abord les résultats partiels dans `gan-harness/feedback/feedback-001.md`.

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (5) Connexion puis **accueil réel** contre l'API : blocs, indicateurs actions/nouveautés (« 99+ »), épinglés d'abord, états (vide, en attente + annulation, refusée, erreur + Réessayer, chargement), menu Marquer comme lu / Épingler / Monter / Descendre, rejoindre par code collé, quitter avec confirmation (dernier admin refusé)
- [ ] (4) Page du groupe : « À la une » (annonce, prochain événement, sondage), onglets Projets / Projets clos / Participants, liens Annonces et Agenda
- [ ] (5) Annonces : liste (en cours + archives, filtres, recherche), détail avec niveau annoncé en premier, « J'ai lu » idempotent (l'action attendue de l'accueil disparaît), annonces programmées/retirées invisibles
- [ ] (6) Événements : agenda par mois (à venir/passés, filtres), détail, **réponse** Je viens / Peut-être / Non + personnes avec places restantes, liste d'attente et promotion, événement annulé/complet gérés, participants selon la visibilité, « Ajouter à mon agenda » (.ics reçu et transmis)
- [ ] (6) Sondages : réponse à choix (unique/multiple) et à dates (Oui / Si besoin / Non), mention « Sondage indicatif » et anonymat affiché AVANT de répondre, modification jusqu'à la clôture, refus après clôture, résultats visibles/masqués/`SEALING_PENDING` correctement rendus (jamais de résultat anonyme avant la fin)
- [ ] (4) Préférences de notification (générales et par groupe) lues et enregistrées ; centre de notifications : ouverture vers annonce / événement / sondage / groupe
- [ ] (5) Permissions négatives et erreurs : 401 → connexion, 403/404/409/429/503 → messages adaptés sans donnée résiduelle, suspendu/non-membre/projet clos gérés, jamais de trace brute ni de crash

## 2. Règles et cas limites (25 pts)
- [ ] (5) **Toutes les formes de `lienUrl` réellement produites par l'API** (grep dans `api/src`) sont gérées : formes connues → bonne destination ; inconnues/externes (`javascript:`, `//`, `https://evil`, traversée) → repli sur le centre de notifications
- [ ] (5) **DTO conformes à `openapi/openapi.json`** (champs, types, nullables, enums) vérifiés par test ET par un appel réel de chaque route utilisée ; champ manquant ou JSON invalide → erreur typée sans crash
- [ ] (5) Temps réel : l'événement SSE `home` rafraîchit l'accueil (ordre appliqué au retour sur l'écran), resynchronisation à la reconnexion, flux fermé proprement, aucun timer/abonnement fuyant
- [ ] (5) Dates : Europe/Paris, passage heure d'été/hiver, événements à cheval sur deux jours/mois, horloge injectée, aucun `DateTime.now()` direct dans la logique
- [ ] (5) Aucun secret/PII journalisé (`git grep print|debugPrint`, cookie jamais loggé), stockage sécurisé inchangé, HTTPS release, `api/` et `web/` non modifiés (`git diff --stat -- api web` vide)

## 3. Intégrité et architecture (15 pts)
- [ ] (5) Couches data/domain/presentation respectées, dépôts derrière interfaces avec fakes en mémoire fidèles au contrat
- [ ] (5) Aucune fuite de ressources (SSE, contrôleurs, timers) ; pas de condition de course entre rafraîchissement REST et SSE (génération), ni de 401 tardif qui déconnecte une nouvelle session
- [ ] (5) Réponses d'événement et de sondage idempotentes côté client (double appui, réseau lent) ; états optimistes cohérents avec la réponse serveur

## 4. Qualité technique (10 pts)
- [ ] (4) `flutter analyze` sans aucun message
- [ ] (4) `flutter test` entièrement vert, tests de la section « Tests exigés » présents et pertinents (pas de tautologie) ; `flutter build windows --debug` réussi
- [ ] (2) README `mobile/` à jour (nouveaux écrans, dépendances ajoutées et justifiées, lancement contre l'API locale)

## 5. Accessibilité (15 pts)
- [ ] (4) Libellés sémantiques sur tous les contrôles, cibles ≥ 48 dp
- [ ] (4) Lisible à 200 % de police sur CHAQUE nouvel écran, sans débordement (tests `textScaler` + exécution réelle si possible)
- [ ] (4) Niveau d'annonce et statuts d'événement/sondage en texte ; sondage de dates annoncé cellule par cellule ; résultats avec valeurs textuelles ; annonces dynamiques discrètes sans déplacer le focus
- [ ] (3) Contraste conforme à la charte (calculer les ratios des couleurs ajoutées)

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
