# apps/simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `apps/simulator` — a local, DigiLocker-compatible HTTP server with a `startSimulator()` programmatic entry point, scoped to the Phase 1 roadmap bar: happy path plus denial/cancellation/expiry, done when a Node script completes a full OAuth journey against it over real HTTP.

**Architecture:** A Hono app (`createApp(store)`) wired up route-by-route across tasks, backed by one in-memory `SimulatorStore` (scenario flag + issued-code map + valid-token set) passed in explicitly — no module-level mutable state. Most routes are tested via Hono's built-in `app.request()` (in-process, no sockets); only the final task boots a real server via `startSimulator()` and drives it with real `fetch`, proving the actual end-to-end journey.

**Tech Stack:** TypeScript 5 (strict, ESM), Hono + `@hono/node-server`, Vitest, tsup, Biome, pnpm workspace package `simulator` (unscoped), depending on `@lockerstack/core` via `workspace:*`.

**Spec:** `docs/superpowers/specs/2026-12-08-simulator-design.md` (the approved Phase 1 scope — read this first, it resolves every open question this plan would otherwise re-litigate). Also `docs/design.md` §7.1/§7.2/§7.3/§7.4 (real field names/shapes), §9 (full simulator vision, for context on what's deferred), §14 (roadmap). `CLAUDE.md` for repo-wide conventions. The already-merged `packages/core/src/pkce.ts` (`verifyCodeChallenge`, `generateCodeChallenge`, `generateCodeVerifier`, `generateState` — this plan's tests use all four) and `packages/adapter-mock/src/adapter.ts` (the sibling this plan deliberately mirrors for scenario-naming parity).

## Global Constraints

- TypeScript strict mode, ESM-only; `src/` tsconfig extends `tsconfig.base.json`, must not loosen `strict`/`noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`. `bin/simulator.js` is plain ESM JavaScript run directly by Node — not type-checked by `tsc`, this is a deliberate exception.
- Biome is the only lint/format tool and covers both `src/` and `bin/`.
- Vitest is the test runner. Route-level tests use Hono's `app.request()` (in-process); only `start-simulator.test.ts` and the end-to-end journey test use real sockets via `startSimulator()` + global `fetch`.
- No real network calls to the actual DigiLocker service anywhere — this process *is* the stand-in.
- HTTP response bodies mirror the real DigiLocker wire format (snake_case fields: `access_token`, `expires_in`, `token_type`, `error`, `error_description`) exactly as documented in `docs/design.md` §7.1–§7.4 — not `@lockerstack/core`'s camelCase SDK types. The one exception: the issued-documents fixture reuses `@lockerstack/core`'s `IssuedDocument` field names directly, because those already match the spec table's own column names (`uri`, `doctype`, `issuerid`, `issuer`, `mime`, `name`) with no case translation needed.
- No persistence beyond the `SimulatorStore` object explicitly passed into `createApp`; no module-level mutable state, so two `createStore()`/`createApp()` pairs in the same test file never leak state into each other.
- Depends on `@lockerstack/core` via `workspace:*` for `verifyCodeChallenge` in production code, and additionally `generateCodeChallenge`/`generateCodeVerifier`/`generateState` in this plan's own tests.
- Out of scope, explicitly deferred (not silently dropped — see the design doc): file/certificate/e-Aadhaar endpoints, meta APIs, pull document, the real HTML "SIMULATED" consent page, Docker packaging, full character-rule strictness validation (`purpose`/`service_name` charset, non-S256 rejection, stale `ts`), and 10 of the 14 real scenarios from `docs/design.md` §9.
- Branding: the CLI banner must print a "SIMULATED" notice on startup (the HTML consent page's own disclaimer is deferred alongside building that page).

## Review Focus

- A malformed `/authorize` call missing `redirect_uri` must return a clean `400` JSON error, not throw an unhandled exception that could take the whole process down mid test-run.
- An authorization `code` must be single-use: exchanging the same code twice must fail the second time with `invalid_grant`, not silently issue a second token set.
- The `token_expired` scenario must not affect `/authorize` or `/token` themselves — the code is issued and the token exchange succeeds normally; only *subsequent* authenticated calls (`/user`, `/files/issued`) fail. This mirrors exactly how `adapter-mock`'s `token_invalid` scenario leaves `exchangeCode` untouched.
- `/token`'s `code_verifier` check must use real PKCE verification (`@lockerstack/core`'s `verifyCodeChallenge`) and reject a mismatch with `invalid_grant` — a simulator that accepts any verifier would hide a real SDK bug instead of catching it.
- `POST /__control/scenario` with an unrecognized scenario name must be rejected with `400`, not silently set `store.scenario` to a bogus value that makes every later request in the same test run behave unpredictably.

---

### Task 1: Package scaffold

**Files:**
- Create: `apps/simulator/package.json`
- Create: `apps/simulator/tsconfig.json`
- Create: `apps/simulator/src/index.ts`
- Test: `apps/simulator/src/index.test.ts`

**Interfaces:**
- Produces: a working `simulator` workspace package (unscoped name, per `docs/design.md` §6's packages table), depending on `@lockerstack/core` via `workspace:*`, with `build`/`test`/`lint`/`typecheck` scripts.

- [ ] **Step 1: Create `apps/simulator/package.json`**

```json
{
  "name": "simulator",
  "version": "0.1.0",
  "private": true,
  "description": "Local, DigiLocker-compatible HTTP server for development and CI. SIMULATED — not affiliated with the real DigiLocker service.",
  "license": "Apache-2.0",
  "type": "module",
  "bin": {
    "simulator": "./bin/simulator.js"
  },
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist", "bin"],
  "scripts": {
    "build": "tsup src/index.ts --format esm --dts --clean --out-dir dist",
    "test": "vitest run",
    "lint": "biome check .",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@lockerstack/core": "workspace:*"
  }
}
```

(`private: true` is this plan's own call — this app isn't ready to publish yet; it's already excluded from Changesets versioning via `.changeset/config.json`'s `ignore` list.)

- [ ] **Step 2: Create `apps/simulator/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Install dependencies**

Run: `pnpm add --filter simulator hono @hono/node-server`
Run: `pnpm add -D --filter simulator vitest tsup typescript @types/node`

(`@lockerstack/core` is already declared directly in `package.json` above — adding it via `pnpm add` separately risks the same shell-glob expansion failure the `core`/`adapter-mock` plans' ledgers hit; `pnpm install` at the repo root will resolve the workspace link.)

- [ ] **Step 4: Create a placeholder entry point**

`apps/simulator/src/index.ts`:
```ts
export const SIMULATOR_PACKAGE_NAME = 'simulator';
```

- [ ] **Step 5: Write a sanity test**

`apps/simulator/src/index.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { SIMULATOR_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(SIMULATOR_PACKAGE_NAME).toBe('simulator');
  });
});
```

- [ ] **Step 6: Run the full pipeline**

Run: `pnpm --filter simulator test && pnpm --filter simulator typecheck && pnpm --filter simulator build && pnpm lint`
Expected: all four succeed with no errors.

- [ ] **Step 7: Commit**

```bash
git add apps/simulator pnpm-lock.yaml
git commit -m "chore: scaffold simulator app"
```

---

### Task 2: In-memory store

**Files:**
- Create: `apps/simulator/src/store.ts`
- Test: `apps/simulator/src/store.test.ts`

**Interfaces:**
- Produces: `type SimulatorScenario`, `interface IssuedCode`, `interface SimulatorStore`, `function createStore(): SimulatorStore`, `function resetStore(store: SimulatorStore): void`.
- Consumes: nothing from earlier tasks.

Exact scenario set (4 values, per the design doc's scope decision): `'success' | 'denied' | 'cancelled' | 'token_expired'`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { createStore, resetStore } from './store.js';

describe('createStore', () => {
  it('starts with the success scenario and empty code/token state', () => {
    const store = createStore();
    expect(store.scenario).toBe('success');
    expect(store.codes.size).toBe(0);
    expect(store.accessTokens.size).toBe(0);
  });
});

describe('resetStore', () => {
  it('clears codes and tokens and resets the scenario to success', () => {
    const store = createStore();
    store.scenario = 'denied';
    store.codes.set('code-1', { clientId: 'c', redirectUri: 'https://example.com', codeChallenge: 'cc' });
    store.accessTokens.add('tok-1');

    resetStore(store);

    expect(store.scenario).toBe('success');
    expect(store.codes.size).toBe(0);
    expect(store.accessTokens.size).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter simulator test`
Expected: FAIL — `store.ts` does not exist.

- [ ] **Step 3: Implement `apps/simulator/src/store.ts`**

```ts
export type SimulatorScenario = 'success' | 'denied' | 'cancelled' | 'token_expired';

export interface IssuedCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
}

export interface SimulatorStore {
  scenario: SimulatorScenario;
  codes: Map<string, IssuedCode>;
  accessTokens: Set<string>;
}

export function createStore(): SimulatorStore
export function resetStore(store: SimulatorStore): void
```

`createStore()` returns `{ scenario: 'success', codes: new Map(), accessTokens: new Set() }`. `resetStore(store)` mutates in place: `store.scenario = 'success'; store.codes.clear(); store.accessTokens.clear();`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/simulator/src/store.ts apps/simulator/src/store.test.ts
git commit -m "feat(simulator): add in-memory store"
```

---

### Task 3: App factory and the authorize route

**Files:**
- Create: `apps/simulator/src/server.ts`
- Test: `apps/simulator/src/server.test.ts`

**Interfaces:**
- Produces: `function createApp(store: SimulatorStore): Hono`, with `GET /public/oauth2/1/authorize` wired in.
- Consumes: `SimulatorStore`, `IssuedCode` from Task 2 (`./store.js`); `Hono` from `hono`.

Non-goals for this route, deliberately: no validation of `response_type`/`code_challenge_method`/`purpose`/`service_name` beyond requiring the fields this task's logic actually needs (`redirect_uri`, `state`; `client_id`/`code_challenge` only matter for the `success` path). Full character-rule strictness is out of scope (see Global Constraints).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { createApp } from './server.js';
import { createStore } from './store.js';

function authorizeUrl(params: Record<string, string>): string {
  return `/public/oauth2/1/authorize?${new URLSearchParams(params).toString()}`;
}

const BASE_PARAMS = {
  response_type: 'code',
  client_id: 'client-1',
  redirect_uri: 'https://example.com/callback',
  state: 'state-1',
  code_challenge: 'challenge-1',
  code_challenge_method: 'S256',
  purpose: 'Test',
  service_name: 'Test Service',
};

describe('GET /public/oauth2/1/authorize', () => {
  it('redirects with a code and the echoed state on the success scenario', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get('location')!);
    expect(location.origin + location.pathname).toBe('https://example.com/callback');
    expect(location.searchParams.get('state')).toBe('state-1');
    expect(location.searchParams.get('code')).toBeTruthy();
  });

  it('stores the issued code with its client_id, redirect_uri and code_challenge', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    const code = new URL(res.headers.get('location')!).searchParams.get('code')!;
    expect(store.codes.get(code)).toEqual({
      clientId: 'client-1',
      redirectUri: 'https://example.com/callback',
      codeChallenge: 'challenge-1',
    });
  });

  it('redirects with error=access_denied on the denied scenario', async () => {
    const store = createStore();
    store.scenario = 'denied';
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    const location = new URL(res.headers.get('location')!);
    expect(location.searchParams.get('error')).toBe('access_denied');
    expect(location.searchParams.get('state')).toBe('state-1');
  });

  it('redirects with error=user_cancelled on the cancelled scenario', async () => {
    const store = createStore();
    store.scenario = 'cancelled';
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    const location = new URL(res.headers.get('location')!);
    expect(location.searchParams.get('error')).toBe('user_cancelled');
  });

  it('issues a real code on the token_expired scenario (expiry only affects later calls)', async () => {
    const store = createStore();
    store.scenario = 'token_expired';
    const app = createApp(store);
    const res = await app.request(authorizeUrl(BASE_PARAMS));
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get('location')!).searchParams.get('code')).toBeTruthy();
  });

  it('returns 400 instead of crashing when redirect_uri is missing', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/public/oauth2/1/authorize?client_id=c&state=s&code_challenge=cc');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter simulator test`
Expected: FAIL — `server.ts` does not exist.

- [ ] **Step 3: Implement `apps/simulator/src/server.ts`**

```ts
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import type { SimulatorStore } from './store.js';

export function createApp(store: SimulatorStore): Hono
```

Register `app.get('/public/oauth2/1/authorize', (c) => { ... })`:
- Read `redirect_uri` and `state` via `c.req.query(...)`. If `redirect_uri` is missing, return `c.json({ error: 'invalid_request', error_description: 'redirect_uri is required' }, 400)`.
- Build the redirect target with `new URL(redirectUri)` and `.searchParams.set(...)` (safe encoding), then `c.redirect(url.toString(), 302)`.
- `store.scenario === 'success'` or `'token_expired'`: generate `const code = randomUUID()`; `store.codes.set(code, { clientId: c.req.query('client_id') ?? '', redirectUri, codeChallenge: c.req.query('code_challenge') ?? '' })`; set `code` and `state` on the redirect URL.
- `store.scenario === 'denied'`: set `error=access_denied`, `error_description=User denied consent`, and `state` on the redirect URL.
- `store.scenario === 'cancelled'`: set `error=user_cancelled`, `error_description=User abandoned consent`, and `state` on the redirect URL. (This is a simulator-only synthetic error code — the real spec has no documented cancellation signal. Add one line to `docs/open-questions.md` noting this divergence.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 5: Document the synthetic error code**

Add one row to `docs/open-questions.md`'s table: a gap noting that `error=user_cancelled` on `/authorize` is a LockerStack simulator invention, not part of the real spec, with "Plan" pointing back to this task.

- [ ] **Step 6: Commit**

```bash
git add apps/simulator/src/server.ts apps/simulator/src/server.test.ts docs/open-questions.md
git commit -m "feat(simulator): add authorize route"
```

---

### Task 4: Token route

**Files:**
- Modify: `apps/simulator/src/server.ts`
- Modify: `apps/simulator/src/server.test.ts`

**Interfaces:**
- Produces: `POST /public/oauth2/2/token` wired into the same `createApp`.
- Consumes: `IssuedCode` from Task 2; `verifyCodeChallenge` from `@lockerstack/core`; `generateCodeChallenge`, `generateCodeVerifier` from `@lockerstack/core` (test-only).

Non-goals: no client authentication (Basic auth or `client_secret`) — Phase 1 only checks the authorization code, PKCE verifier, and `redirect_uri` match.

- [ ] **Step 1: Write the failing tests**

Append to `apps/simulator/src/server.test.ts`:

```ts
import { generateCodeChallenge, generateCodeVerifier } from '@lockerstack/core';

function tokenBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

describe('POST /public/oauth2/2/token', () => {
  it('exchanges a valid code and matching verifier for an access token', async () => {
    const store = createStore();
    const app = createApp(store);
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    store.codes.set('code-1', { clientId: 'client-1', redirectUri: 'https://example.com', codeChallenge: challenge });

    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: 'https://example.com', code_verifier: verifier }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.token_type).toBe('Bearer');
    expect(typeof body.access_token).toBe('string');
    expect(body.expires_in).toBe(3600);
  });

  it('rejects an unknown code with invalid_grant', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({ grant_type: 'authorization_code', code: 'missing', redirect_uri: 'https://example.com', code_verifier: 'anything' }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_grant');
  });

  it('rejects a mismatched code_verifier with invalid_grant', async () => {
    const store = createStore();
    const app = createApp(store);
    const challenge = generateCodeChallenge(generateCodeVerifier());
    store.codes.set('code-2', { clientId: 'client-1', redirectUri: 'https://example.com', codeChallenge: challenge });
    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({ grant_type: 'authorization_code', code: 'code-2', redirect_uri: 'https://example.com', code_verifier: 'wrong-verifier-wrong-verifier-wrong-verifier' }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_grant');
  });

  it('rejects a redirect_uri that does not match the one used at authorize time', async () => {
    const store = createStore();
    const app = createApp(store);
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    store.codes.set('code-3', { clientId: 'client-1', redirectUri: 'https://example.com/callback', codeChallenge: challenge });
    const res = await app.request('/public/oauth2/2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenBody({ grant_type: 'authorization_code', code: 'code-3', redirect_uri: 'https://attacker.example.com', code_verifier: verifier }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_grant');
  });

  it('a code can only be exchanged once', async () => {
    const store = createStore();
    const app = createApp(store);
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    store.codes.set('code-4', { clientId: 'client-1', redirectUri: 'https://example.com', codeChallenge: challenge });
    const body = tokenBody({ grant_type: 'authorization_code', code: 'code-4', redirect_uri: 'https://example.com', code_verifier: verifier });

    const first = await app.request('/public/oauth2/2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    expect(first.status).toBe(200);

    const second = await app.request('/public/oauth2/2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    expect(second.status).toBe(400);
    expect((await second.json()).error).toBe('invalid_grant');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter simulator test`
Expected: FAIL — the route doesn't exist yet.

- [ ] **Step 3: Add the token route to `apps/simulator/src/server.ts`**

```ts
import { verifyCodeChallenge } from '@lockerstack/core';
```

Register `app.post('/public/oauth2/2/token', async (c) => { ... })`:
- Parse the form body with `await c.req.parseBody()`.
- Look up `store.codes.get(code)`. If absent, `return c.json({ error: 'invalid_grant', error_description: 'unknown or already-used code' }, 400)`.
- If the request's `redirect_uri` field doesn't `===` the stored `issuedCode.redirectUri`, return the same `invalid_grant` shape with `error_description: 'redirect_uri does not match'`.
- If `!verifyCodeChallenge(codeVerifier, issuedCode.codeChallenge)`, return the same `invalid_grant` shape with `error_description: 'code_verifier does not match code_challenge'`.
- On success: `store.codes.delete(code)` (single-use), `const accessToken = randomUUID()`, `store.accessTokens.add(accessToken)`, return `c.json({ access_token: accessToken, expires_in: 3600, token_type: 'Bearer' })`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/simulator/src/server.ts apps/simulator/src/server.test.ts
git commit -m "feat(simulator): add token route"
```

---

### Task 5: User and issued-documents routes

**Files:**
- Modify: `apps/simulator/src/server.ts`
- Modify: `apps/simulator/src/server.test.ts`
- Create: `apps/simulator/src/fixtures.ts`

**Interfaces:**
- Produces: `GET /public/oauth2/1/user`, `GET /public/oauth2/2/files/issued`; `FIXTURE_USER: DigiLockerUser`, `FIXTURE_ISSUED_DOCUMENTS: IssuedDocument[]` from `./fixtures.js`.
- Consumes: `DigiLockerUser`, `IssuedDocument` types from `@lockerstack/core`; `SimulatorStore` from Task 2.

Fixture data is fixed for Phase 1 (not configurable via the control API yet — a later task's job if needed).

- [ ] **Step 1: Write the failing tests**

Append to `apps/simulator/src/server.test.ts`:

```ts
describe('GET /public/oauth2/1/user', () => {
  it('returns the fixture user for a valid access token', async () => {
    const store = createStore();
    store.accessTokens.add('tok-1');
    const app = createApp(store);
    const res = await app.request('/public/oauth2/1/user', { headers: { authorization: 'Bearer tok-1' } });
    expect(res.status).toBe(200);
    expect((await res.json()).digilockerid).toBe('sim-dl-1');
  });

  it('returns 401 invalid_token for a missing Authorization header', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/public/oauth2/1/user');
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('invalid_token');
  });

  it('returns 401 invalid_token for an unknown bearer token', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/public/oauth2/1/user', { headers: { authorization: 'Bearer unknown-token' } });
    expect(res.status).toBe(401);
  });

  it('returns 401 invalid_token when token_expired is active, even for a valid token', async () => {
    const store = createStore();
    store.accessTokens.add('tok-2');
    store.scenario = 'token_expired';
    const app = createApp(store);
    const res = await app.request('/public/oauth2/1/user', { headers: { authorization: 'Bearer tok-2' } });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('invalid_token');
  });
});

describe('GET /public/oauth2/2/files/issued', () => {
  it('returns the fixture issued documents for a valid access token', async () => {
    const store = createStore();
    store.accessTokens.add('tok-1');
    const app = createApp(store);
    const res = await app.request('/public/oauth2/2/files/issued', { headers: { authorization: 'Bearer tok-1' } });
    expect(res.status).toBe(200);
    const docs = await res.json();
    expect(docs.length).toBeGreaterThan(0);
    expect(docs[0].doctype).toBe('PANCR');
  });

  it('returns 401 invalid_token when token_expired is active', async () => {
    const store = createStore();
    store.accessTokens.add('tok-3');
    store.scenario = 'token_expired';
    const app = createApp(store);
    const res = await app.request('/public/oauth2/2/files/issued', { headers: { authorization: 'Bearer tok-3' } });
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter simulator test`
Expected: FAIL — neither route nor `fixtures.ts` exist yet.

- [ ] **Step 3: Create `apps/simulator/src/fixtures.ts`**

```ts
import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';

export const FIXTURE_USER: DigiLockerUser = {
  digilockerid: 'sim-dl-1',
  name: 'Simulated User',
  dob: '01011990',
};

export const FIXTURE_ISSUED_DOCUMENTS: IssuedDocument[] = [
  {
    name: 'PAN Card',
    uri: 'in.gov.pan-PANCR-SIM1234',
    doctype: 'PANCR',
    issuerid: 'IN001',
    issuer: 'Income Tax Department',
    mime: 'application/pdf',
  },
];
```

- [ ] **Step 4: Add the routes to `apps/simulator/src/server.ts`**

Add a private helper `function getBearerToken(c: Context): string | undefined` that reads the `authorization` header via `c.req.header('authorization')`, returns `undefined` unless it starts with `'Bearer '`, else the remainder.

Register both routes with the same guard sequence: look up the bearer token; if missing or not in `store.accessTokens`, `return c.json({ error: 'invalid_token', error_description: 'access token is missing or unknown' }, 401)`. If `store.scenario === 'token_expired'`, `return c.json({ error: 'invalid_token', error_description: 'access token has expired' }, 401)`. Otherwise return `c.json(FIXTURE_USER)` or `c.json(FIXTURE_ISSUED_DOCUMENTS)` respectively.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/simulator/src/server.ts apps/simulator/src/server.test.ts apps/simulator/src/fixtures.ts
git commit -m "feat(simulator): add user and issued-documents routes"
```

---

### Task 6: Control routes

**Files:**
- Modify: `apps/simulator/src/server.ts`
- Modify: `apps/simulator/src/server.test.ts`

**Interfaces:**
- Produces: `POST /__control/scenario`, `POST /__control/reset` wired into the same `createApp`.
- Consumes: `SimulatorScenario`, `resetStore` from Task 2.

- [ ] **Step 1: Write the failing tests**

Append to `apps/simulator/src/server.test.ts`:

```ts
describe('POST /__control/scenario', () => {
  it('sets the scenario', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/__control/scenario', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: 'denied' }),
    });
    expect(res.status).toBe(200);
    expect(store.scenario).toBe('denied');
  });

  it('rejects an unknown scenario name without changing the current scenario', async () => {
    const store = createStore();
    const app = createApp(store);
    const res = await app.request('/__control/scenario', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: 'not-a-real-scenario' }),
    });
    expect(res.status).toBe(400);
    expect(store.scenario).toBe('success');
  });
});

describe('POST /__control/reset', () => {
  it('clears codes and tokens and resets the scenario to success', async () => {
    const store = createStore();
    store.scenario = 'denied';
    store.codes.set('c', { clientId: 'x', redirectUri: 'https://example.com', codeChallenge: 'y' });
    store.accessTokens.add('tok');
    const app = createApp(store);
    const res = await app.request('/__control/reset', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(store.scenario).toBe('success');
    expect(store.codes.size).toBe(0);
    expect(store.accessTokens.size).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter simulator test`
Expected: FAIL — neither route exists yet.

- [ ] **Step 3: Add the routes to `apps/simulator/src/server.ts`**

```ts
import { resetStore, type SimulatorScenario } from './store.js';

const VALID_SCENARIOS: readonly SimulatorScenario[] = ['success', 'denied', 'cancelled', 'token_expired'];
```

`app.post('/__control/scenario', async (c) => { ... })`: parse `const body = await c.req.json<{ scenario: string }>()`; if `!VALID_SCENARIOS.includes(body.scenario as SimulatorScenario)`, `return c.json({ error: 'invalid_scenario' }, 400)`; else `store.scenario = body.scenario as SimulatorScenario; return c.json({ scenario: store.scenario });`.

`app.post('/__control/reset', (c) => { resetStore(store); return c.json({ scenario: store.scenario }); })`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/simulator/src/server.ts apps/simulator/src/server.test.ts
git commit -m "feat(simulator): add control routes"
```

---

### Task 7: startSimulator()

**Files:**
- Create: `apps/simulator/src/start-simulator.ts`
- Test: `apps/simulator/src/start-simulator.test.ts`

**Interfaces:**
- Produces: `interface StartSimulatorOptions { port?: number }`, `interface SimulatorHandle { url: string; close(): Promise<void> }`, `function startSimulator(options?: StartSimulatorOptions): Promise<SimulatorHandle>`.
- Consumes: `createApp` from Task 3–6 (`./server.js`); `createStore` from Task 2 (`./store.js`); `serve` from `@hono/node-server`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { startSimulator } from './start-simulator.js';

describe('startSimulator', () => {
  it('boots on an ephemeral port and responds to a request', async () => {
    const simulator = await startSimulator();
    expect(simulator.url).toMatch(/^http:\/\/localhost:\d+$/);

    const res = await fetch(`${simulator.url}/__control/reset`, { method: 'POST' });
    expect(res.status).toBe(200);

    await simulator.close();
  });

  it('respects an explicit port', async () => {
    const simulator = await startSimulator({ port: 0 });
    expect(simulator.url).toMatch(/^http:\/\/localhost:\d+$/);
    await simulator.close();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter simulator test`
Expected: FAIL — `start-simulator.ts` does not exist.

- [ ] **Step 3: Implement `apps/simulator/src/start-simulator.ts`**

```ts
import { serve } from '@hono/node-server';
import { createApp } from './server.js';
import { createStore } from './store.js';

export interface StartSimulatorOptions {
  port?: number;
}

export interface SimulatorHandle {
  url: string;
  close(): Promise<void>;
}

export function startSimulator(options: StartSimulatorOptions = {}): Promise<SimulatorHandle>
```

Body: create `store = createStore()`, `app = createApp(store)`. Return `new Promise((resolve) => { const server = serve({ fetch: app.fetch, port: options.port ?? 0 }, (info) => { resolve({ url: \`http://localhost:${info.port}\`, close: () => new Promise<void>((res) => server.close(() => res())) }); }); })`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/simulator/src/start-simulator.ts apps/simulator/src/start-simulator.test.ts
git commit -m "feat(simulator): add startSimulator()"
```

---

### Task 8: End-to-end journey tests

**Files:**
- Create: `apps/simulator/src/journey.test.ts`

**Interfaces:**
- Consumes: `startSimulator`, `SimulatorHandle` from Task 7; `generateCodeChallenge`, `generateCodeVerifier`, `generateState` from `@lockerstack/core`.

This is the literal "Node script completes journey" Done-when criterion from `docs/design.md` §14 — real sockets, real `fetch`, no `app.request()` shortcuts.

- [ ] **Step 1: Write the failing tests**

```ts
import { generateCodeChallenge, generateCodeVerifier, generateState } from '@lockerstack/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startSimulator, type SimulatorHandle } from './start-simulator.js';

async function setScenario(simulator: SimulatorHandle, scenario: string): Promise<void> {
  await fetch(`${simulator.url}/__control/scenario`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
}

function authorizeRequestUrl(simulator: SimulatorHandle, state: string, challenge: string): URL {
  const url = new URL(`${simulator.url}/public/oauth2/1/authorize`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: 'client-1',
    redirect_uri: 'https://app.example.com/callback',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    purpose: 'Account verification',
    service_name: 'Acme',
  }).toString();
  return url;
}

describe('full journey over real HTTP', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('reaches a usable token and issued documents on the success scenario', async () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();

    const authorizeRes = await fetch(authorizeRequestUrl(simulator, state, challenge), { redirect: 'manual' });
    expect(authorizeRes.status).toBe(302);
    const callback = new URL(authorizeRes.headers.get('location')!);
    expect(callback.searchParams.get('state')).toBe(state);
    const code = callback.searchParams.get('code')!;
    expect(code).toBeTruthy();

    const tokenRes = await fetch(`${simulator.url}/public/oauth2/2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://app.example.com/callback',
        code_verifier: verifier,
      }).toString(),
    });
    expect(tokenRes.status).toBe(200);
    const { access_token } = await tokenRes.json();

    const userRes = await fetch(`${simulator.url}/public/oauth2/1/user`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(userRes.status).toBe(200);

    const issuedRes = await fetch(`${simulator.url}/public/oauth2/2/files/issued`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(issuedRes.status).toBe(200);
    expect((await issuedRes.json()).length).toBeGreaterThan(0);
  });

  it('terminates with error=access_denied on the denied scenario', async () => {
    await setScenario(simulator, 'denied');
    const state = generateState();
    const res = await fetch(authorizeRequestUrl(simulator, state, 'unused-challenge'), { redirect: 'manual' });
    const callback = new URL(res.headers.get('location')!);
    expect(callback.searchParams.get('error')).toBe('access_denied');
  });

  it('terminates with error=user_cancelled on the cancelled scenario', async () => {
    await setScenario(simulator, 'cancelled');
    const state = generateState();
    const res = await fetch(authorizeRequestUrl(simulator, state, 'unused-challenge'), { redirect: 'manual' });
    const callback = new URL(res.headers.get('location')!);
    expect(callback.searchParams.get('error')).toBe('user_cancelled');
  });

  it('exchanges a token successfully but fails document access on the token_expired scenario', async () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();
    await setScenario(simulator, 'token_expired');

    const authorizeRes = await fetch(authorizeRequestUrl(simulator, state, challenge), { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const tokenRes = await fetch(`${simulator.url}/public/oauth2/2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://app.example.com/callback',
        code_verifier: verifier,
      }).toString(),
    });
    expect(tokenRes.status).toBe(200);
    const { access_token } = await tokenRes.json();

    const userRes = await fetch(`${simulator.url}/public/oauth2/1/user`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(userRes.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm --filter simulator test`
Expected: FAIL only if Tasks 3–7 have a gap this end-to-end path exposes that the route-level tests didn't catch — otherwise these should already PASS against the fully-wired app, since every route they exercise was built in earlier tasks. If they pass immediately, that is the expected outcome for this task (it's an integration proof, not new production code); skip straight to Step 3 confirming green and say so in the ledger rather than forcing an artificial RED.

- [ ] **Step 3: Run the tests to confirm they pass**

Run: `pnpm --filter simulator test`
Expected: PASS (all of this task's tests, and every earlier task's tests still green).

- [ ] **Step 4: Commit**

```bash
git add apps/simulator/src/journey.test.ts
git commit -m "test(simulator): add end-to-end journey tests over real HTTP"
```

---

### Task 9: Barrel export, CLI, coverage, and final verification

**Files:**
- Modify: `apps/simulator/src/index.ts`
- Modify: `apps/simulator/src/index.test.ts`
- Modify: `apps/simulator/package.json`
- Create: `apps/simulator/bin/simulator.js`

**Interfaces:**
- Produces: the complete public surface of the `simulator` package (`startSimulator`, the `SimulatorStore`/`SimulatorScenario`/`SimulatorHandle` types) and a runnable CLI.
- Consumes: everything from Tasks 2 and 7.

- [ ] **Step 1: Extend the sanity test into a public-surface test**

Replace the body of `apps/simulator/src/index.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createStore, SIMULATOR_PACKAGE_NAME, startSimulator } from './index.js';

describe('public surface', () => {
  it('re-exports the store and startSimulator from the barrel', async () => {
    expect(SIMULATOR_PACKAGE_NAME).toBe('simulator');
    expect(createStore().scenario).toBe('success');

    const simulator = await startSimulator();
    expect(simulator.url).toMatch(/^http:\/\/localhost:\d+$/);
    await simulator.close();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter simulator test`
Expected: FAIL — `index.ts` doesn't re-export `createStore`/`startSimulator` yet.

- [ ] **Step 3: Rewrite `apps/simulator/src/index.ts` as a barrel**

```ts
export const SIMULATOR_PACKAGE_NAME = 'simulator';

export * from './start-simulator.js';
export * from './store.js';
```

(`server.ts`/`fixtures.ts` stay internal — `createApp` and the fixtures are implementation detail, per the design doc's "Public API: `startSimulator()`" decision.)

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter simulator test`
Expected: PASS

- [ ] **Step 5: Add the CLI entry point**

`apps/simulator/bin/simulator.js`:
```js
#!/usr/bin/env node
import { startSimulator } from '../dist/index.js';

const port = process.env.PORT ? Number(process.env.PORT) : undefined;
const { url } = await startSimulator({ port });
console.log(`LockerStack simulator (SIMULATED, not the real DigiLocker service) listening at ${url}`);
```

This is plain ESM JavaScript, not type-checked, and depends on `dist/index.js` existing — it only works after `pnpm --filter simulator build`. No test for this file; it's a thin wrapper around `startSimulator`, which is already fully tested.

- [ ] **Step 6: Add coverage reporting**

Add to `apps/simulator/package.json` scripts: `"test:coverage": "vitest run --coverage"`. Run: `pnpm add -D --filter simulator @vitest/coverage-v8` then `pnpm --filter simulator test:coverage`.
Expected: overall line/branch coverage ≥80% (this plan's own call — lower than `adapter-mock`'s 85% given the extra HTTP plumbing, per `CLAUDE.md`'s "meaningful coverage" bar for non-`core` packages). If below that, add the missing test case(s) to the relevant existing test file.

- [ ] **Step 7: Run the full package and repo pipeline**

Run: `pnpm --filter simulator build && pnpm --filter simulator typecheck && pnpm lint && pnpm --filter simulator test`
Expected: all succeed, zero Biome findings.

- [ ] **Step 8: Commit**

```bash
git add apps/simulator
git commit -m "feat(simulator): finalize public barrel export, CLI, and verify coverage"
```
