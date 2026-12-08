# `@lockerstack/testkit` + CI Action design

## Intent

Phase 3 of the roadmap (`docs/design.md` §14: "TestKit, remaining
scenarios, GitHub Action" — done when "Zero-secret CI run of the full
journey"). This gives a developer using LockerStack a one-import way to
drive the full session lifecycle against `simulator`/`adapter-mock` in
their own tests, plus a reusable GitHub Action that proves the whole
thing runs in CI with no real DigiLocker credentials.

## What's actually buildable right now

`docs/design.md` §10's original TestKit sketch (Playwright consent-page
helpers, RN/Maestro E2E helpers) assumes two things that don't exist yet:
a rendered, clickable consent UI in the simulator (today `/authorize` is
a pure redirect driven by a pre-set `scenario`, not an interactive page —
`apps/simulator/src/server.ts:44`), and a React Native SDK (Phase 5,
unbuilt). Building helpers for either now would be guessing at a UI and
an SDK that don't exist. This round scopes TestKit to what's real:
Node/Vitest-level helpers over `simulator`, `adapter-mock`,
`@lockerstack/server`, and `core`'s `Clock`.

## Goals

- `startScenarioSimulator(scenario)` — wraps `simulator`'s existing
  `startSimulator()` + the `POST /__control/scenario` call into one
  function, so a test doesn't hand-roll the control-API fetch.
- `runJourney(server, input)` — drives `createSession` →
  (simulates the browser round-trip by fetching the `authorizeUrl` and
  following its redirect to the simulator's own `/callback`-shaped
  response) → `handleCallback` → `fetchDocuments` against a real
  `@lockerstack/server` instance wired to a real `simulator`, returning
  the final `StoredSession`-shaped result. This is the "drive the whole
  thing in one call" helper the Playwright sketch was trying to give,
  minus a browser.
- Vitest custom matchers: `toBeConsented()`, `toHaveDocument(doctype)`,
  `toBeDenied()`, `toBeCancelled()`, `toBeExpired()` — operate on the
  result `runJourney` returns (a `{ outcome, session, documents? }`
  shape), not on a raw `StoredSession` from `@lockerstack/server` (which
  has no `outcome` field today — see Resolved mechanics).
- A `FakeClock` test double implementing `core`'s `Clock` interface, with
  a `advanceBySeconds(n)` method — for expiry tests that don't need to
  actually wait.
- A GitHub composite Action (`action.yml` at the repo root, published as
  this repo's own reusable action rather than a separate npm package)
  that: checks out the repo, installs deps, builds, boots the simulator
  via the CLI script already shipped in `apps/simulator/bin/simulator.js`,
  runs a scripted zero-secret journey script, and fails the job if the
  journey doesn't reach `DOCUMENTS_READY`. This directly satisfies the
  Phase 3 done-criterion.

## Non-goals (this round)

- Playwright/browser consent-page helpers — no consent UI exists to
  drive. Revisit once/if the simulator grows one.
- Maestro/React Native E2E helpers — no RN SDK exists (Phase 5).
- A request inspector (asserting PKCE/state/HMAC happened over the
  wire) — `adapter-simulator`/`adapter-direct` already enforce these
  server-side; a client-side inspector duplicating that check is a
  separate, lower-value piece of work, not a smaller version of this
  one.
- Publishing the GitHub Action to the Marketplace as
  `<handle>/lockerstack-testkit@v1` — it ships as this repo's own
  `./action.yml`, usable via `uses: ./` from a workflow in *this* repo
  (or `uses: <owner>/lockerstack@<ref>` once pushed) — Marketplace
  listing is a release-process decision for whoever owns the repo, not
  a code change this round.
- `lockerstack doctor`/`init`/`simulate` CLI (§11) — separate Phase 4
  item, not scoped here even though "remaining scenarios" is adjacent.

## Resolved mechanics

1. **`runJourney`'s exact signature and inputs**:
   `runJourney(config: LockerStackServerConfig, server: LockerStackServer, input: { purpose: string; serviceName: string; beforeCallback?: () => void | Promise<void> }): Promise<JourneyResult>`.
   `config` is passed alongside `server` specifically so `runJourney` can
   read `config.store.get(sessionId)` after the callback — `server`
   itself exposes `createSession`/`handleCallback`/`fetchDocuments` but
   no way to read a session back, and `SessionStore` is already a public
   export of `@lockerstack/server`, so this needs no change to that
   package. `runJourney` builds its own tiny in-process Hono app wrapping
   `server.handleCallback` for the callback step (see mechanic 5) — the
   caller never constructs a Hono app themselves.

2. **`JourneyResult` shape** (fixing the Goals/mechanic-2 inconsistency
   in the original draft): `{ outcome: 'ready' | 'denied' | 'cancelled' |
   'expired' | 'failed'; sessionId: string; documents?: IssuedDocument[] }`.
   `outcome` is read from `config.store.get(sessionId)!.state` *after*
   the callback resolves and, on the `TOKEN_EXCHANGED` path, after
   `fetchDocuments` is attempted — never parsed from a redirect URL or
   query string, since that would couple the result to whatever
   `successRedirect`/`errorRedirect` the caller's config happens to use.
   Mapping: `DOCUMENTS_READY` → `'ready'` (with `documents` populated);
   `DENIED` → `'denied'`; `CANCELLED` → `'cancelled'`; `EXPIRED` →
   `'expired'`; `FAILED`, or `fetchDocuments` throwing on a
   `TOKEN_EXCHANGED` session → `'failed'`. `runJourney` never rejects for
   a recognized outcome — only an unrecognized final state (a plan/code
   bug, not a modeled journey outcome) propagates as a thrown error.

3. **The simulator's `token_expired` scenario maps to `'failed'`, not
   `'expired'`** — it's a post-exchange 401 from `/user`/`/files/issued`
   (`fetchDocuments` throwing on an already-`TOKEN_EXCHANGED` session),
   not a session-TTL expiry; per mechanic 2's mapping, that's `'failed'`.
   A genuine `'expired'` result comes from the session's TTL, driven by
   `input.beforeCallback` (mechanic 1): a test passes a `FakeClock` as
   `config.clock`, sets a short `sessionTtlSeconds`, and advances the
   clock inside `beforeCallback` (called after `createSession`, before
   `runJourney` fetches the authorize URL) so the callback arrives after
   the TTL — `handleCallback`'s existing TTL check (already built in
   `@lockerstack/server`) does the rest.

4. **Matchers operate on `JourneyResult`, not on a raw `StoredSession`**
   — `toBeConsented()`/`toHaveDocument(doctype)` check
   `outcome === 'ready'` and `documents`; `toBeDenied()`/
   `toBeCancelled()`/`toBeExpired()` check `outcome` directly. This keeps
   the matcher contract stable even if `@lockerstack/server`'s internal
   `StoredSession` shape changes later.

5. **`runJourney`'s HTTP mechanics**: fetch the real `authorizeUrl` (a
   real network call to the real, running `simulator` — it must be a
   real port since `adapter-simulator`'s `buildAuthorizationUrl` returns
   a URL pointing at the simulator's actual `baseUrl`) with
   `redirect: 'manual'`, read its `Location` header, and feed that
   location into the caller-local Hono app's `request()` method
   **in-process** (no second real socket) — exactly the pattern
   `packages/server/src/handle-callback.test.ts`'s own `appFor(config).request(...)`
   already uses, not `demo-web`'s real-socket pattern (which was the
   wrong comparison in the original draft — `demo-web` runs its own
   server on a real port because *it* is the thing being tested
   end-to-end; here, the callback handler is `runJourney`'s own
   in-process detail, not the subject under test).

6. **`FakeClock.advanceBySeconds(n)` mutates its own internal time**,
   returned by `now()` — a plain object implementing `Clock`
   (`{ now(): Date }`), not a wrapper around any real timer, so advancing
   it never actually waits. Same pattern `core`'s own `clock.test.ts`
   already exercises; `testkit` packages it as a reusable double.

7. **`startScenarioSimulator(scenario, options?)`** boots a real
   `simulator` (via its own `startSimulator()`), calls
   `POST /__control/reset` then `POST /__control/scenario` to land on a
   clean, known scenario, and returns
   `{ url, scenario, close(): Promise<void> }`. Accepts an optional
   `port`. A separate `setScenario(handle, scenario)` function switches
   scenario mid-test without re-booting — kept separate from the handle
   object itself so the handle stays a plain data shape, matching
   `simulator`'s own `SimulatorHandle`.

8. **The GitHub Action boots the simulator via its already-shipped CLI**
   (`apps/simulator/bin/simulator.js`), not by having the journey script
   boot it — `action.yml` runs `pnpm install && pnpm build`, starts the
   CLI in the background with a fixed `PORT` (e.g. `4000`), polls
   `http://localhost:4000/__control/scenario` (via `curl --retry`) until
   it answers, runs `node action/run-journey.mjs` (repo-root script, not
   inside `packages/testkit` — it's a CI script, not a published
   artifact, and imports the already-built workspace packages by name
   since the Action already ran `pnpm build` in the same checkout), then
   kills the background simulator process in an `if: always()` cleanup
   step. `run-journey.mjs` wires a real `@lockerstack/server` to a real
   `adapter-simulator` (pointed at `http://localhost:4000`) and
   `createMemoryStore()`, calls `runJourney` with `scenario: 'success'`,
   and exits non-zero if `outcome !== 'ready'`.

9. **This repo's own `.github/workflows/ci.yml` gains a job using the
   new action** (`uses: ./`) — this is what actually demonstrates the
   Phase 3 done-criterion ("zero-secret CI run of the full journey"),
   not just a passing unit-test suite, which already runs in the
   existing `build-test` job.

10. **`vitest` is a peer dependency, not a regular one** — a direct
    dependency risks a second Vitest instance whose `expect.extend`
    wouldn't apply to the consumer's own `expect`. Matchers are exported
    as a plain object (`export const matchers: Record<string,
    MatcherFn>`) for the consumer to call `expect.extend(matchers)`
    themselves — no auto-registering side-effect import, which is the
    standard, least-surprising Vitest custom-matcher pattern.

11. **`simulator` stays a real (non-dev) `workspace:*` dependency of
    `testkit`**, since `startScenarioSimulator`/`runJourney` are public
    runtime helpers, not test-only code. This means, honestly:
    `@lockerstack/testkit` is not yet fully standalone-installable from
    npm outside this monorepo, because `simulator` is `private: true`
    and excluded from changesets (`.changeset/config.json`). Making
    `simulator` a published package is a release-policy decision (what
    this project ships publicly as a product, not an implementation
    detail) and stays out of scope for this round — `testkit` ships with
    a changeset and a documented limitation
    ("`startScenarioSimulator` currently only works inside this
    monorepo; publishing `simulator` separately is tracked as follow-up
    work") rather than silently working around it.

## Constraints

- TypeScript strict/ESM, extends `tsconfig.base.json`.
- Depends on `@lockerstack/core`, `@lockerstack/server`,
  `@lockerstack/adapter-simulator`, and `simulator` (all `workspace:*`);
  `vitest` is a `peerDependency` (per resolved mechanic 10), not a
  regular dependency.
- Biome clean, Conventional Commits, one changeset for `testkit`.
- No real credentials anywhere in the Action — `apps/simulator` is
  already synthetic-only per CLAUDE.md's branding/compliance rules.

## What's left to the builder

- Exact matcher error-message text (Vitest convention: a `pass`/`message`
  pair per matcher) — standard Vitest custom-matcher boilerplate, not a
  design decision.
- Whether `action.yml` uses `runs: using: 'node24'` directly or a
  composite of `run:` steps calling the existing `pnpm`/node scripts —
  composite is simpler given no custom action logic beyond shelling out,
  and matches how `apps/simulator/bin/simulator.js` is already a plain
  Node CLI entrypoint.
