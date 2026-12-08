# `@lockerstack/server` design

## Intent

Phase 2 of the roadmap (`docs/design.md` §14: "Server SDK, stores,
`adapter-direct`, contract tests"). This package is the thin,
opinionated server-side glue that an app developer actually imports:
it drives `@lockerstack/core`'s `SessionMachine` against a
`DigiLockerAdapter` (already built: `adapter-mock`, `adapter-simulator`;
`adapter-direct` comes later) and a pluggable session store, and exposes
three calls plus a Hono route wrapper. The goal this round is something
concrete enough that a developer can wire it into a real Hono app in a
few lines and judge whether the shape is actually useful — not an
abstract, framework-agnostic core with adapters bolted on later. If the
shape turns out wrong once someone uses it, we change it; that's cheaper
than guessing right in the abstract now.

## Goals

- `createSession()`, `handleCallback()` (Hono-shaped: reads a `Context`,
  returns a `Response`), `fetchDocuments()` as the only three calls a
  caller needs.
- A `SessionStore` interface + `createMemoryStore()` as the only
  implementation this round (`store-memory`, folded into this package
  rather than split out yet — splitting a one-file `Map` wrapper into
  its own package before a second store exists is premature).
- Every PKCE/state generation and verification stays inside `server`,
  using `core`'s `pkce.ts` — the caller never sees a verifier or
  `code_challenge`.
- Session TTL / expiry enforced via `core`'s injected `Clock`, same
  pattern as `state-machine.ts`.
- Typed errors from `core`'s taxonomy propagate; `handleCallback` turns
  them into a documented, stable set of redirect/response shapes instead
  of leaking adapter internals.

## Non-goals (this round)

- `adapter-direct` (live DigiLocker) — separate package, separate plan.
- `store-redis` / `store-sql` — separate packages once a second store is
  actually needed.
- Express or Next.js route wrappers — Hono only; the repo has already
  standardized on Hono (`simulator`, `demo-web`). The design doc's §8.3
  Express sketch is illustrative, not a commitment.
- Framework-agnostic core logic for `handleCallback` — deferred. See
  Approaches below.
- Contract tests comparing `adapter-mock` vs `adapter-simulator` against
  `server` — valuable, but a follow-on package-level task once `server`
  itself is stable, not a blocker for this one.

## Anti-goals

- Don't let `server` reach for globals (`Date.now()`, `fetch`,
  `console.log`) — clock/adapter/store/logger stay constructor args,
  per CLAUDE.md "everything injectable".
- Don't add caching/persistence beyond the configured store.
- Don't let `handleCallback` return anything other than a `Response` —
  no partial "you finish the HTTP response yourself" contract that
  would make every caller re-derive redirect logic.

## Constraints

- TypeScript strict/ESM, extends `tsconfig.base.json`.
- Vitest, meaningful coverage (not held to `core`'s ≥90% bar per
  CLAUDE.md, but the session lifecycle and error-mapping paths need
  real coverage since this is the integration point for every app).
- Biome clean, Conventional Commit messages, one changeset.
- Depends on `@lockerstack/core` (workspace) and `hono` (already a repo
  dependency via `simulator`/`demo-web`).

## Approaches considered

1. **Framework-agnostic core + thin per-framework wrapper.** `handleCallback`'s
   core logic takes a parsed query object and returns a plain discriminated
   result (`{ outcome: 'success' | 'denied' | ...; session }`); a
   separate `honoCallback()` wrapper turns that into a `Response`.
   Pro: reusable if we add Express/Next later, matches the design doc's
   `dl.expressCallback({ onSuccess, onDenied })` sketch literally.
   Con: two layers to design and test for a framework nobody's asked
   for yet; the only two apps in this repo (`simulator`, `demo-web`)
   are both Hono. Speculative generality for a requirement that doesn't
   exist.

2. **Hono-coupled, direct.** `handleCallback(c: Context): Promise<Response>`
   does the state/PKCE verification, token exchange, and decides the
   redirect/response itself. `createSession`/`fetchDocuments` stay
   framework-independent (they're plain async functions returning data,
   not HTTP handlers) since they don't sit on the callback's query-parsing
   problem.
   Pro: one layer, ships faster, is exactly what the repo's existing
   apps need, and gives real signal on whether the shape is useful
   before generalizing.
   Con: adding a second framework later means extracting the
   Hono-independent core out of `handleCallback` — a refactor, not a
   rewrite, since the query-parsing and response-building are already
   the only Hono-specific lines.

**Picked: 2 (Hono-coupled, direct)** — per your call: build something
concrete, see if it's actually useful, generalize later if a second
framework shows up. This matches the rest of the repo (`simulator`,
`demo-web` are both Hono-only, no abstraction layer).

## API sketch

```ts
import { createLockerStackServer, createMemoryStore } from '@lockerstack/server';
import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';

const dl = createLockerStackServer({
  adapter: createSimulatorAdapter({ baseUrl: simulatorUrl }),
  store: createMemoryStore(),
  redirectUri: 'https://app.example.com/dl/callback',
  sessionTtlSeconds: 600,
  clock, // optional, defaults to systemClock
});

app.post('/dl/session', async (c) => {
  const session = await dl.createSession({
    purpose: 'Account verification',
    serviceName: 'Acme Onboarding',
  });
  return c.json({ sessionId: session.id, authorizeUrl: session.authorizeUrl });
});

app.get('/dl/callback', (c) => dl.handleCallback(c));
// handleCallback reads ?code&state&error from c.req.query(), verifies
// state against the stored session, exchanges the code, advances the
// SessionMachine, and redirects to a caller-configured
// successRedirect(session) / errorRedirect(session, error) — both
// plain `(session) => string` config functions, not inline handlers,
// so callers don't re-derive URL-building logic.

app.get('/dl/session/:id/documents', async (c) => {
  const docs = await dl.fetchDocuments(c.req.param('id'));
  return c.json(docs);
});
```

`SessionStore` interface:

```ts
export interface SessionStore {
  get(id: string): Promise<StoredSession | undefined>;
  set(id: string, session: StoredSession): Promise<void>;
  delete(id: string): Promise<void>;
}
```

`StoredSession` holds: `id`, `state` (SessionState from core),
`oauthState`, `codeVerifier`, `createdAt`, `accessToken?`,
`refreshToken?`, `purpose`, `serviceName`. Never the codeVerifier in any
response — it's store-internal only.

## Error handling

`handleCallback` catches the typed errors it can expect
(`StateMismatch`, `CallbackReplayed`, `AuthorizationDenied`,
`AuthorizationCancelled`, `TokenInvalid`, `SessionExpired`,
`UpstreamUnavailable`) and redirects to `config.errorRedirect(session,
error)`; anything else propagates (a genuine bug, not a modeled
failure mode) rather than being silently swallowed.

## Resolved mechanics (settled by the builder, per the check below)

1. **Session state is not a live `SessionMachine` instance.** `server`
   calls the pure `transition(session.state, event)` function from
   `core` directly against `StoredSession.state` on every load/save —
   no `core` change needed, no replay-from-`CREATED` dance.

2. **The session id doubles as the OAuth `state`.** `createSession`
   generates one `generateState()`-strength random id and uses it both
   as the store key and as the `state` query param. No second store
   index, no cookie. `createSession` also fires the `AUTHORIZE` event
   immediately (session is already "authorizing" once the URL exists).

3. **`clientId` is a required config field**, added to the sketch above.

4. **`errorRedirect` signature is `(session: StoredSession | undefined,
   error: LockerStackError) => string`** — `undefined` covers unknown/
   missing `state`. Both `successRedirect` and `errorRedirect` are
   required config (no silent default landing page).

5. **`CallbackReplayed` is detected by `server`, before calling
   `transition()`**: if the looked-up session's `state !== 'AUTHORIZING'`
   when a callback arrives, that's a replay — raise `CallbackReplayed`
   and route through `errorRedirect`, rather than letting `core`'s
   `transition()` throw a generic `ConfigurationError`.

6. **`fetchDocuments` is cached in the store, not re-fetched.**
   `handleCallback` only drives the token exchange (`TOKEN_EXCHANGE_SUCCESS`
   → `TOKEN_EXCHANGED`). A separate `fetchDocuments(id)` call does
   `getUser` + `listIssued`, fires `DOCUMENTS_FETCHED` once, and stores
   the result (`user`, `documents` — new `StoredSession` fields); a
   second call returns the cached result instead of re-fetching or
   re-transitioning (storing inside the *configured* store is exactly
   what "no persistence by default" allows — it's not a hidden cache).
   An unknown/missing session id throws `SessionExpired` (we treat
   "not in the store" and "expired" as the same caller-visible outcome).

7. **`?error=` mapping lives in `server`**, not the adapter: `error ===
   'access_denied'` → `AuthorizationDenied`; any other non-empty `error`
   value → `AuthorizationCancelled` (conservative default — matches the
   `denied`/`cancelled` scenario names already used by `simulator` and
   `demo-web`). `docs/open-questions.md`'s synthetic `user_cancelled`
   code question stays open; this mapping doesn't depend on it.

8. **Tokens are stored in plain form inside the configured `SessionStore`**
   — that's what the store is for; CLAUDE.md's token-redaction default
   applies to *logs*, not storage. An optional `logger` is added to
   config (no-op by default); if provided, `server` redacts
   `accessToken`/`refreshToken`/`codeVerifier` before any log call.
   Store eviction/cleanup of terminal sessions is out of scope this
   round (non-goal) — `createMemoryStore()` just accumulates for the
   process lifetime, acceptable for a first package.

## Test matrix

Happy path, denied, cancelled, state mismatch (wrong/missing `state`),
replay (second callback on an already-non-`AUTHORIZING` session),
expiry (TTL elapsed before callback), token-exchange failure
(`TokenInvalid`/`UpstreamUnavailable` from the adapter),
`fetchDocuments` before `TOKEN_EXCHANGED` (should fail), `fetchDocuments`
called twice (second call returns cached result, doesn't re-fetch) —
all run against `adapter-mock`'s scenario support.
