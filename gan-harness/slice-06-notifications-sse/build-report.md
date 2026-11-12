# Rapport de build — Tranche 6 (Notifications et temps réel SSE)

## Livré
- `notificationService.emit()` central : acteur exclu (R-1614), regroupement sur 1 h (R-1610/1611), préférence e-mail générale vs par groupe, anonymisation « Un membre » (R-1622), aucun contenu de vote (R-1623).
- Temps réel : LISTEN/NOTIFY Postgres, registre SSE en mémoire, route `GET /evenements/flux`, proxy web et store client.
- Centre de notifications (groupement par jour, « Tout lire », ouverture directe), préférences par groupe, e-mails via la file pg-boss.

## Évaluation
- Itération 2 : 96/100 (évaluateur), toutes les cases des sections 1 et 2 cochées.
- Itération 3 : sept points de revue corrigés (voir `generator-state.md`).

## Vérifications finales
- API : 57 fichiers, 560 tests passent ; `npm run typecheck` propre.
- Web : `svelte-check` 0 erreur ; 16 tests passent.
- Course sur le regroupement : test réel sur Postgres, stable sur 3 exécutions.
- Limite : la régression finale n'a pas été rejouée par l'évaluateur (agent) sur serveurs vivants ; seule la suite automatisée l'a été.

## Backlog différé
Voir la fin de `generator-state.md`.
