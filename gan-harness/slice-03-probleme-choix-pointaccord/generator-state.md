# Generator State — Iteration 001 (Slice 3)

## What Was Built

**Backend (`api/`)**
- Prisma schema: `Probleme`, `ProblemeAvis`, `Solution`, `SolutionSupport`, `SolutionReply`, `Choix`, `ChoixOption`, `ChoixAvantageInconvenient`, `ChoixAvantageInconvenientReaction`, `ChoixAvisRapide`, `ChoixVote`, `ChoixVoteOption`, `PointAccord` — one migration (`20261011110049_slice_3_probleme_choix_point_accord`), replayed from a vierge DB successfully. `Solution.parentSolutionId` FK declared from the start (not fixed after the fact, unlike tranche 2a's `Argument.linkedFromArgumentId`).
- `domain/balance.ts`: extracted the symmetric Pour/Contre balance logic out of `argumentService.getBalance` into a generic, reusable `computeBalanceSides<T>`, with its own regression test for the "one side empty" bug fixed twice in tranche 2a. `argumentService.getBalance` now calls it; `choixService.getBalance` (Avantage/Inconvénient per option) reuses the exact same function.
- `domain/problemeLifecycle.ts` + `domain/problemeService.ts`: avis rapide (Oui/Non/Je ne sais pas, hidden breakdown until given), Solution creation/support/reply, amélioration (R-745/746, reverse relation `improvedByIds`), automatic closure at 50%-of-interested/min-5 threshold (lazy evaluation), manual closure by admin/mod after 7 days of inactivity (reuses `isInactiveSince` from `questionLifecycle.ts`), `remainingForRetention` gauge (R-742) exposed per solution.
- `domain/choixLifecycle.ts` + `domain/choixService.ts`: 2-4 options, avantages/inconvénients with reactions (balance reused), avis rapide (hidden breakdown until given), `startVote` (author or admin/mod, with the active-member guard applied explicitly), lazy auto-start at `voteDebutAt` and lazy auto-close/reveal at `voteDeadlineAt`, vote simple (2 options: option XOR "les deux conviennent" XOR "aucune ne convient") and vote par approbation (3-4 options: 1..N options XOR "aucune ne convient"), tie → `NON_DETERMINE`.
- `domain/pointAccordLifecycle.ts` + `domain/pointAccordService.ts`: camp Pour/Contre derived from current `SujetAvis` per reactor (Sans avis / no avis excluded from both camps), ≥60% + min-5-reactions-per-camp threshold, lazy "En cours" creation, manual validation by admin/mod with a frozen snapshot (`snapshotPourDAccord` etc.) so a validated point never changes afterwards, top-3 sorted by `minRatio` plus a separate "others" listing.
- HTTP layer: `routes/problemes.ts`, `routes/choix.ts`, `routes/pointsAccord.ts`, full Zod contract additions in `contract.ts`, wired in `app.ts`/`index.ts`/`openapi-print.ts`. Every error code is mapped through a typed `statusForError` (no `as <code>` casts), same pattern as `routes/questions.ts`.
- `ArgumentRepository` extended with `listReactionsForArgument` (needed for point d'accord camp tallies) on both the memory and Prisma implementations.

**Frontend (`web/`)**
- `lib/server/api.ts`: BFF methods for every new endpoint.
- `lib/sujetLabels.ts`: French labels for `ProblemeStatus`, `ProblemeAvisValeur`, `ChoixStatus` — "Choix à faire" used everywhere, "Dilemme" never shown to users (R-670).
- `sujets/[sujetId]/+page.svelte` + `+page.server.ts`: new "Points d'accord" section (only rendered when at least one exists), "Problèmes à résoudre" and "Choix à faire" sections with inline creation forms and links to detail pages.
- `sujets/[sujetId]/problemes/[problemeId]/`: avis rapide, solutions list with "Me convient" + gauge ("Encore N soutiens pour la retenir"), améliorations, replies, manual closure form for admin/mod.
- `sujets/[sujetId]/choix/[choixId]/`: options with avantages/inconvénients balance, avis rapide, "démarrer le vote" action, vote form (radio group for simple vote, checkboxes for approval vote), hidden-until-closed results.
- `sujets/[sujetId]/points-accord/`: the "voir les autres" page (R-641).
- Accessibility: `(obligatoire)`/`(facultatif)` hints, `role="alert"` on every error banner, `aria-pressed` + text (never color alone) on every stateful button (avis, soutien, réaction, vote), `<fieldset>`/`<legend>` for the vote radio/checkbox groups.

## Tests

- TDD throughout: pure lifecycle functions (`problemeLifecycle`, `choixLifecycle`, `pointAccordLifecycle`, `balance`) written and tested before the services that use them.
- 270 API tests passing (179 baseline from slices 1/2a + 91 new), including a dedicated `prismaSlice3.integration.test.ts` against real Postgres (unique constraints, `Solution.parentSolutionId` FK, optimistic-concurrency transitions).
- `npx prisma migrate reset` replays all 5 migrations cleanly from an empty database.
- `npx tsc --noEmit` clean on `api/`; `npm run build` (tsc) succeeds.
- `npm run check` (svelte-check) clean on `web/`, 0 errors/warnings; `npm run build` (vite) succeeds.
- 11 web tests passing (unaffected baseline).

## Known Issues / Honest Gaps vs. spec.md

- **Choix vote default duration**: the spec doesn't fix how long a vote stays open once started; I used 7 days (`CHOIX_VOTE_DEFAULT_DURATION_MS`), documented in `choixLifecycle.ts`. Same for the default `voteDebutAt` when not supplied by the client (+7 days), set in `routes/choix.ts`.
- **R-761 (tie handling)**: only the "detect the tie and mark `NON_DETERMINE`" half is implemented, as the spec explicitly allows deferring the "prolongation" mechanics (not built, same limitation as the final vote in slice 2a).
- **`Choix.retainedOptionId` / Avis-rapide summary endpoint**: not explicitly listed in spec.md's data model section, but added as minimal, necessary, documented extensions (storing the vote outcome; exposing the hidden-until-given avis rapide breakdown, mirroring the equivalent rule used elsewhere in the app).
- **Point d'accord "un-flagging"**: once an argument is flagged "En cours", it stays flagged (live tallies keep refreshing) even if its ratio later dips below threshold — monotonic by design, documented in `pointAccordService.ts`; only `VALIDE` is truly frozen via snapshot fields.
- I did not attempt a full manual browser walk-through (no Playwright access in this environment); correctness relies on the unit/integration/type-check coverage above plus the Postgres-backed integration tests. The Evaluator's real-browser pass is the first live check of the UI end to end.
- Out of scope, confirmed not implemented (per spec.md "Hors périmètre"): convergence mechanics (R-747b/c/d/e), auto-suggested or manual Problème↔Choix transformation, duplicate merging, automatic point-d'accord validation at debate closure, réouverture of a closed Problème/Choix, attachments, anonymity, SSE/real-time, reminders/similarity detection.

## Dev Servers

- API: `cd api && npm run dev` — http://localhost:3001 (OpenAPI at `/openapi.json`); was already running via `tsx watch` and auto-reloaded through this session.
- Web: `cd web && npm run dev` — http://localhost:3000; was already running and serving the new routes (verified via curl: `/sujets/:id/choix/:id`, `/sujets/:id/problemes/:id`, `/sujets/:id/points-accord` all compile and redirect correctly for an unauthenticated session).
- Postgres: `127.0.0.1:5433` (already running, used by the integration tests).
