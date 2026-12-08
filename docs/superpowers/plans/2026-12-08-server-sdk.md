# `@lockerstack/server` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@lockerstack/server`, a Hono-coupled server SDK that drives `@lockerstack/core`'s `transition()` state machine against a `DigiLockerAdapter` and a pluggable `SessionStore`, exposing `createSession()`, `handleCallback(c)`, and `fetchDocuments(id)`.

**Architecture:** One factory, `createLockerStackServer(config)`, returns the three calls closed over `config`. `StoredSession` (plain data, no class) is the only state; `server` never instantiates a `SessionMachine`, it calls the pure `transition()` function from `core` directly and persists the result via the injected `SessionStore`. `createMemoryStore()` ships in this same package (no split-out `store-memory` package yet — see design doc non-goals).

**Tech Stack:** TypeScript strict/ESM, Hono (`c: Context` in, `Response` out for `handleCallback`), Vitest, tsup, Biome. Depends on `@lockerstack/core` (workspace) and `hono`.

**Spec:** `docs/superpowers/specs/2026-12-08-server-sdk-design.md`

## Global Constraints

- TypeScript strict mode, ESM-only, extends `tsconfig.base.json`; don't loosen `strict`/`noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`.
- Clock/adapter/store/logger are constructor args on `createLockerStackServer`'s config — never reached for globally.
- No persistence beyond the configured `SessionStore`; `createMemoryStore()` is a plain in-process `Map`, no eviction this round.
- Every error raised or propagated is a typed `LockerStackError` subclass from `@lockerstack/core` — no ad hoc `Error`/strings.
- PKCE is always S256; the caller never sees a code verifier or challenge.
- Tokens (`accessToken`, `refreshToken`, `codeVerifier`) are redacted before any `logger` call, if a logger is configured; logger defaults to a no-op.
- Biome clean, Conventional Commit messages (`feat:`/`fix:`/`test:`/etc.), one changeset for this package at the end.
- Session id doubles as the OAuth `state` value (both are `generateState()`-strength random strings — same value, not two).

## Review Focus

- **Second callback on an already-non-`AUTHORIZING` session** (replay: user double-clicks back/forward, or an attacker replays a captured callback URL) — must raise `CallbackReplayed` and redirect via `errorRedirect`, not silently re-process or throw `ConfigurationError` from `transition()`. Covered in Task 3.
- **`fetchDocuments` called twice for the same session** — must return the cached `documents`/`user` from the store on the second call, not re-fetch from the adapter or re-fire `DOCUMENTS_FETCHED` (which would throw, since `DOCUMENTS_READY` is terminal). Covered in Task 4.
- **Callback arrives after the session's TTL has elapsed** (slow user, clock skew) — must raise `SessionExpired` via `errorRedirect`, not attempt a token exchange against a possibly-expired upstream consent. Covered in Task 3.
- **`?error=` present with a value other than `access_denied`** (e.g., DigiLocker's own cancellation signal, or an unrecognized code) — must map to `AuthorizationCancelled`, not propagate the raw string or throw unhandled. Covered in Task 3.
- **`fetchDocuments(id)` called with an id the store has never seen** (typo, stale link, or a session the store already evicted) — must raise `SessionExpired` (per design doc §Resolved mechanics 6), not throw a generic error or return `undefined`/empty silently. Covered in Task 4.

---

## Task 1: Package scaffolding + `SessionStore` + `createMemoryStore`

**Files:**
- Create: `packages/server/package.json`
- Create: `packages/server/tsconfig.json`
- Create: `packages/server/src/store.ts`
- Create: `packages/server/src/store.test.ts`
- Create: `packages/server/src/index.ts`
- Create: `packages/server/src/index.test.ts`
- Modify: `turbo.json` (if it lists packages explicitly; otherwise no change needed — check first)

**Interfaces:**
- Produces: `export interface StoredSession { id: string; state: SessionState; purpose: string; serviceName: string; redirectUri: string; codeVerifier: string; createdAt: number; accessToken?: string; refreshToken?: string; user?: DigiLockerUser; documents?: IssuedDocument[]; }` (types from `@lockerstack/core`)
- Produces: `export interface SessionStore { get(id: string): Promise<StoredSession | undefined>; set(id: string, session: StoredSession): Promise<void>; delete(id: string): Promise<void>; }`
- Produces: `export function createMemoryStore(): SessionStore`

- [ ] **Step 1: Scaffold `package.json`, `tsconfig.json`** following `packages/adapter-simulator/package.json` and `packages/adapter-simulator/tsconfig.json` exactly (name `@lockerstack/server`, description "Session, callback and document-fetch SDK driving @lockerstack/core's state machine against a DigiLockerAdapter and a pluggable store.", dependencies `@lockerstack/core: workspace:*` and `hono: ^4.13.23` — match the version already pinned in `apps/simulator/package.json`; devDependencies `@types/node`, `@vitest/coverage-v8`, `adapter-mock: workspace:*` for tests, `tsup`, `typescript`, `vitest` at the same versions used elsewhere in the repo). Same `build`/`test`/`test:coverage`/`lint`/`typecheck` scripts.

- [ ] **Step 2: Write the failing test for `createMemoryStore`** in `packages/server/src/store.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './store.js';
import type { StoredSession } from './store.js';

function makeSession(overrides: Partial<StoredSession> = {}): StoredSession {
  return {
    id: 's1',
    state: 'CREATED',
    purpose: 'Account verification',
    serviceName: 'Acme',
    redirectUri: 'https://app.example.com/callback',
    codeVerifier: 'verifier',
    createdAt: 1000,
    ...overrides,
  };
}

describe('createMemoryStore', () => {
  it('returns undefined for an id that was never set', async () => {
    const store = createMemoryStore();
    await expect(store.get('missing')).resolves.toBeUndefined();
  });

  it('round-trips a session through set/get', async () => {
    const store = createMemoryStore();
    const session = makeSession();
    await store.set(session.id, session);
    await expect(store.get('s1')).resolves.toEqual(session);
  });

  it('removes a session on delete', async () => {
    const store = createMemoryStore();
    await store.set('s1', makeSession());
    await store.delete('s1');
    await expect(store.get('s1')).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 3: Run test to verify it fails** — `pnpm --filter @lockerstack/server test`. Expected: FAIL, `createMemoryStore` / `./store.js` not found.

- [ ] **Step 4: Implement `StoredSession`, `SessionStore`, `createMemoryStore()` in `packages/server/src/store.ts`** — `createMemoryStore` backs onto a `Map<string, StoredSession>`; `set` stores the value as-is (caller owns immutability; this package controls all callers of `set`), `get`/`delete` are straight `Map` passthroughs wrapped in `Promise.resolve(...)`.

- [ ] **Step 5: Run test to verify it passes.** Expected: PASS.

- [ ] **Step 6: Create `packages/server/src/index.ts`** re-exporting `./store.js`, and `packages/server/src/index.test.ts`** with one smoke test (`expect(typeof createMemoryStore).toBe('function')`), matching the `index.test.ts` pattern used in every other package.

- [ ] **Step 7: Run `pnpm --filter @lockerstack/server build && pnpm --filter @lockerstack/server typecheck`.** Expected: both succeed.

- [ ] **Step 8: Commit.**

```bash
git add packages/server
git commit -m "feat(server): scaffold package, add SessionStore and createMemoryStore"
```

---

## Task 2: `createSession`

**Files:**
- Create: `packages/server/src/config.ts`
- Create: `packages/server/src/create-session.ts`
- Create: `packages/server/src/create-session.test.ts`
- Modify: `packages/server/src/index.ts` (add exports)

**Interfaces:**
- Consumes: `StoredSession`, `SessionStore` from Task 1 (`./store.js`); `transition`, `SessionState`, `Clock`, `systemClock`, `generateState`, `generateCodeVerifier`, `generateCodeChallenge`, `DigiLockerAdapter` from `@lockerstack/core`.
- Produces: `export interface LockerStackServerConfig { adapter: DigiLockerAdapter; store: SessionStore; clientId: string; redirectUri: string; sessionTtlSeconds: number; clock?: Clock; logger?: (level: 'info' | 'error', message: string, meta?: Record<string, unknown>) => void; }` in `config.ts`.
- Produces: `export interface CreateSessionInput { purpose: string; serviceName: string; }` and `export function createSession(config: LockerStackServerConfig, input: CreateSessionInput): Promise<{ id: string; authorizeUrl: string }>` in `create-session.ts`.
- Produces for later tasks: a shared internal helper `redactForLog(session: StoredSession): Record<string, unknown>` (strips `codeVerifier`, `accessToken`, `refreshToken`) — put it in `config.ts` next to the `logger` type since Tasks 3–4 reuse it; export it unlisted from the package barrel (internal use only — don't add to `index.ts`).

- [ ] **Step 1: Write the failing test** in `packages/server/src/create-session.test.ts`, using `createMockAdapter` from `adapter-mock` (already a devDependency per Task 1) and `createMemoryStore`:

```ts
import { createMockAdapter } from '@lockerstack/adapter-mock';
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './store.js';
import { createSession } from './create-session.js';
import type { LockerStackServerConfig } from './config.js';

function makeConfig(overrides: Partial<LockerStackServerConfig> = {}): LockerStackServerConfig {
  return {
    adapter: createMockAdapter(),
    store: createMemoryStore(),
    clientId: 'client-1',
    redirectUri: 'https://app.example.com/callback',
    sessionTtlSeconds: 600,
    ...overrides,
  };
}

describe('createSession', () => {
  it('returns an id and an authorizeUrl built from the adapter', async () => {
    const config = makeConfig();
    const result = await createSession(config, { purpose: 'Account verification', serviceName: 'Acme' });
    expect(typeof result.id).toBe('string');
    expect(result.id.length).toBeGreaterThan(0);
    expect(result.authorizeUrl).toContain('state=');
  });

  it('stores a session in state AUTHORIZING keyed by the returned id', async () => {
    const config = makeConfig();
    const result = await createSession(config, { purpose: 'Account verification', serviceName: 'Acme' });
    const stored = await config.store.get(result.id);
    expect(stored?.state).toBe('AUTHORIZING');
    expect(stored?.purpose).toBe('Account verification');
  });

  it('uses the session id as the OAuth state value', async () => {
    const config = makeConfig();
    const result = await createSession(config, { purpose: 'Account verification', serviceName: 'Acme' });
    expect(new URL(result.authorizeUrl).searchParams.get('state')).toBe(result.id);
  });
});
```

- [ ] **Step 2: Run test to verify it fails** — `pnpm --filter @lockerstack/server test`. Expected: FAIL, `create-session.js` not found.

- [ ] **Step 3: Implement `LockerStackServerConfig`, `redactForLog` in `packages/server/src/config.ts`.** `redactForLog` returns a shallow copy of the session with `codeVerifier`, `accessToken`, `refreshToken` replaced by the string `'[redacted]'` when present.

- [ ] **Step 4: Implement `createSession` in `packages/server/src/create-session.ts`.** Steps: generate `id = generateState()` (used as both store key and OAuth `state`); generate `codeVerifier = generateCodeVerifier()` and `codeChallenge = generateCodeChallenge(codeVerifier)`; call `config.adapter.buildAuthorizationUrl({ clientId: config.clientId, redirectUri: config.redirectUri, state: id, codeChallenge, purpose: input.purpose, serviceName: input.serviceName })`; build a `StoredSession` with `state: transition('CREATED', { type: 'AUTHORIZE' })` (i.e. `'AUTHORIZING'`), `createdAt: (config.clock ?? systemClock).now().getTime()`, and the rest of the fields from `input`/generated values; `await config.store.set(id, session)`; return `{ id, authorizeUrl: url }`.

- [ ] **Step 5: Run test to verify it passes.** Expected: PASS.

- [ ] **Step 6: Export `createSession`, `CreateSessionInput`, `LockerStackServerConfig` from `packages/server/src/index.ts`.** Do not export `redactForLog`.

- [ ] **Step 7: Run `pnpm --filter @lockerstack/server typecheck`.** Expected: succeeds.

- [ ] **Step 8: Commit.**

```bash
git add packages/server
git commit -m "feat(server): add createSession"
```

---

## Task 3: `handleCallback`

**Files:**
- Create: `packages/server/src/handle-callback.ts`
- Create: `packages/server/src/handle-callback.test.ts`
- Modify: `packages/server/src/config.ts` (add `successRedirect`/`errorRedirect` to `LockerStackServerConfig`)
- Modify: `packages/server/src/index.ts` (add export)

**Interfaces:**
- Consumes: `LockerStackServerConfig`, `redactForLog` from Task 2 (`./config.js`); `StoredSession` from Task 1; `transition`, `verifyCodeChallenge` (not needed directly — adapter does PKCE verification during `exchangeCode`), `AuthorizationDenied`, `AuthorizationCancelled`, `StateMismatch`, `CallbackReplayed`, `SessionExpired`, `TokenInvalid`, `UpstreamUnavailable`, `LockerStackError` from `@lockerstack/core`; a Hono `Context` (`import type { Context } from 'hono'`).
- Produces: `export function handleCallback(config: LockerStackServerConfig, c: Context): Promise<Response>` in `handle-callback.ts`.

**Config addition (edit `config.ts` from Task 2):** add to `LockerStackServerConfig`:
```ts
successRedirect: (session: StoredSession) => string;
errorRedirect: (session: StoredSession | undefined, error: LockerStackError) => string;
```

- [ ] **Step 1: Write the failing tests** in `packages/server/src/handle-callback.test.ts`. Build each test by first calling the real `createSession` against a `createMockAdapter()` so the stored session and the adapter's expected `code`/`state` line up, then constructing a Hono app with one route (`app.get('/callback', (c) => handleCallback(config, c))`) and hitting it with `app.request(...)`:

```ts
import { createMockAdapter } from '@lockerstack/adapter-mock';
import type { StoredSession } from '@lockerstack/core'; // n/a - import LockerStackError from core instead
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './store.js';
import { createSession } from './create-session.js';
import { handleCallback } from './handle-callback.js';
import type { LockerStackServerConfig } from './config.js';

function makeConfig(overrides: Partial<LockerStackServerConfig> = {}): LockerStackServerConfig {
  return {
    adapter: createMockAdapter(),
    store: createMemoryStore(),
    clientId: 'client-1',
    redirectUri: 'https://app.example.com/callback',
    sessionTtlSeconds: 600,
    successRedirect: (session) => `/done?sid=${session.id}`,
    errorRedirect: (_session, error) => `/error?code=${error.code}`,
    ...overrides,
  };
}

function appFor(config: LockerStackServerConfig): Hono {
  const app = new Hono();
  app.get('/callback', (c) => handleCallback(config, c));
  return app;
}

describe('handleCallback', () => {
  it('redirects to successRedirect and stores an access token on a valid callback', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`/done?sid=${id}`);
    const stored = await config.store.get(id);
    expect(stored?.state).toBe('TOKEN_EXCHANGED');
    expect(typeof stored?.accessToken).toBe('string');
  });

  it('maps ?error=access_denied to AuthorizationDenied via errorRedirect', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?error=access_denied&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=authorization_denied');
    expect((await config.store.get(id))?.state).toBe('DENIED');
  });

  it('maps any other non-empty ?error= to AuthorizationCancelled', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?error=something_else&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=authorization_cancelled');
    expect((await config.store.get(id))?.state).toBe('CANCELLED');
  });

  it('redirects with StateMismatch for an unknown state', async () => {
    const config = makeConfig();
    const res = await appFor(config).request('/callback?code=c&state=unknown-id');
    expect(res.headers.get('location')).toBe('/error?code=state_mismatch');
  });

  it('redirects with CallbackReplayed on a second callback for an already-exchanged session', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=callback_replayed');
  });

  it('redirects with SessionExpired when the session TTL has elapsed', async () => {
    const config = makeConfig({ sessionTtlSeconds: 0 });
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=session_expired');
  });

  it('redirects with TokenInvalid when the adapter rejects the exchange', async () => {
    const config = makeConfig({ adapter: createMockAdapter({ scenario: 'token_invalid' }) });
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    const res = await appFor(config).request(`/callback?code=mock-code&state=${id}`);
    expect(res.headers.get('location')).toBe('/error?code=token_invalid');
  });
});
```
(Check `adapter-mock`'s README/`config.ts` for its exact fixed mock `code` value and `token_invalid` scenario name before finalizing this test — use whatever constant it actually exercises if `'mock-code'` isn't it.)

- [ ] **Step 2: Run tests to verify they fail.** Expected: FAIL, `handleCallback` / `./handle-callback.js` not found.

- [ ] **Step 3: Add `successRedirect`/`errorRedirect` to `LockerStackServerConfig` in `config.ts`** per the signatures above.

- [ ] **Step 4: Implement `handleCallback` in `packages/server/src/handle-callback.ts`.** Logic: read `error`, `code`, `state` from `c.req.query(...)`; look up `session = await config.store.get(state ?? '')`. If `error` is present: `const err = error === 'access_denied' ? new AuthorizationDenied(...) : new AuthorizationCancelled(...)`; if `session` exists, update its `state` via `transition(session.state, { type: error === 'access_denied' ? 'CALLBACK_DENIED' : 'CALLBACK_CANCELLED', error: err })` and `store.set`; return `c.redirect(config.errorRedirect(session, err), 302)`. If no `session` found (unknown/missing state): return `c.redirect(config.errorRedirect(undefined, new StateMismatch('unknown or missing state')), 302)`. If `session.state !== 'AUTHORIZING'`: this is a replay — build `new CallbackReplayed('callback received for a session not awaiting one')`, redirect via `errorRedirect(session, err)` (no state mutation — session already past `AUTHORIZING`). If `(config.clock ?? systemClock).now().getTime() - session.createdAt > config.sessionTtlSeconds * 1000`: build `new SessionExpired('session TTL elapsed before callback')`, transition to `EXPIRE`, persist, redirect via `errorRedirect`. Otherwise: call `config.adapter.exchangeCode({ code: code ?? '', state: state ?? '', codeVerifier: session.codeVerifier, redirectUri: session.redirectUri })` in a try/catch; on success, set `session.accessToken`/`session.refreshToken`, `session.state = transition(session.state, { type: 'TOKEN_EXCHANGE_SUCCESS' })`, persist, redirect via `config.successRedirect(session)`; on a thrown `LockerStackError`, set `session.state = transition(session.state, { type: 'TOKEN_EXCHANGE_FAILURE', error: err })`, persist, redirect via `errorRedirect(session, err)`. If `config.logger` is set, log the outcome using `redactForLog(session)` from `./config.js`.

- [ ] **Step 5: Run tests to verify they pass.** Expected: PASS.

- [ ] **Step 6: Export `handleCallback` from `packages/server/src/index.ts`.**

- [ ] **Step 7: Run `pnpm --filter @lockerstack/server typecheck`.** Expected: succeeds.

- [ ] **Step 8: Commit.**

```bash
git add packages/server
git commit -m "feat(server): add handleCallback with full error-path mapping"
```

---

## Task 4: `fetchDocuments`, package exports, changeset

**Files:**
- Create: `packages/server/src/fetch-documents.ts`
- Create: `packages/server/src/fetch-documents.test.ts`
- Modify: `packages/server/src/index.ts` (final export list)
- Create: `.changeset/<auto-generated-name>.md`
- Modify: `README.md` (add `@lockerstack/server` row, flip its status from "planned" to "✅ built")

**Interfaces:**
- Consumes: `LockerStackServerConfig`, `StoredSession` from earlier tasks; `transition`, `SessionExpired`, `ConfigurationError` from `@lockerstack/core`.
- Produces: `export function fetchDocuments(config: LockerStackServerConfig, sessionId: string): Promise<{ user: DigiLockerUser; documents: IssuedDocument[] }>`.

- [ ] **Step 1: Write the failing tests** in `packages/server/src/fetch-documents.test.ts`:

```ts
import { createMockAdapter } from '@lockerstack/adapter-mock';
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './store.js';
import { createSession } from './create-session.js';
import { fetchDocuments } from './fetch-documents.js';
import type { LockerStackServerConfig } from './config.js';
import { Hono } from 'hono';
import { handleCallback } from './handle-callback.js';

function makeConfig(overrides: Partial<LockerStackServerConfig> = {}): LockerStackServerConfig {
  return {
    adapter: createMockAdapter(),
    store: createMemoryStore(),
    clientId: 'client-1',
    redirectUri: 'https://app.example.com/callback',
    sessionTtlSeconds: 600,
    successRedirect: () => '/done',
    errorRedirect: () => '/error',
    ...overrides,
  };
}

async function exchangedSession(config: LockerStackServerConfig): Promise<string> {
  const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
  const app = new Hono();
  app.get('/callback', (c) => handleCallback(config, c));
  await app.request(`/callback?code=mock-code&state=${id}`);
  return id;
}

describe('fetchDocuments', () => {
  it('fetches the user and documents from the adapter and stores them', async () => {
    const config = makeConfig();
    const id = await exchangedSession(config);
    const result = await fetchDocuments(config, id);
    expect(result.user.digilockerid).toBeTruthy();
    expect(result.documents.length).toBeGreaterThan(0);
    expect((await config.store.get(id))?.state).toBe('DOCUMENTS_READY');
  });

  it('returns the cached result on a second call instead of re-fetching', async () => {
    const config = makeConfig();
    const id = await exchangedSession(config);
    const first = await fetchDocuments(config, id);
    const second = await fetchDocuments(config, id);
    expect(second).toEqual(first);
  });

  it('throws SessionExpired for an unknown session id', async () => {
    const config = makeConfig();
    await expect(fetchDocuments(config, 'no-such-id')).rejects.toMatchObject({
      code: 'session_expired',
    });
  });

  it('throws ConfigurationError when called before the token exchange', async () => {
    const config = makeConfig();
    const { id } = await createSession(config, { purpose: 'p', serviceName: 's' });
    await expect(fetchDocuments(config, id)).rejects.toMatchObject({
      code: 'configuration_error',
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail.** Expected: FAIL, `fetch-documents.js` not found.

- [ ] **Step 3: Implement `fetchDocuments` in `packages/server/src/fetch-documents.ts`.** Look up the session; if missing, `throw new SessionExpired(...)`. If `session.documents` and `session.user` are already set (cached from a prior call), return `{ user: session.user, documents: session.documents }` immediately — no re-fetch, no re-transition. Otherwise, if `session.state !== 'TOKEN_EXCHANGED'`, `throw new ConfigurationError('fetchDocuments called before token exchange completed')` (don't call `transition()` for this check — it's a precondition, not a modeled transition failure). Otherwise call `config.adapter.getUser(session.accessToken!)` and `config.adapter.listIssued(session.accessToken!)`, set `session.user`, `session.documents`, `session.state = transition(session.state, { type: 'DOCUMENTS_FETCHED' })`, persist via `store.set`, return the result.

- [ ] **Step 4: Run tests to verify they pass.** Expected: PASS.

- [ ] **Step 5: Finalize `packages/server/src/index.ts`** — export `createLockerStackServer` is NOT part of this plan's scope per the design doc's three-call API; re-check the design doc's API sketch (`createLockerStackServer(config)` returning `{ createSession, handleCallback, fetchDocuments }` bound to that config) — **implement this thin factory now** in `index.ts` (or a new `server.ts` if `index.ts` would otherwise just be re-exports — follow the one-clear-responsibility file rule and put it in `packages/server/src/create-server.ts` with its own test):
  - Create: `packages/server/src/create-server.ts`, `packages/server/src/create-server.test.ts`
  - `export interface LockerStackServer { createSession(input: CreateSessionInput): Promise<{ id: string; authorizeUrl: string }>; handleCallback(c: Context): Promise<Response>; fetchDocuments(sessionId: string): Promise<{ user: DigiLockerUser; documents: IssuedDocument[] }>; }`
  - `export function createLockerStackServer(config: LockerStackServerConfig): LockerStackServer` — returns an object whose three methods close over `config` and delegate to the standalone functions from Tasks 2–4.
  - Test: one test per method confirming it delegates correctly (e.g. `createSession` on the returned object produces a session retrievable from `config.store`).
  - Export `createLockerStackServer`, `LockerStackServer`, and everything from Tasks 1–4 (`StoredSession`, `SessionStore`, `createMemoryStore`, `LockerStackServerConfig`, `CreateSessionInput`, `createSession`, `handleCallback`, `fetchDocuments`) from `packages/server/src/index.ts`.

- [ ] **Step 6: Run full package check** — `pnpm --filter @lockerstack/server build && pnpm --filter @lockerstack/server test && pnpm --filter @lockerstack/server lint && pnpm --filter @lockerstack/server typecheck`. Expected: all succeed.

- [ ] **Step 7: Add a changeset** at `.changeset/<name>.md` (pick two evocative words + a verb, matching the existing `quiet-foxes-dance.md` naming style) for `"@lockerstack/server": minor`, describing `createLockerStackServer`, `createSession`, `handleCallback`, `fetchDocuments`, and `createMemoryStore`.

- [ ] **Step 8: Update root `README.md`'s package table** — add a `@lockerstack/server` row marked `✅ built`, move it out of the "planned" rows.

- [ ] **Step 9: Run the full workspace regression** — `pnpm build && pnpm test && pnpm lint && pnpm typecheck` from the repo root. Expected: all succeed, including every previously-built package.

- [ ] **Step 10: Commit.**

```bash
git add packages/server README.md .changeset
git commit -m "feat(server): add fetchDocuments, createLockerStackServer factory, changeset"
```
