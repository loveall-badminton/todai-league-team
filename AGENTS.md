# AGENTS.md

Canonical guidance for AI coding agents working in this repository. `CLAUDE.md` imports this file — edit here, not there.

## Commands

```bash
pnpm dev              # vite dev + realtime Worker (port 5173; D1, auth; no WebSockets)
pnpm preview          # production build + vite preview + realtime Worker (port 4173; everything incl. WebSockets)
pnpm build                        # vite build (production) → Build Output in .cloudflare/output
pnpm run deploy                       # build + migrate + deploy both Workers to production (developer machine)
pnpm run deploy:staging               # the same for staging (--mode staging)
pnpm run deploy:workers-builds        # Deploy command for Cloudflare Workers Builds (existing env only)
pnpm run deploy:button                # Deploy command for the Deploy to Cloudflare button (may create D1 + secret)

pnpm check            # svelte-check (runs gen first)
pnpm lint             # prettier --check + eslint (run format first to fix)
pnpm knip             # unused files, exports and dependencies (knip.json lists the entry points)
pnpm format           # prettier --write
pnpm test             # vitest run (unit + component)
pnpm test:unit        # vitest watch
pnpm test:related     # vitest related --run (pass source file(s) after `--`, see Testing below)
pnpm test:coverage    # vitest coverage (90% line / 80% branch thresholds)
pnpm test:e2e         # playwright (chromium project; auto-starts server via webServer)
pnpm test:e2e:full    # playwright full-simulation project (excluded from normal runs)
pnpm storybook        # component catalogue on port 6006 (STORYBOOK=true drops the Cloudflare adapter)

pnpm gen              # cf workers types → .cloudflare/types (check runs it; vite dev/build regenerate it)
pnpm db:push          # push schema to D1
pnpm db:studio        # drizzle-kit studio
pnpm db:reset:local   # recreate the local D1 (.cloudflare/state) and apply migrations
pnpm db:migrate:staging  # apply pending migrations to staging D1 (remote)
pnpm db:migrate:prod     # apply pending migrations to production D1 (remote)

pnpm backup:dev       # BCP backup worker locally (port 4174)
pnpm backup:check     # typecheck backup worker
pnpm backup:deploy    # deploy backup worker
```

**`pnpm dev` vs `pnpm preview`**: both start the app and the realtime Worker together (`scripts/local.mjs`) on the same local D1 (`.cloudflare/state`). `dev` runs SvelteKit in Node with HMR; bindings come from the adapter's platform proxy, which reads secrets from the process environment, so `scripts/local.mjs` loads `.dev.vars` for it. The Node dev server does not hand WebSocket upgrades to the app, so live pages fall back to polling under `dev`. `preview` serves a production build in workerd and supports everything, including WebSockets. Both need `BETTER_AUTH_SECRET` in `.dev.vars`.

The cf CLI does not read `.env`. With several Cloudflare accounts, run cf through `node scripts/cf.mjs …`, which takes `CLOUDFLARE_ACCOUNT_ID` from `.env` (the deploy and seed scripts do this themselves).

**Pre-commit** (lefthook) runs prettier/eslint on staged files, svelte-check, and the unit tests related to the staged files (`vitest related`), in parallel; the full suite runs in CI. **Pre-push** runs the chromium e2e suite. **CI** (`.github/workflows/ci.yml`) runs lint, knip, build, check, unit tests, and the backup worker typecheck. A second job runs the chromium e2e suite, with a throwaway `BETTER_AUTH_SECRET` in `.dev.vars`; on failure it uploads `test-results/` (traces).

## Architecture

**Stack**: SvelteKit (Svelte 5 runes) + Cloudflare Workers + D1 (SQLite via Drizzle) + Durable Objects (partyserver)

**Auth**: `better-auth` with three roles — `admin`, `team`, `participant`. `src/hooks.server.ts` chains small handles with `sequence()` (security headers, private cache, auth, live socket; they live in `src/lib/server/hooks/` and `liveSocket.ts`). Static files never reach them: Workers Static Assets serves `/_app/immutable/`, `version.json` and the rest before the Worker runs, with the cache headers from the adapter's `_headers`; only requests for missing files reach the Worker. `handleAuth` injects `locals.auth`, `locals.session`, `locals.user`, `locals.authProfile` and redirects unauthenticated requests to `/auth/login`. Reads trust better-auth's signed cookie cache (5 min, re-issued through the `sveltekitCookies` plugin) and do not read D1; writes check the session in D1. Do not add another session cache on top. Guard functions live in `src/lib/server/auth/access.ts`: `requireAdmin()`, `requireUser()`, `requireTeamLineupAccess(teamId)`, `requireRefereeMatchAccess(matchId)`.

**Client errors**: `src/hooks.client.ts` sends errors that happen in the browser (`handleError` for `kind: 'unknown'`, plus `error` / `unhandledrejection`) to `POST /api/client-errors`, which logs one JSON line with `event: "client_error"` to Workers Logs. `src/lib/clientErrors.ts` holds the schema and the reporter: each error once, at most 5 per page load, browser-extension noise skipped.

**Database access**: `getRequestDb()` from `#lib/server/db/request.ts` returns a Drizzle client bound to the D1 `DB` binding. Call it from server-side code (load functions, `.remote.ts`).

- Every query is a round trip to D1. Read the rows of many parents with one query (`inArray`, or a subquery such as `inArray(rubbers.tieId, db.select({ id: ties.id }).from(ties).where(…))`), not one query per parent (e.g. `listPlayersByTeamIds`, not `getTeamWithPlayers` in a loop). Put independent reads in one `db.batch`, or at least in `Promise.all`; put writes that belong together in one `batchAll`.
- D1 takes at most 100 bound values per statement. A list of IDs over 100 goes through `batchQuery` (or a subquery); a multi-row insert is split with `chunkRows(rows, valuesPerRow)` (drizzle binds every column, defaults included). Local D1 enforces the same limit, so a `*.cf.test.ts` with enough rows catches it.

**Bindings**: SvelteKit 3 has no `event.platform`. Read bindings and `waitUntil` from `cloudflare:workers` (`import { env, waitUntil } from 'cloudflare:workers'`). In the Node `server` Vitest project that module is aliased to `src/lib/vitest-cloudflare-workers-stub.ts`; tests replace it with `vi.mock('cloudflare:workers', ...)`. Schema is in `src/lib/server/db/schema.ts`.

## Key directories

```
src/lib/domain/         # Pure functions, no DB/server deps (types, scoring, service, tokyoLeague)
src/lib/server/db/      # Drizzle schema, auth schema, DB client
src/lib/server/repositories/  # DB queries (matchRepo, scoreEventRepo, tournamentRepo, teamRepo, tieRepo, officiatingRepo, groupRankingRepo, leagueSettingsRepo; tokyoLeagueRepository re-exports the last five)
src/lib/server/services/      # Orchestration (matchActionCore, tieOperationService / tieResultService / tieCancellationService, rubberMatchFactory, lineupService, etc.)
src/lib/server/realtime/      # liveChanges (what changed → which topics), broadcast (sending), liveSocket
src/lib/realtime/       # Shared (client+server) channel types, WebSocket client wrapper
src/lib/components/     # Domain-specific shared components (TieEditForm, RealtimeSync, etc.)
src/lib/components/ui/  # Generic UI primitives (AppButton, Card, Badge, PageHeader, etc.)
src/lib/types/          # Shared TypeScript types (entities, forms, ui)
src/lib/attachments/    # Svelte attachments: keepScreenOn (Screen Wake Lock), popOnChange / flashOnChange (a changed value pops or flashes), confettiOnWin (confetti in the winner's court colour), scrollToEnd
src/lib/utils/          # Helpers. For browser state use PersistedState (localStorage with a schema, follows other tabs), SearchParamsState (URL search params with a schema) and documentVisibility (onDocumentVisibilityChange, or .current reactively) instead of raw localStorage, goto or visibilitychange
src/lib/stateMachine/   # Finite state machines: defineMachine (pure table, server and client) and MachineState (rune-based current state)
src/lib/live/           # Client-side live state: LiveCollection (server rows + versioned realtime patches), LiveValue (one value + versioned patch), LiveEventLog (snapshot + seqNo events)
workers/realtime/       # Realtime Worker (todai-league-realtime): the Durable Objects LiveBoard and MatchActionCoordinator
workers/backup/         # Independent BCP backup worker (Hono)
scripts/                # deploy.mjs (all deploy flows), local.mjs (dev/preview/e2e servers), d1.ts (seed D1 access)
```

## Route conventions

- `+page.server.ts` — SvelteKit page server load / form actions
- `*.remote.ts` — server-only utilities using `$app/server` primitives (`form`, `command`, `query`); imported by both `+page.server.ts` and `+page.svelte`. Contains the actual logic, not just wrappers.
- Validation in `.remote.ts` uses **Valibot** schemas passed to `form(schema, handler)` or `command(schema, handler)`.
- Use `command` for mutations called from components; use `form` for submissions that redirect or return page data.
- Every control inside a remote `form` must take its name from the field: `{...myForm.fields.x.as('text')}`, or `name={myForm.fields.x.as('select').name}` for custom components. SvelteKit 3 rejects the whole submission if any control has a hand-written `name`. In e2e, select such controls with `[name^="x/"]` (the name ends in `/<form id>`).
- Remote `query` functions cannot read `event.url`, `event.params` or `event.route`; pass what they need as arguments.
- A command or form that changes what the page shows returns the new data in the same response (single-flight mutation): call `void myQuery(arg).refresh()` in the handler when it knows which query changed, or `await requested(myQuery, 1).refreshAll()` when the page has to say (`myCommand(arg).updates(myQuery)`, `form.submit().updates(...)`; `TieEditForm` takes `updates`). Then the page does not call `refresh()` after it; it still does after a failure, to undo an optimistic change.
- A page that starts its queries and subscriptions from `page.params` when it opens sits under a `+layout.svelte` with `{#key page.params.x}`, so moving to another ID on the same route builds it again (`live/ties/[tieId]`, `ties/[tieId]`, `groups/[groupCode]`).
- Every page is server-rendered, the live pages included. Await the page's query in the script (`let data = $derived(await myQuery)`), so the first HTML already holds the data and the browser does not fetch it again. Reading only `myQuery.current` renders the loading state on the server. Values kept in the browser (localStorage) load in `onMount`.

## State machines (`src/lib/stateMachine/`)

A status that moves by events is a finite state machine: write its table once with `defineMachine(name, { state: { event: nextState } } satisfies Transitions<Status, Event>)` (`machine.ts`, pure, importable from the domain) and read it everywhere. The types come from the table: with a known state, `transition()` returns the exact target type, an event that state does not take is a compile error, and `can()` narrows the state in its true branch; `satisfies` makes a missing state or an unknown event a compile error. `transition(state, event, message)` returns the next state or throws a `TransitionError` whose message reaches the user; `can()` decides whether a screen shows the button; `next()` returns null instead of throwing. Every state must be listed, so a new status cannot be forgotten. On a screen, keep a status that changes by events in `MachineState` (`machineState.svelte.ts`): `current`, `is()` and `can()` are reactive, and it changes only through `send()` (or `reset()` to match the server); put follow-up work in its per-state hooks (`states: { live: { enter, exit } }`, called only when the state really changes; the initial state's `enter` is not called, so start that work in `onMount`), not in an `$effect`. `onTransition` runs after every transition, self-transitions included.

- `tieMachine` (`tieProgress.ts`) and `lineupMachine` (`lineupStatus.ts`) are the rules for ties and lineup submissions. The tie page shows its buttons with `can()` on the same table.
- A service writes the status that `transition()` returned (`status: tieMachine.transition(tie.status, 'start')`), never a literal; `src/lib/server/statusWrites.test.ts` fails on `.set({ status: '…' })`. In the same `batchAll`, put `expectStatus(db, table, id, statusThatWasRead)` (`src/lib/server/db/statusGuard.ts`) first: if another request changed the status after it was read, the whole batch is rolled back and the user gets `StatusConflictError` ("画面を読み直して…"), so two clicks on 開始 cannot create the matches twice. It works by re-inserting the row when the status differs, which always fails on a unique index; `batchAll` turns that failure into the error.
- The words shown when an event is refused live in the table (`defineMachine(name, table, { refusals: { start: '…' } })`); pass a message to `transition()` only where one call needs different words. `ensure(state, event)` refuses without computing a target (the score path uses it before computing the next state).
- Every table is checked in `src/lib/stateMachine/machines.svelte.test.ts` with `machineProblems` (`check.ts`): no unreachable state and no dead end other than the terminal ones; statuses kept only for the database are listed as `unused`. Add a line there for a new table. `projectionProblems` checks a status projected from another table (rubber and tiebreaker statuses from the match). A status computed from facts (`calculateTieResult`) stays a function; a test checks that it only moves along the table.
- When the next state is computed (a point leads to playing, interval or finished), list the candidates (`rally_won: ['playing', 'interval', 'finished']`) and check the computed one with `transitionTo(state, event, to)` or `send(event, to)`; `next()` throws for such an event.
- `matchMachine` (`matchStatus.ts`) is the table for every score event: `applyScoreEvent` refuses an event the status does not take and checks the status it computed. The referee screen shows its buttons and the let / forfeit / retirement / cutoff controls from it. `rubberMachine` guards preparing and cancelling rubbers; `rankingTiebreakerMachine` (`rankingTiebreakerStatus.ts`) and `officiatingMachine` (`officiatingStatus.ts`) do the same for tiebreakers and referee assignments. Rubber and tiebreaker statuses follow their match (`rubberStatusForMatchStatus`, `rankingTiebreakerStatusForMatchStatus`, written in the same batch as the score); a test checks that every match transition moves them only along their own tables.
- The referee send queue (`scoreQueue.svelte.ts`) keeps idle / sending / waiting in a `MachineState`. Client components keep theirs the same way, with the table in `<script module>`: `RealtimeSync` (off / connecting / live / polling; its timers start and stop in `enter` hooks), `liveChannel.svelte.ts`, `CollapsibleSection` (closed / opening / open / closing), `LongPressButton` (idle / pressing) and the wake lock (`wakeLock.ts`, a plain variable stepped with `next()`).

## Domain layer (`src/lib/domain/`)

Pure TypeScript with no server or DB dependencies. The domain layer MUST NOT import from `#lib/server` or any SvelteKit module. Key modules:

- `types.ts` — `MatchState`, `ServiceState`, `ScoreEventInput` and all match event types
- `scoring.ts` — rally/game scoring logic (`applyScoreEvent()`, `isGameWon()`, `isMatchWon()`)
- `service.ts` — doubles service-rotation state helpers
- `matchStatus.ts` — match/rubber status predicates (terminal, result, confirmable)
- `tieProgress.ts` — tie result aggregation (`calculateTieResult`, 3-win clinch rules)
- `tokyoLeague.ts` — rubber definitions, tie phases, finals bracket structure

## Score event architecture

All score changes go through `applyMatchActionWithRealtime()` (`matchRealtimeActionService.ts`), which delegates to `applySerializedMatchAction()` (`matchActionSerializedService.ts`):

1. Route the action to the `MatchActionCoordinator` DO in the realtime Worker (binding `MATCH_ACTION_COORDINATOR`, one instance per matchId) to serialize concurrent writes; falls back to direct DB if the DO is unavailable
2. The actual write is `applyMatchActionWithDb()` in `matchActionCore.ts`:
   - Read current state from `match_snapshots`
   - Check idempotency key (duplicates return cached result)
   - Apply domain logic via `applyScoreEvent()`
   - Batch-write: `score_events` insert, `matches` update, `match_snapshots` upsert, `match_service_states` upsert
   - If tied to a rubber, recalculate tie result
3. Broadcast via WebSocket (`liveChanges.scoreChanged`)

**Never** directly update `matches.currentScoreA` without going through this path.

A match finished on paper during an outage is entered afterwards as one `result_entered` event with the game scores (tie page, 「紙の結果を入力」, `enterPaperResult` in `tie.remote.ts`); `checkEnteredResult` in `scoring.ts` checks the scores. It goes through the same path, replaces the progress recorded so far, and can be undone like any other last action.

The referee screen keeps working without a connection. Each action (point, let, forfeit, retirement, undo) gets its `idempotencyKey` and the `observedSeqNo` it was entered on, goes into a queue kept in localStorage (`scoreQueue.svelte.ts`), and is sent one at a time, oldest first, retried until it gets an answer. Meanwhile the screen shows the server's state with the queued actions applied on top by the same `applyScoreEvent` (`withPendingScores` in `pendingScores.ts`); an undo of a point not sent yet just removes it from the queue. A resend reuses both values, so a point is never recorded twice. If another device recorded first, the stale `observedSeqNo` is rejected as a conflict, and the whole queue is dropped with a notice, because every later action was entered on the stale state. Starting a game, the result confirmation and the cutoff wait until the queue is empty. Server errors where the write may or may not have happened return `retryable: true` (`matchActionConflict.ts`). Score events record who entered them (`actor_name`, `actor_user_id`), for audit only: the referee screen does not show it.

## Realtime (WebSocket live scores)

The Durable Objects live in a separate Worker, `workers/realtime/` (`todai-league-realtime`). It has no public URL (`workersDev: false`); the app reaches it only through Durable Object bindings that name its Worker (`bindings.durableObject({ worker, exportName })`).

- `workers/realtime/src/LiveBoard.ts` — partyserver `Server`. One instance per named channel. Receives internal POSTs from `broadcast.ts` and fans them out to connected WebSocket clients; also hosts the L2 entry cache used by `layeredCache.ts`.
- `workers/realtime/src/MatchActionCoordinator.ts` — serializes score-event writes per match (one instance per matchId). Writes to the same D1 as the app.
- `workers/realtime/src/index.ts` exports them as `RealtimeLiveBoard` / `RealtimeMatchActionCoordinator`. The app binds them as `LIVE_BOARD` / `MATCH_ACTION_COORDINATOR`. Do not name a binding `LiveBoard` or `MatchActionCoordinator`: the app once deleted its own Durable Object classes with those names, and Cloudflare rejects a binding with the same name as a deleted class.
- partyserver reads the room name from `ctx.id.name`, which does not cross processes locally (dev registry). Every request to `LiveBoard` therefore also carries the `x-partykit-room` header (`partyRoomHeader` in `src/lib/server/realtime/partyRoom.ts`); keep it on new callers.
- `src/lib/server/realtime/liveChanges.ts` — after a mutation, call the function for the kind of change (`scoreChanged`, `tieResultChanged`, `tieDetailsChanged`, `finalsGenerated`, …). It alone decides which topics, channels and scopes to send. Add a function there for a new kind of change; do not call `broadcast.ts` from routes or services.
- `src/lib/server/realtime/broadcast.ts` — `notifyLiveBoard` / `notifyTie` / `notifyScoreChange` send a message to channels, the global channel first (its DO holds the entry cache and invalidates it on receipt) and the tie or match channel after it; reaches the DO via `env.LIVE_BOARD.getByName(channel).fetch(...)` (`env` from `cloudflare:workers`).
- `src/lib/realtime/channels.ts` — shared message schemas (Valibot), topic types, channel name helpers. Imported on both client and server.
- `src/lib/realtime/liveChannel.svelte.ts` — client-side WebSocket wrapper (PartySocket). Reconnects on visibility change; validates incoming messages.
- `src/lib/components/RealtimeSync.svelte` — UI toggle component; falls back to polling when WebSocket is unavailable.
- Live queries read through `layeredCache.ts`: an edge layer (Cache API, up to `ttlSeconds` stale, not invalidated by broadcasts) over the `LiveBoard` entry cache (invalidated at once). A refresh caused by a live update, and a catch-up refresh (first connect, reconnect, failed resync, return after hiding), reach the page as `refresh({ fresh: true })` and must skip the edge layer (only the plain poll while disconnected reads through it): call a `getFresh…` command that uses `remember(…, { fresh: true })` and put the result in with `query.set()`. A command, not a query: a query with the same arguments returns its previous result without a request while the old proxy is alive.
- WebSocket routing: browsers connect to `/parties/live-board/<channel>` on the app's own origin. `handleAuth` checks the session like any other route (401 without one), then `handleLiveSocket` calls `forwardLiveSocket` (`src/lib/server/realtime/liveSocket.ts`) hands WebSocket upgrades to the `LiveBoard` DO with partyserver's `routePartykitRequest`. Only `LiveBoard` and only WebSocket upgrades are exposed.
- Deploy order: the realtime Worker first, then the app (`scripts/deploy.mjs` does this in every flow). Locally the realtime Worker runs in its own `cf dev` process and the app finds it through the dev registry; `scripts/local.mjs` gives both the same registry and the same local state.

## Cloudflare configs (cf CLI)

Each Worker has one `cloudflare.config.ts` (cf CLI): the app at the root (read by adapter-cloudflare 10, which sets its entrypoint), `workers/realtime/cloudflare.config.ts` and `workers/backup/cloudflare.config.ts`. There are no Wrangler config files; do not add one (the Deploy to Cloudflare button treats a repo with one as a Wrangler repo).

- Environments are cf modes. `cloudflare.environments.ts` holds what differs per mode (Worker names, D1, rate-limit namespace) for the app and the realtime Worker: `production` (default for builds and deploys), `staging`, and any other mode (`development`, `test`), which uses the production names with a fixed local D1 ID (`LOCAL_D1_ID`).
- The production D1 binding has no ID: cf deploy keeps the deployed Worker's binding, otherwise binds the D1 with the same name (or creates it). `scripts/deploy.mjs` looks the ID up by name for migrations. Its `TARGETS` must match `cloudflare.environments.ts` (a unit test checks).
- Durable Object classes are declared with `exports` (not migrations). Secrets that the code reads but the config does not declare (`ALLOW_PUBLIC_SIGNUP`, `BACKUP_*`) survive deploys.
- Keep `COMPATIBILITY_DATE` (`cloudflare.environments.ts`) current, as Cloudflare's Workers Best Practices ask: move it to the newest date the installed workerd accepts (the workerd tests print the newest one if it is too new), read the compatibility flags that became default since the old date, and try it on staging. `workers/backup/cloudflare.config.ts` and `scripts/d1.ts` carry copies; a test checks they match.
- Every Promise in runtime code is awaited, returned, passed to `waitUntil`, or discarded with `void` (`@typescript-eslint/no-floating-promises`). Read a request body you take whole with `readLimitedBody` (`src/lib/server/readLimitedBody.ts`), which refuses an oversized body before holding it in memory. Compare secrets with `crypto.subtle.timingSafeEqual`, without returning early when the lengths differ.
- The workspace packages `workers/realtime` and `workers/backup` exist because cf needs a `package.json` with wrangler next to each config. The realtime Worker imports app code by relative path.
- `.cloudflare/` (gitignored) holds types, Build Output and local state.

## Emergency backup (BCP)

`workers/backup/` is an independent Hono worker (`todai-league-backup`) that generates the emergency paper-ops packet (emergency.html/md, state.json, scores.csv, event-log.ndjson; the PDF only on a manual run) from D1 into the `todai-league-backups` R2 bucket and serves it via token-protected download URLs. It builds the packet only when something changed: `liveChanges` calls `requestBackup()` (`src/lib/server/backup/backupWorker.ts`) at milestones, and the worker's `BackupScheduler` Durable Object runs once two minutes later; a 30-minute cron runs only if a cheap change marker moved. Never poll D1 on a short cron again: the old 2-minute cron used up D1's free daily reads. The headquarters PC keeps the copy that survives a Cloudflare outage (`scripts/fetch-backup.sh`). See `workers/backup/README.md`. Admin UI: `/settings/backup` (needs `BACKUP_WORKER_URL` / `BACKUP_SECRET` / `BACKUP_DOWNLOAD_TOKEN` env vars on the main app). The global event number (`lastEventId`) is `MAX(score_events.rowid)` scoped to the tournament.

## Domain terminology

| Code term | Domain meaning                                                         |
| --------- | ---------------------------------------------------------------------- |
| `tie`     | 対抗戦 — one team vs another team fixture (contains multiple rubbers)  |
| `rubber`  | 個人種目 — a discipline slot within a tie (WD1, XD1, MD3, MD2, MD1)    |
| `match`   | 実際の試合 — the physical game played on court, linked 1:1 to a rubber |

Tie phases: `group_a`, `group_b`, `semifinal`, `final`, `third_place`, `fifth_place`, `ranking_tiebreaker`.

## Validation

Use **Valibot** (`import * as v from 'valibot'`) for all schema validation. Message schemas shared between client and server live in `src/lib/realtime/channels.ts`. Form input helpers (`emptyToNull`, `uniqueNonEmpty`, `venueOrNull`) are in `src/lib/utils/validation.ts`.

## Testing

Vitest projects defined in `vite.config.ts`:

- **client** — browser tests (Chromium headless via Playwright). `*.svelte.{test,spec}.{js,ts}`
- **server** — node environment. All other `*.{test,spec}.{js,ts}` (excluding `*.cf.*`)
- **cloudflare** — workerd environment via `@cloudflare/vitest-plugin`. `*.cf.{test,spec}.{js,ts}`
- **storybook** — every story in `*.stories.svelte`, rendered in Chromium with an axe accessibility check (`@storybook/addon-vitest`)

Run a single test file: `pnpm test:unit -- path/to/file.test.ts`

Run tests related to changed source files: `pnpm test:related src/lib/realtime/updates.ts`. This uses Vitest's `related` mode to discover tests that import the given source file(s). It is intended only as a fast local feedback shortcut; it is not a substitute for `pnpm test` or CI.

E2E spec files run in parallel (4 workers locally, 2 in CI; the tests inside one file run in order), each creating its own teams and ties. Specs that change or depend on tournament-wide state (settings, groups, finals, the tournament simulation) are listed in `SHARED_STATE_SPECS` in `playwright.config.ts` and run afterwards on one worker; add a spec there if it does. `globalTimeout` stops a stuck run after 15 minutes. A failed test runs once more locally (twice in CI); one that passes on the retry is listed as flaky, so fix it rather than ignore it. Locally the app and the realtime Worker write the same SQLite file, so concurrent writes can fail with `SQLITE_BUSY`; `getDb` resends those (`src/lib/server/db/busyRetry.ts`). The web server is `node scripts/local.mjs e2e` (port 4177), which wipes `.cloudflare/e2e-state` and uses its own dev registry, so it does not collide with a running `pnpm dev`.

Writing e2e tests (`e2e/`):

- Import `test` and `expect` from `./support/fixtures`, not from `@playwright/test` (eslint enforces it). Its `page.goto` and `page.reload` wait until the page has hydrated (`<html data-hydrated>`, set by the root layout's `onMount`); before that, clicks do nothing. A page opened with `context.newPage()` needs `waitForHydrationOnLoad(page)`.
- Never wait a fixed time (`page.waitForTimeout` is an eslint error). Wait for the result instead: the save toast (`expectToast`), the URL, an element appearing, a count changing (`toHaveCount`), or a button becoming enabled again.
- Use the shared steps in `e2e/support/`: `ui.ts` (`choose` for AppSelect, `expectToast`), `league.ts` (CSV team import, tie creation, lineups, starting a tie), `referee.ts` (starting a game, scoring until the game ends, confirming the result), `accounts.ts` (creating accounts, logging in). Set data up with these, and test the screen under test through its own UI.
- `e2e/a11y.spec.ts` runs axe (`@axe-core/playwright`) on real pages, light and dark, on PC and on a phone. Add a page there when you add a screen.
- Find elements by role and label (`getByRole('combobox', { name: 'A側チーム' })` finds an AppSelect, a native `<select>`, inside its label; pick an option with `choose` from `e2e/support/ui.ts`). Use `fill()`; do not set values from page scripts. Do not branch on `isVisible()`: a test should know the state it expects.

Coverage thresholds: 90% statements, 80% branches, 90% functions, 90% lines. Schema files are excluded. Coverage includes the workerd (`*.cf.test.ts`) tests, which run against a migrated D1. Test repositories and the score write path there (`teamTieRepository.cf.test.ts`, `matchActionFlow.cf.test.ts`). Inside `db.batch`, use `select … limit(1)`, not relational `findFirst`: drizzle crashes when `findFirst` finds no row in a batch.

## Environment

`.env` (see `.env.example`) provides `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_DATABASE_ID` / `CLOUDFLARE_D1_TOKEN` for `drizzle-kit` operations (push, generate, migrate, studio). `CLOUDFLARE_ACCOUNT_ID` is also what `scripts/cf.mjs`, `scripts/deploy.mjs` and the seeds pass to cf. `BETTER_AUTH_SECRET` is created on the first deploy when the Worker lacks it (`pnpm run deploy` or `pnpm run deploy:button`, uploaded with the deploy via `--secrets-file`); `deploy:workers-builds` refuses to create it. For local development put it in `.dev.vars`. Never commit or regenerate it per deploy.

## Staging

`todai-league-staging` (https://todai-league-staging.qwg2pfmvzk.workers.dev, D1 `todai-league-staging`) is the development environment. The production Worker holds a finished tournament, so try changes on staging first. Staging differs from production only by the values in `cloudflare.environments.ts` (Worker names, D1, rate-limit namespace).

- Deploy: `pnpm run deploy:staging`.
- Seed (wipes and re-creates tournament data): the seed signs accounts up through the public sign-up API, so open it only for the run. `echo true | node scripts/cf.mjs workers secrets update ALLOW_PUBLIC_SIGNUP --worker todai-league-staging --type secret_text`, then `set -a; . ./.staging-secrets.local; set +a; pnpm db:seed:staging`, then `node scripts/cf.mjs workers secrets delete ALLOW_PUBLIC_SIGNUP --worker todai-league-staging --force`.
- Remote seeds require `SEED_ADMIN_PASSWORD` / `SEED_TEAM_PASSWORD` / `SEED_PARTICIPANT_PASSWORD`, because the URL is public. The staging values are in `.staging-secrets.local` (gitignored). Never print or commit them.

## Design system

The rules live in `src/routes/layout.css` (`@theme`). Storybook (`pnpm storybook`, port 6006) shows the tokens (`src/stories/Foundations.stories.svelte`) and every shared component (`*.stories.svelte` next to it). `src/lib/designRules.test.ts` fails on anything outside the rules.

- **Colour by role, never by palette name.** Use `success` / `warning` / `danger` / `info` / `court-a` / `court-b` (A/B: court sides and the A/B leagues alike), each with five steps: `X` (text), `X-bg`, `X-soft` (badge), `X-border`, `X-solid` (under white text). `bg-amber-100` and the like are rejected; zinc stays as the neutral ramp, with `text-default` / `text-muted-emphasis` / `text-muted-foreground` / `text-muted` for text.
- **Dark mode.** `html[data-theme]` holds the theme the user chose (`ThemeSwitcher` in the menu, saved in localStorage by `src/lib/theme/theme.svelte.ts`, put back before paint by the script in `app.html`); without it the device setting decides. The `dark` variant in `layout.css` covers both. Dark redefines the tokens, so screens need no `dark:` classes: the zinc ramp flips (zinc-N means distance from the page, so `bg-zinc-50` stays the step nearest the page and `bg-zinc-950 text-zinc-50` stays the strongest fill), and the role colours get lighter text and backgrounds mixed into the surface. Use `bg-surface` for cards, headers and inputs, never `bg-white`; `text-white` only on an `X-solid` fill. `designRules.test.ts` rejects white and black surfaces. Storybook's toolbar switches the theme.
- **Status colours come from `statusTone`** (`#lib/utils/statusTone.ts`): every tie, rubber, match and lineup status maps to one of six tones (upcoming, waiting, attention, live, done, danger). Use `StatusBadge`, `statusBadgeProps`, `statusTextClass` or `statusDotClass`; do not map statuses to colours on a screen. Status names come from `tieStatusLabel` and the other label functions.
- **Type and radius.** `text-2xs` (11px) is the smallest size; no `text-[10px]`. Two weights only, `font-normal` (400) and `font-bold` (700): the theme defines no others and only those two font files load. Radius is `rounded-container` (cards, dialogs), `rounded-element` (rows, inputs, buttons), `rounded-control` (small buttons, options) or `rounded-full`.
- **Components** (`src/lib/components/ui/`): `AppButton` (`buttonStyles`), `Badge` (`tone`, `variant`), `Notice` for messages that stay on the page (toasts for one-off results), `LinkCard` for a card row that links to another screen, `Card`, `EmptyState`, `AppDialog` (every dialog's frame: title, size, trigger, footer), `ConfirmDialog` (built on it), `Skeleton` (loading shapes; put `role="status" aria-label="読み込み中"` on the area), `PhraseText` (Japanese that wraps only between phrases, via BudouX; `PageHeader`, `EmptyState` and `AppDialog` already use it for their strings). `ScrollRegion` wraps anything that scrolls sideways (tables), so it has a name and keyboard users can scroll it. Tables keep plain `<table>` markup and take their classes from `tableStyles` / `tableHeadCell` / `tableCell` (`tableStyles.ts`); a narrow numbers-only column is `compact`. Use these before writing classes by hand. Form controls are native elements with styles on top: `AppSelect` (`<select>`, the phone's own picker), `AppCheckbox` (`<input type="checkbox">`), `CollapsibleSection` (`<details>`), `AppButton` (`<button>` or `<a>`). bits-ui is kept where the browser has nothing compact or where focus handling is easy to get wrong: `AppMultipleSelect` (a dropdown that stays small however many items it has), `AppDialog`, `AppTabs` and the tooltip in `IconMeta`.
- `cn()` and `tv()` (`#lib/utils/tv.ts`) share `twMergeConfig`; add a new theme step there too, or tailwind-merge will not let classes override it.
- **Stories.** Write stories in Svelte CSF (`defineMeta` from `@storybook/sveltekit`; SB 11 has it built in, so no `@storybook/addon-svelte-csf`). Pass args to the component one by one rather than spreading them, or svelte-check reports a union too complex to represent. The `storybook` Vitest project renders every story and runs axe on it (`a11y: { test: 'error' }`); a contrast failure there means a token step is too light. Describe a component with `<!-- @component … -->` and its props with JSDoc; both show on the autodocs page. Give a story a viewport with `globals: { viewport: { value: 'iphoneSe' } }` (`iphoneSe`, `iphone`, `pc` in `.storybook/preview.ts`); the sidebar order is `storySorts` in `.storybook/main.ts` (SB 11 moved it there). Check behaviour with a `play` function (`storybook/test`); dialogs render in a portal, so find them with `screen`. `src/stories/Guide.mdx` is the entry page; MDX here has no GFM tables. A story cannot render a component that imports a `.remote.ts` file: `pnpm storybook:build` fails with a missing export, although `pnpm storybook` and the story tests pass. Run `pnpm storybook:build` after adding a story. Screen parts get stories under `Screens/…`, next to the component, with sample data from `src/stories/fixtures/` (`match.ts` plays rallies through the real `applyScoreEvent`, so service and scoresheets are true to the app). The axe check in those stories is what keeps text contrast honest: use `text-muted` or darker for text, not `text-zinc-300/400`.
- Keyboard focus shows a blue outline (`--color-focus`) on every interactive element; do not remove it with `outline-none` on buttons or links.
- **Motion.** Endless animations take `motion-safe:` (`motion-safe:animate-spin`, `motion-safe:animate-pulse`), so they stop when the phone asks for reduced motion; a transition that moves something takes `motion-reduce:transition-none`, and a Svelte transition takes `duration: prefersReducedMotion.current ? 0 : …` (`svelte/motion`). Name what a transition animates (`transition-colors`, `transition-transform`); never `transition-all`. To show that a value changed, attach `popOnChange(value)` or `flashOnChange(value)` (`#lib/attachments/changeFeedback.ts`); they stay still on first render, and the pop respects reduced motion. The live tie detail throws confetti (`confettiOnWin`, `#lib/attachments/confetti.ts`, canvas-confetti loaded on first use, without a Worker because the CSP forbids blob workers) from the winning side when a rubber ends and when the third win decides the tie; never on first render or an undo, and not under reduced motion. `designRules.test.ts` rejects bare `animate-*` and `transition-all`.
- Tappable elements have `touch-action: manipulation` (base layer in `layout.css`), so quick repeated taps (undo, tabs) never zoom the page; pinch zoom still works. The referee's +1 is a `LongPressButton`, which sets `touch-none`.

## Tailwind v4

Uses `@tailwindcss/vite` (Tailwind CSS v4). No `tailwind.config.js` — configure directly in CSS with `@theme` and `@import "tailwindcss"`.
