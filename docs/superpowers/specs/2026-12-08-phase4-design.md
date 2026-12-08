# Phase 4: `@lockerstack/react` + `lockerstack` CLI design

## Intent

Phase 4 of the roadmap (`docs/design.md` §14: "React SDK, CLI, demo app" —
done when "Clone → first document < 10 min on a clean machine").

## Scope decisions (made decisively, continuing this session's "one
shot" direction — no further check-ins)

1. **`@lockerstack/react`**: `useDigiLocker()` hook, **redirect mode
   only** this round. Popup mode (§8.4) needs `window.open` + cross-window
   messaging, a second, independent piece of browser-integration work —
   cut for the same reason Playwright helpers were cut from `testkit`:
   it's a smaller *scope*, not a smaller version of this one. React
   Native is explicitly Phase 5 in the roadmap and stays untouched.

2. **The hook's session-return contract**: `docs/design.md` §8.3's own
   sketch has `onSuccess: (session) => res.redirect('/done?sid=' +
   session.id)` — i.e. the app's `successRedirect`/`errorRedirect`
   (already built into `@lockerstack/server`) send the browser back to
   a page in the SPA with the session id in the query string. The hook
   formalizes this: on mount, it reads `sid` (success) or `error` (on
   the error path) from `window.location.search`. If `sid` is present,
   it fetches `GET {sessionEndpoint}/{sid}/documents` (the exact route
   `docs/design.md` §8.3 sketches and `demo-web` already implements by
   hand) and moves to `ready` on success. If `error` is present, it
   maps a handful of `LockerStackError` codes to the hook's own status
   (`authorization_denied`→`denied`, `authorization_cancelled`→
   `cancelled`, `session_expired`→`expired`, anything else→`failed`) —
   this list is deliberately small and documented as covering the
   common path, not the whole taxonomy.

3. **`status` enum** is exactly `docs/design.md` §8.4's:
   `'idle' | 'authorizing' | 'processing' | 'ready' | 'denied' |
   'cancelled' | 'expired' | 'failed'`.

4. **The "demo app" roadmap item is delivered as `lockerstack init`'s
   scaffolded output**, not a separate demo package. `init` writes a
   small, real, runnable app (a Hono server wiring
   `createLockerStackServer` + `createMemoryStore` +
   `createSimulatorAdapter`, plus one static HTML page that loads
   `@lockerstack/react`'s hook via an ESM `<script type="module">`
   import map — no bundler, no Next.js, no new build-tooling decision
   for this repo) into the current directory. This is a legitimate
   reading of §12 ("Demo Application... running fully on the
   simulator") rather than a cut corner: building a second,
   parallel demo package would duplicate `demo-web` almost entirely,
   while `init`'s whole job is "give someone a working demo to start
   from" — the roadmap's two Phase-4 line items turn out to be the same
   deliverable once `@lockerstack/react` exists. A real Next.js demo is
   left as future work if someone wants App Router specifically; this
   round proves the hook works in a real browser against a real
   simulator with zero extra tooling.

5. **`doctor`** validates what's actually checkable without live
   credentials: redirect URI is a well-formed absolute URL
   (`new URL()` doesn't throw and `protocol` is `http`/`https`);
   `CLIENT_ID`/`CLIENT_SECRET` env vars are present (when checking
   against `adapter-direct`) or a `--simulator-url` is reachable (when
   checking against the simulator); the configured base URL actually
   responds. **Clock-skew and spec-version checks are cut** — there's
   no live DigiLocker to compare clock or spec version against (same
   "unverified" limitation `adapter-direct` already carries), and
   faking a check against nothing would be worse than not having it.

6. **`simulate`** is a thin wrapper: starts the simulator (reusing
   `simulator`'s own `startSimulator`) and, if `--scenario` is passed,
   sets it via the control API before printing the URL and staying
   alive until Ctrl-C — this is CLI sugar over
   `apps/simulator/bin/simulator.js` plus the one thing that bin script
   doesn't do (set an initial scenario), not a reimplementation.

## Non-goals

- Popup auth mode, React Native, a bundler/Next.js demo, clock-skew/
  spec-version doctor checks (all above).
- `lockerstack doctor`/`init` checking a live, real DigiLocker
  connection — `adapter-direct` itself is still unverified; `doctor`
  can only check shape and reachability, not correctness against the
  real service.

## Constraints

- `@lockerstack/react` depends on `react` as a `peerDependency` (same
  reasoning as `testkit`'s `vitest` peer dependency — never bundle a
  second copy of a consumer's own framework). Tested with
  `@testing-library/react` + `happy-dom` (lighter than `jsdom`, no new
  heavy dependency).
- `lockerstack` CLI is a published, bin-having package like `simulator`
  and `demo-web`'s own `bin/` scripts, built with `tsup`, tested with
  Vitest against a real temp directory (`node:fs`/`node:os.tmpdir()`) —
  no mocked filesystem.
- TypeScript strict/ESM throughout; Biome clean; Conventional Commits;
  changesets for `@lockerstack/react` and `lockerstack` (both
  published); `init`'s scaffolded output is not itself a workspace
  package and needs no changeset.
- No real credentials anywhere; the scaffolded demo's consent flow
  runs only against the simulator.

## Resolved mechanics (settled by the builder, per the check below)

1. **The hook's exact HTTP contract.** `start()`: `POST {sessionEndpoint}`
   with body `{ purpose, serviceName }` (the hook's own config, per the
   earlier pin below) → response `{ id: string; authorizeUrl: string }`
   (the app's route is a one-liner calling `server.createSession(input)`
   and returning it as JSON) → `window.location.href = authorizeUrl`.
   On return: the hook reads `sid`/`error` from `window.location.search`
   on mount (see mechanic 7). If `sid`: `GET
   {sessionEndpoint}/{sid}/documents` → response `{ user, documents }`
   (the app's route is `server.fetchDocuments(sid)` returned as JSON,
   exactly `docs/design.md` §8.3's sketch) → hook's `documents` field is
   that response's `documents` array. `user` is read by the route but not
   exposed on the hook this round (the design doc's own sketch only has
   `documents`) — a documented, cheap-to-lift-later limitation, not an
   oversight.

2. **`simulator` stays a real `workspace:*` dependency of `lockerstack`**
   (for `simulate`), reusing exactly `@lockerstack/testkit`'s already-
   accepted resolution to the same constraint (`apps/simulator` is
   `private`, excluded from changesets): ship with a changeset and the
   same documented limitation ("`lockerstack simulate` only works inside
   this monorepo until `simulator` is published separately"). Inventing
   a different workaround for an already-solved problem would be
   inconsistent, not more correct.

3. **The scaffolded demo page does not render React in the browser —
   cut entirely.** Serving `@lockerstack/react` and `react` as
   bare-specifier browser ESM without a bundler (resolving
   `react/jsx-runtime`'s subpath exports, nested dependency graphs, no
   JSX transform at request time) is real, under-scoped technical risk
   this round shouldn't absorb just to use the hook in the scaffold. The
   `init`-scaffolded demo page is plain HTML + `fetch`, identical in
   style to `demo-web`'s existing page (`apps/demo-web/src/pages.ts`) —
   it proves the *server* contract (the harder, more valuable half) end
   to end. `@lockerstack/react`'s hook is proven by its own thorough
   unit tests (`@testing-library/react` + `happy-dom`), not by a
   from-scratch rendered demo. A bundled, browser-rendered React demo is
   explicitly future work, not a corner cut silently.

4. **The scaffolded `package.json` pins `@lockerstack/*` at registry
   version ranges** (`^0.1.0`, matching current versions), expecting a
   real `pnpm install`/`npm install` after scaffolding — this is the
   "stand on your own" story `init` exists for. Tests check the written
   file *contents*, not a full install-and-run (slow, network-dependent,
   and every other package's tests already avoid live-network
   dependencies) — the same "spec-conformant, unverified [end-to-end]"
   posture already used for `adapter-direct`.

5. **`doctor` reads inputs from `process.env`** (`LOCKERSTACK_REDIRECT_URI`,
   `LOCKERSTACK_BASE_URL`, `LOCKERSTACK_CLIENT_ID`,
   `LOCKERSTACK_CLIENT_SECRET`) — no bundled `.env` parsing (keeps the
   CLI dependency-free; a user who wants `.env` loading runs `doctor`
   through `dotenv`/`node --env-file` themselves). The reachability
   check is a plain `fetch(baseUrl)` (GET, no path, short timeout) and
   treats *any* response — even a 404 — as "reachable": neither the
   simulator's root route nor the real DigiLocker host is documented to
   return 2xx, and a no-op `GET /` can't mutate simulator state the way
   posting to `/__control/scenario` as a health check would.

6. **The error query contract**: the scaffold's `errorRedirect` encodes
   `?error={error.code}` (the plain `LockerStackError.code` string —
   `authorization_denied`, etc.), matching the `error` field name in the
   hook's own return shape. The hook's `error` field is a plain
   `{ code: string; description?: string }` object, not a reconstructed
   `LockerStackError` instance (a query string can't carry a class) and
   not a bare string (callers want a stable `.code` to switch on).

7. **State-transition detail**: `idle` → `start()` sets `authorizing`
   immediately, before the `POST`/redirect. On every mount, the hook
   checks `window.location.search` once: `sid` present → `processing`,
   then the documents fetch (→ `ready` + `documents`, or → `failed` +
   `error` on a non-2xx); `error` present → mapped per mechanic 6's
   table. Either branch finishes with
   `history.replaceState(null, '', window.location.pathname)` to strip
   the query string, so a page reload doesn't silently re-fetch
   documents or reprocess a stale error.

8. **CLI flag surface**: `simulate --scenario <name>` validates against
   `simulator`'s own exported `SimulatorScenario` union before calling
   the control API (unknown values fail with a clear CLI error, not a
   silent pass-through). `init [--dir <path>] [--force]` — single fixed
   template (no variants this round), writes to `--dir` (default cwd),
   and refuses to overwrite existing files unless `--force` is passed —
   standard scaffolding-tool convention.

## What's left to the builder

- Hook-level config vs. per-call `start()` options: pinned to hook-level
  (`useDigiLocker({ sessionEndpoint, purpose, serviceName })`), `start()`
  takes no arguments — matches `demo-web`'s single-purpose-per-page
  pattern and keeps the call site trivial.
- Exact scaffolded file list/contents for `init` — guided by mirroring
  `demo-web`'s own `server.ts`/`pages.ts` structure, trimmed to the
  minimum that runs, with `SIMULATOR_URL` read from env (the scaffold
  never boots its own simulator — see mechanic 2's scope).
- Exact `doctor` output format (plain text lines, one check per line,
  non-zero exit on any failure) — standard CLI convention, not a design
  choice.
