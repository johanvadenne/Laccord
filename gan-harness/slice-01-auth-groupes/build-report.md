# GAN Harness Build Report — Slice 1 (auth, groupes, invitations, adhésion)

**Brief :** Implémenter la tranche 1 du MVP Laccord : authentification par e-mail (code à 6 chiffres + lien), création de groupe, invitation, demande d'adhésion et validation par l'administrateur, écran d'accueil minimal listant les groupes.

**Résultat :** PASS
**Itérations :** 3 / 15 (max configuré, arrêt sur PASS confirmé, pas sur plafond)

## Score par itération

| Itération | Objet | Score | Verdict |
| --- | --- | --- | --- |
| 1 | Scaffold initial + parcours complet | 93.5 / 100 | FAIL (section 2 incomplète : perte du message d'erreur sur `/connexion/code`) |
| 2 | Correction du bug bloquant (contexte e-mail perdu après échec) | 98.5 / 100 | PASS |
| 3 | Vérification après 10 corrections issues des revues (sécurité, DB, TS, a11y) | 96 / 100 | PASS (non-régression confirmée) |

## Revues effectuées avant clôture (Gate 2)

5 revues indépendantes en parallèle sur l'ensemble du diff : `code-reviewer`, `security-reviewer`, `typescript-reviewer`, `database-reviewer`, `a11y-architect`. 10 constats retenus comme bloquants (recoupés par plusieurs revues indépendantes pour les plus critiques), tous corrigés et re-vérifiés :

1. Lien de connexion non invalidé par une nouvelle demande (R-111/R-112)
2. Secrets `AUTH_SECRET`/`SESSION_SECRET` avec repli codé en dur en production
3. CORS trop permissif (origine reflétée + credentials)
4. Race de double-consommation du code/lien d'authentification
5. Race à la création d'utilisateur (première connexion concurrente)
6. Index manquants (`linkTokenHash`, `(groupId, status)`)
7. Casts `as string` non sûrs sur `userId`
8. Transactions et gardes d'état manquantes (création de groupe, validation d'adhésion)
9. Champs obligatoires non signalés visuellement (RGAA 2.11)
10. Contraste insuffisant de la bannière d'avertissement + `role="alert"` manquant

## Fichiers créés

- `gan-harness/spec.md`, `gan-harness/eval-rubric.md`
- `gan-harness/feedback/feedback-001.md`, `feedback-002.md`, `feedback-003.md`
- `gan-harness/generator-state.md`
- `gan-harness/screenshots/`, `gan-harness/e2e-results*.json` (preuves des évaluateurs)
- Monorepo applicatif : `api/`, `web/`, `docker-compose.yml`, `README.md`, migrations/tests Prisma, 82 tests automatisés (71 API + 11 web)

## Commits (17, sur `master`, après le commit racine `e047a89` contenant uniquement `doc/`)

```
6d3e651 feat: scaffold monorepo (Hono/Prisma API, SvelteKit web, docker-compose)
c551a45 feat: authentification par e-mail (code 6 chiffres + lien), hachage, rate limiting, sessions
f5d4a1f feat: creation de groupe, invitations et demandes d'adhesion (validation admin)
25c33d1 feat: assemble l'application Hono, publie le contrat OpenAPI, documente le demarrage
0d86d60 docs: generator state for iteration 001
04998e5 fix: preserve email context on code verification errors
2464864 docs: generator state for iteration 002
1872506 fix: invalidate previous auth link on new request (R-112)
ffd9083 fix: fail startup on default secrets in production
820c953 fix: restrict CORS to known origins
7396279 fix: atomic single-use consumption of auth code/link
ba9d54b fix: handle concurrent user creation gracefully
5dedefb perf: add missing indexes on auth_requests and memberships
216d002 refactor: typed helper for authenticated userId
4417148 fix: transactional group creation and membership state guards
f68ed71 fix: visible required-field indicators on auth forms (RGAA 11.1)
ed1f7e2 fix: warning banner contrast and consistent alert role
```

## Écarts assumés / non bloquants pour cette tranche

- `docker-compose.yml` jamais exécuté réellement (Docker absent des environnements d'agent) ; les services qu'il décrit sont identiques au code validé en dev sans Docker — à vérifier manuellement par l'utilisateur avant déploiement.
- `prisma generate` à relancer manuellement après la dernière migration (le process dev verrouillait le binaire natif pendant la correction) — sans impact sur le code actuel, mais à faire avant de continuer à développer sur ce schéma.
- Expiration à 15 minutes et sous-scénario "code expiré" couverts par tests unitaires mais pas rejoués dynamiquement en navigateur (contrainte de durée de session d'évaluation).
- Backlog différé (non bloquant) : validation runtime Zod des réponses API côté web, mise à jour de dépendances avec CVE connues (`cookie`, `uuid` — breaking changes à planifier), absence de mécanisme de révocation de session (compromis V1 documenté), UUID v4 vs v7, enum pour `Group.type`, contraste de l'anneau de focus sur le bouton "Se déconnecter", marge des cibles tactiles.

## Comment tester localement

Voir `README.md` à la racine. Deux chemins documentés : `docker-compose up` (non testé en conditions réelles, voir écarts ci-dessus) ou démarrage direct des workspaces (`npm run dev` dans `api/` et `web/`, testé et vérifié à plusieurs reprises par les agents évaluateurs).
