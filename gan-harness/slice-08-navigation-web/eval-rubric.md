# Grille d'évaluation — Tranche 8 (Navigation web, Accueil, Groupe, Projet)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. L'API de développement tourne sur :3001 et le web sur :3000 (Postgres de dev sur :5433, ne jamais le réinitialiser). Pas de Playwright : utiliser des scripts HTTP/Chromium sans interface, et lire le HTML rendu. Pour lire les codes de connexion, `MAIL_DRIVER=console` peut être activé temporairement dans l'environnement du process (jamais lire, afficher ni modifier le contenu de `api/.env`), puis restauré.

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (5) Un nouvel utilisateur se connecte, crée un groupe et **arrive sur la page du groupe** (onglet Projets, état vide invitant à créer un projet) — plus de cul-de-sac
- [ ] (4) Accueil : blocs par groupe (initiale colorée, nom, ligne d'information, indicateur), clic = ouverture du groupe
- [ ] (4) Indicateurs : actions attendues vs nouveautés, R-230 (actions seules si les deux), « 99+ », disparition des nouveautés à l'ouverture du groupe (R-232), actions persistantes (R-233)
- [ ] (4) Menu « ⋯ » : marquer comme lu, épingler/désépingler, monter/descendre, paramètres de notification ; tri avec épinglés en tête
- [ ] (4) Page du groupe : onglets Projets / Projets clos / Participants ; création d'un projet par un admin/modérateur ; clôture et réouverture d'un projet
- [ ] (4) Page projet : sujets groupés par étape, « Proposer un sujet », chemin direct vers chaque sujet
- [ ] (5) Navigation globale : en-tête, cloche en direct (SSE), avatar, fil d'Ariane cohérent sur Accueil > Groupe > Projet > Sujet, lien d'évitement
- [ ] (5) Permissions négatives : un non-membre ne voit ni le groupe ni ses compteurs ; un membre simple ne peut ni clore un projet ni créer un projet ; un projet clos refuse toute écriture ; aucune donnée d'un autre utilisateur dans l'accueil

## 2. Règles et cas limites (25 pts)
- [ ] (5) Action attendue calculée correctement (vote d'intérêt/final non voté, désignation en attente, demande d'adhésion pour un admin) ; la plus urgente gagne (R-211) ; aucun contenu de vote révélé
- [ ] (5) États particuliers : aucun groupe (deux actions proposées), demande en attente (bloc grisé non cliquable + annulation), demande refusée, erreur avec « Réessayer », chargement
- [ ] (5) Quitter un groupe : confirmation (R-300), refus du dernier administrateur (R-301), absence de ce choix dans le menu ⋯ (R-242)
- [ ] (5) Types de groupe : seul « Village » actif, les autres désactivés « Bientôt disponible » (R-250) ; l'utilisateur devient administrateur (R-251)
- [ ] (5) Horloge injectée (« se termine demain »), aucune régression sur les fonctions des tranches 1 à 7, gardes centralisées (`isActiveMember`, suspension) sur les nouvelles routes

## 3. Intégrité des données (15 pts)
- [ ] (5) Épingles : unicité (utilisateur, groupe) et positions cohérentes, monter/descendre sûr en concurrence
- [ ] (5) Migrations Prisma rejouables depuis une base vierge (vérifier le rejeu réel) ; index sur les nouvelles clés étrangères
- [ ] (5) Route d'accueil sans N+1 (nombre de requêtes constant avec 1 ou 20 groupes — le mesurer)

## 4. Qualité technique (10 pts)
- [ ] (4) `npm run typecheck` (api) et `npm run check --workspace=web` propres, `any` et casts sur codes d'erreur absents
- [ ] (3) Suite API et web entièrement verte (au moins les 560 + 16 existants, plus les nouveaux)
- [ ] (3) `openapi/openapi.json` régénéré et cohérent avec les nouvelles routes ; pas de dépendance lourde ajoutée

## 5. Accessibilité (15 pts)
- [ ] (4) Repères et titres : `header`/`nav` libellé/`main`, un seul `h1`, fil d'Ariane avec `aria-current`, lien d'évitement
- [ ] (4) Menu « ⋯ » et onglets entièrement utilisables au clavier (Échap, retour du focus, `aria-expanded`), actions sans appui long
- [ ] (4) Indicateurs avec équivalent texte, annonces discrètes (`role="status"`) sans déplacement du focus
- [ ] (3) Cibles ≥ 44 px, contraste ≥ 4,5:1 (calculer les ratios de la nouvelle palette d'indicateurs), formulaires étiquetés

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2.
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
