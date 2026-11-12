# Generator State — Iteration 002

## What Was Built

Itération de correction ciblée suite à `gan-harness/feedback/feedback-001.md`
(score 93.5/100, verdict FAIL à cause d'une seule case non cochée en section 2 :
rate limiting inutilisable côté navigateur réel sur `/connexion/code`). Aucune
autre fonctionnalité n'a été touchée.

## What Changed This Iteration

- **Corrigé le bug critique** : sur `/connexion/code`, les actions nommées
  (`?/verify`, `?/resend`) remplacent entièrement la chaîne de requête de la
  page courante au moment de la soumission. Comme `load()` redirige vers
  `/connexion` dès que le paramètre `email` est absent, et que les formulaires
  ne le reportaient pas dans leur `action`, tout échec (`fail()` : code
  erroné, renvoi trop rapide, code expiré/déjà utilisé) faisait perdre le
  message d'erreur et le contexte e-mail — l'utilisateur se retrouvait
  silencieusement sur une page `/connexion` vierge.
  - Fichier modifié : `web/src/routes/connexion/code/+page.svelte` — les deux
    `<form>` portent désormais explicitement `action="?/verify&email=..."` et
    `action="?/resend&email=..."` (et `invite=...` s'il y a lieu), calculés
    via un `$derived` dédié. `+page.server.ts` n'a pas eu besoin d'être
    modifié : sa garde dans `load()` était correcte, c'est le gabarit qui ne
    lui donnait pas le paramètre nécessaire.
  - Vérifié manuellement sur les serveurs de dev réels (`:3000`/`:3001`,
    toujours actifs) en rejouant exactement le scénario de l'évaluateur :
    `curl` sans JavaScript vers l'`action` réellement rendue dans le HTML
    (`?/verify&email=...`) avec un code erroné → réponse `400` (pas `303`),
    corps HTML contenant `"Code incorrect, il vous reste 4 essais."` et
    l'e-mail toujours affiché ; idem pour un renvoi trop rapide → `429` avec
    `"Veuillez attendre avant de demander un nouvel e-mail."`.
- **Ajouté un test de régression** qui aurait détecté ce bug :
  `web/tests/integration/connexion-code.integration.test.ts`. Il démarre un
  vrai serveur Vite/SvelteKit (API `vite.createServer`) adossé à un faux
  serveur API minimal, récupère le HTML **réellement rendu** de
  `/connexion/code`, en extrait l'attribut `action` du formulaire tel qu'il
  est généré (pas une URL construite à la main par le test), soumet un code
  erroné (puis un renvoi trop rapide) à cette URL exacte, et vérifie que la
  réponse n'est jamais une redirection `303` vers `/connexion` et contient
  bien le message d'erreur + l'e-mail. Vérifié à la main que ce test échoue
  bien si l'ancien balisage (`action="?/verify"` sans `email`) est
  réintroduit (testé en stashant temporairement le correctif), et qu'il passe
  avec le correctif en place.
- Ajouté `@types/node` comme devDependency du workspace `web` (nécessaire
  pour que `svelte-check`/`tsc` acceptent le nouveau test d'intégration qui
  utilise `node:http`, `Buffer`, `process`, etc. — absent jusqu'ici car le
  web n'avait pas besoin des types Node côté test).

## Known Issues

- Inchangé par rapport à l'itération 1 : `docker-compose.yml` n'a toujours
  pas pu être exécuté réellement (Docker absent de l'environnement de build),
  et l'expiration à 15 minutes reste vérifiée uniquement via les tests
  unitaires existants (pas de nouvelle attente réelle de 15 minutes).
- Les 4 autres sous-scénarios d'échec listés par l'évaluateur (5e tentative
  → verrouillage, code expiré, code déjà utilisé) partagent exactement le
  même chemin de code (`action.verify` → `fail(400, ...)`) que celui testé
  explicitement (code erroné) ; ils sont donc couverts par le même correctif,
  mais n'ont pas chacun un test d'intégration dédié — seul « code erroné » et
  « renvoi trop rapide » (les deux cas cités par l'évaluateur) ont un test
  dédié.

## Dev Server

- Web : http://localhost:3000 (commencer par `/connexion`)
- API : http://localhost:3001 (`/health`, `/openapi.json`)
- Statut : les deux tournent en arrière-plan, confirmés actifs pendant cette
  itération (`/health` → 200, `/connexion` → 200) sans avoir eu besoin de les
  redémarrer.
- `npm test` (65 tests, 2 workspaces : 54 API + 11 web dont les 2 nouveaux
  d'intégration), `npm run --workspace=api build` (tsc), `npm run
  --workspace=web check` (svelte-check) : tout passe sans erreur, aucun
  `any`.
