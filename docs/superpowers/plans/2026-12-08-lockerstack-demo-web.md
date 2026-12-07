# apps/demo-web Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `apps/demo-web` — a minimal clickable demo: one Node process that boots an embedded simulator, serves a browser page with 4 scenario buttons, and renders the fetched user/documents after a real redirect round trip, proving the whole LockerStack stack works outside tests.

**Architecture:** A Hono app (`createApp(options)`) with 3 routes, backed by one in-memory `DemoStore` (a single pending PKCE session) and a `DigiLockerAdapter` built from `@lockerstack/adapter-simulator`. `startDemo()` wires an embedded `simulator` instance, the adapter, and the app together on one fixed port and boots them with `@hono/node-server`.

**Tech Stack:** TypeScript 5 (strict, ESM), Hono + `@hono/node-server`, Vitest, tsup, Biome, pnpm workspace package `demo-web` (unscoped, matching `docs/design.md` §6/§14 and `.changeset/config.json`'s existing `ignore` entry), depending on `@lockerstack/core`, `@lockerstack/adapter-simulator`, and `simulator` — all as **runtime** dependencies (`simulator` is a devDependency in `adapter-simulator`'s tests, but here `startDemo()` actually boots it in production code).

**Spec:** `docs/superpowers/specs/2026-12-08-demo-web-design.md` (the approved scope — read this first). Also `packages/core/src/adapter.ts` (`DigiLockerAdapter`), `packages/core/src/pkce.ts` (`generateCodeVerifier`/`generateCodeChallenge`/`generateState`), `packages/adapter-simulator/src/adapter.ts` (`createSimulatorAdapter`), `apps/simulator/src/start-simulator.ts` (`startSimulator`, `SimulatorHandle`) — this plan's own `startDemo()` mirrors that file's boot pattern. `CLAUDE.md` for repo-wide conventions.

## Global Constraints

- TypeScript strict mode, ESM-only; `bin/start.js` is plain ESM JavaScript, not type-checked — the one deliberate exception, matching `apps/simulator`'s CLI.
- Biome is the only lint/format tool.
- Vitest is the test runner. Route-level tests use Hono's `app.request()` (in-process); the final task's tests use real sockets via `startDemo()` + global `fetch`, following each redirect manually like a browser would.
- `simulator` is a **runtime** dependency of this package (`startDemo()` boots it in production code) — unlike `adapter-simulator`, where it's devDependency-only.
- A thrown error from `adapter.exchangeCode`/`getUser`/`listIssued` inside `/callback` is caught and rendered as an error page with the error's message — never left to become Hono's default 500 HTML.
- One `DemoStore` (a single pending PKCE session: `{ codeVerifier, state, redirectUri }`), explicitly constructed and passed into `createApp` — no module-level singleton. Not multi-user-safe; that's an accepted, documented limitation of a single-human demo.
- The demo listens on a fixed, caller-supplied port (default `3939`), never an OS-assigned ephemeral one (`port: 0`) — the `/callback` redirect URI is built from the demo's own base URL *before* any request arrives, so the port must be known upfront. Tests that need a real listening instance pick a randomized port per test (`20000 + Math.floor(Math.random() * 10000)`) to avoid collisions across runs, not `port: 0`.
- Branding: the home page's rendered HTML includes the literal text `SIMULATED` and does not imply affiliation with the real DigiLocker service.
- No new error types — the only typed errors involved are the ones `@lockerstack/core`/`@lockerstack/adapter-simulator` already throw; this package's own code never constructs a `LockerStackError` subclass, it only catches and displays them.

## Review Focus

- `/callback` with no pending session at all (the user opens the URL directly, or in a second tab after it was already consumed) must render a clear error page, not throw a null-reference exception.
- `/callback` whose `state` query param doesn't match the stored pending session's `state` must render an error page naming the mismatch, not silently proceed to exchange the code — this is the same CSRF-shaped risk real OAuth `state` checking exists for.
- A thrown error from `exchangeCode`/`getUser`/`listIssued` (e.g. the `token_expired` scenario reaching `getUser` after a successful exchange) must be caught and rendered with the error's own message, not surfaced as a generic 500.
- `GET /start` with no `scenario` query param at all must default to `'success'` cleanly, not throw on an `undefined` value.
- The full click-through journey (`/start` → simulator's real `/authorize` and `/token` → `/callback`) must work over real sockets end-to-end via `startDemo()`, not just through `app.request()` shortcuts — proving the demo is actually usable in a real browser, which is this package's entire reason to exist.

---

### Task 1: Package scaffold

**Files:**
- Create: `apps/demo-web/package.json`
- Create: `apps/demo-web/tsconfig.json`
- Create: `apps/demo-web/src/index.ts`
- Test: `apps/demo-web/src/index.test.ts`

**Interfaces:**
- Produces: a working `demo-web` workspace package depending on `@lockerstack/core`, `@lockerstack/adapter-simulator`, and `simulator` (all `workspace:*`, all runtime dependencies), with `build`/`test`/`lint`/`typecheck` scripts.

- [ ] **Step 1: Create `apps/demo-web/package.json`**

```json
{
  "name": "demo-web",
  "version": "0.1.0",
  "private": true,
  "description": "Minimal clickable demo of the LockerStack stack, running fully against the SIMULATED DigiLocker simulator.",
  "license": "Apache-2.0",
  "type": "module",
  "bin": {
    "demo-web": "./bin/start.js"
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
    "@lockerstack/adapter-simulator": "workspace:*",
    "@lockerstack/core": "workspace:*",
    "simulator": "workspace:*"
  }
}
```

(All three workspace deps declared directly, not via `pnpm add`, per the shell-glob-expansion lesson in every prior plan's ledger.)

- [ ] **Step 2: Create `apps/demo-web/tsconfig.json`**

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

Run: `pnpm add --filter demo-web hono @hono/node-server`
Run: `pnpm add -D --filter demo-web vitest tsup typescript @types/node`
Run: `pnpm install` (from the repo root, to resolve the three `workspace:*` links declared in Step 1)

- [ ] **Step 4: Create a placeholder entry point**

`apps/demo-web/src/index.ts`:
```ts
export const DEMO_WEB_PACKAGE_NAME = 'demo-web';
```

- [ ] **Step 5: Write a sanity test**

`apps/demo-web/src/index.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { DEMO_WEB_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(DEMO_WEB_PACKAGE_NAME).toBe('demo-web');
  });
});
```

- [ ] **Step 6: Run the full pipeline**

Run: `pnpm --filter demo-web test && pnpm --filter demo-web typecheck && pnpm --filter demo-web build && pnpm lint`
Expected: all four succeed with no errors.

- [ ] **Step 7: Commit**

```bash
git add apps/demo-web pnpm-lock.yaml
git commit -m "chore: scaffold demo-web app"
```

---

### Task 2: Session store and page renderers

**Files:**
- Create: `apps/demo-web/src/session.ts`
- Test: `apps/demo-web/src/session.test.ts`
- Create: `apps/demo-web/src/pages.ts`
- Test: `apps/demo-web/src/pages.test.ts`

**Interfaces:**
- Produces: `interface PendingSession { codeVerifier: string; state: string; redirectUri: string }`, `interface DemoStore { pending?: PendingSession }`, `function createDemoStore(): DemoStore`; `function renderHomePage(): string`, `function renderResultPage(user: DigiLockerUser, documents: IssuedDocument[]): string`, `function renderErrorPage(error: string, errorDescription?: string): string`.
- Consumes: `DigiLockerUser`, `IssuedDocument` from `@lockerstack/core`.

No network needed for this task — pure data structures and string templates.

- [ ] **Step 1: Write the failing tests**

`apps/demo-web/src/session.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createDemoStore } from './session.js';

describe('createDemoStore', () => {
  it('starts with no pending session', () => {
    expect(createDemoStore().pending).toBeUndefined();
  });

  it('can hold a pending session once assigned', () => {
    const store = createDemoStore();
    store.pending = { codeVerifier: 'v', state: 's', redirectUri: 'https://example.com/callback' };
    expect(store.pending.state).toBe('s');
  });
});
```

`apps/demo-web/src/pages.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { renderErrorPage, renderHomePage, renderResultPage } from './pages.js';

describe('renderHomePage', () => {
  it('links to all 4 scenarios and shows the SIMULATED disclaimer', () => {
    const html = renderHomePage();
    expect(html).toContain('/start?scenario=success');
    expect(html).toContain('/start?scenario=denied');
    expect(html).toContain('/start?scenario=cancelled');
    expect(html).toContain('/start?scenario=token_expired');
    expect(html).toContain('SIMULATED');
  });
});

describe('renderResultPage', () => {
  it('renders the user name and every document doctype', () => {
    const html = renderResultPage(
      { digilockerid: 'sim-dl-1', name: 'Simulated User', dob: '01011990' },
      [
        {
          name: 'PAN Card',
          uri: 'in.gov.pan-PANCR-SIM1234',
          doctype: 'PANCR',
          issuerid: 'IN001',
          issuer: 'Income Tax Department',
          mime: 'application/pdf',
        },
      ],
    );
    expect(html).toContain('Simulated User');
    expect(html).toContain('PANCR');
  });
});

describe('renderErrorPage', () => {
  it('renders the error code and description when both are given', () => {
    const html = renderErrorPage('access_denied', 'User denied consent');
    expect(html).toContain('access_denied');
    expect(html).toContain('User denied consent');
  });

  it('renders the error code alone when no description is given', () => {
    expect(renderErrorPage('state_mismatch')).toContain('state_mismatch');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter demo-web test`
Expected: FAIL — `session.ts`/`pages.ts` do not exist.

- [ ] **Step 3: Implement `apps/demo-web/src/session.ts`**

```ts
export interface PendingSession {
  codeVerifier: string;
  state: string;
  redirectUri: string;
}

export interface DemoStore {
  pending?: PendingSession;
}

export function createDemoStore(): DemoStore {
  return {};
}
```

- [ ] **Step 4: Implement `apps/demo-web/src/pages.ts`**

```ts
import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';

export function renderHomePage(): string
export function renderResultPage(user: DigiLockerUser, documents: IssuedDocument[]): string
export function renderErrorPage(error: string, errorDescription?: string): string
```

Plain HTML template strings (no templating library). `renderHomePage` must include a disclaimer sentence containing the word "SIMULATED" and not affiliated with DigiLocker, plus 4 links with the exact query strings `/start?scenario=success`, `/start?scenario=denied`, `/start?scenario=cancelled`, `/start?scenario=token_expired`. `renderResultPage` lists `user.name` and, for each document in `documents`, at minimum its `doctype` and `name`. `renderErrorPage` shows `error` always, and `errorDescription` only when it's defined (an `if` check, not an unconditional interpolation of a possibly-`undefined` value into the template).

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter demo-web test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/demo-web/src/session.ts apps/demo-web/src/session.test.ts apps/demo-web/src/pages.ts apps/demo-web/src/pages.test.ts
git commit -m "feat(demo-web): add session store and page renderers"
```

---

### Task 3: createApp with /, /start, and /callback

**Files:**
- Create: `apps/demo-web/src/server.ts`
- Test: `apps/demo-web/src/server.test.ts`

**Interfaces:**
- Produces: `interface CreateDemoAppOptions { adapter: DigiLockerAdapter; simulatorBaseUrl: string; selfBaseUrl: string; store: DemoStore }`, `function createApp(options: CreateDemoAppOptions): Hono`.
- Consumes: `DemoStore` from Task 2 (`./session.js`); `renderHomePage`, `renderResultPage`, `renderErrorPage` from Task 2 (`./pages.js`); `DigiLockerAdapter`, `generateCodeChallenge`, `generateCodeVerifier`, `generateState` from `@lockerstack/core`; `createSimulatorAdapter` from `@lockerstack/adapter-simulator` (test-only); `startSimulator`, `SimulatorHandle` from `simulator` (test-only).

This task needs a live simulator in its tests. `selfBaseUrl` only needs to be a syntactically valid URL for these tests (e.g. `http://localhost:9999`) — it never needs to actually be reachable here, since nothing in this task's tests follows a redirect back to it. Real end-to-end reachability is Task 4's job.

- [ ] **Step 1: Write the failing tests**

```ts
import { generateCodeChallenge, generateCodeVerifier, generateState } from '@lockerstack/core';
import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startSimulator, type SimulatorHandle } from 'simulator';
import { createApp } from './server.js';
import { createDemoStore } from './session.js';

describe('GET /start', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('redirects to the simulator authorize endpoint and stores a pending session', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/start?scenario=success');

    expect(res.status).toBe(302);
    const location = new URL(res.headers.get('location')!);
    expect(location.origin).toBe(simulator.url);
    expect(store.pending?.state).toBeTruthy();
    expect(location.searchParams.get('state')).toBe(store.pending?.state);
  });

  it('defaults to the success scenario when scenario is omitted', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/start');

    expect(res.status).toBe(302);
    expect(new URL(res.headers.get('location')!).searchParams.get('code')).toBeTruthy();
  });

  it('sets the simulator scenario via the control API before redirecting', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    await app.request('/start?scenario=denied');

    const probe = await fetch(
      new URL(
        '/public/oauth2/1/authorize?redirect_uri=https://example.com&state=s&client_id=c&code_challenge=cc',
        simulator.url,
      ),
      { redirect: 'manual' },
    );
    expect(new URL(probe.headers.get('location')!).searchParams.get('error')).toBe('access_denied');
  });
});

describe('GET /callback', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('renders the error page when the simulator redirected with an error', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request(
      '/callback?error=access_denied&error_description=User+denied+consent&state=s',
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('access_denied');
  });

  it('renders an error page when there is no pending session', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/callback?code=some-code&state=some-state');

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('state_mismatch');
  });

  it('renders an error page when state does not match the pending session', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    store.pending = { codeVerifier: 'v', state: 'expected-state', redirectUri: 'http://localhost:9999/callback' };
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request('/callback?code=some-code&state=wrong-state');

    expect(await res.text()).toContain('state_mismatch');
  });

  it('exchanges the code and renders the fetched user and documents on success', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();
    const redirectUri = 'http://localhost:9999/callback';
    store.pending = { codeVerifier: verifier, state, redirectUri };
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const authorizeUrl = new URL('/public/oauth2/1/authorize', simulator.url);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'demo-client',
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const res = await app.request(`/callback?code=${code}&state=${state}`);

    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('Simulated User');
    expect(body).toContain('PANCR');
  });

  it('renders an error page (not a 500) when the token_expired scenario makes getUser fail after a successful exchange', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const store = createDemoStore();
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const state = generateState();
    const redirectUri = 'http://localhost:9999/callback';

    await fetch(new URL('/__control/scenario', simulator.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: 'token_expired' }),
    });

    const authorizeUrl = new URL('/public/oauth2/1/authorize', simulator.url);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'demo-client',
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    store.pending = { codeVerifier: verifier, state, redirectUri };
    const app = createApp({
      adapter,
      simulatorBaseUrl: simulator.url,
      selfBaseUrl: 'http://localhost:9999',
      store,
    });

    const res = await app.request(`/callback?code=${code}&state=${state}`);

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('exchange_failed');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter demo-web test`
Expected: FAIL — `server.ts` does not exist.

- [ ] **Step 3: Implement `apps/demo-web/src/server.ts`**

```ts
import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateState,
  type DigiLockerAdapter,
} from '@lockerstack/core';
import { Hono } from 'hono';
import { renderErrorPage, renderHomePage, renderResultPage } from './pages.js';
import type { DemoStore } from './session.js';

export interface CreateDemoAppOptions {
  adapter: DigiLockerAdapter;
  simulatorBaseUrl: string;
  selfBaseUrl: string;
  store: DemoStore;
}

export function createApp(options: CreateDemoAppOptions): Hono
```

- `app.get('/', (c) => c.html(renderHomePage()))`.
- `app.get('/start', async (c) => { ... })`: read `const scenario = c.req.query('scenario') ?? 'success';`. `await fetch(new URL('/__control/scenario', options.simulatorBaseUrl), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scenario }) })`. Generate `const codeVerifier = generateCodeVerifier(); const codeChallenge = generateCodeChallenge(codeVerifier); const state = generateState(); const redirectUri = new URL('/callback', options.selfBaseUrl).toString();`. Set `options.store.pending = { codeVerifier, state, redirectUri };`. Call `const { url } = options.adapter.buildAuthorizationUrl({ clientId: 'demo-client', redirectUri, state, codeChallenge, purpose: 'Account verification demo', serviceName: 'LockerStack Demo' });` and `return c.redirect(url, 302);`.
- `app.get('/callback', async (c) => { ... })`: read `const error = c.req.query('error');`. If truthy, `return c.html(renderErrorPage(error, c.req.query('error_description')));`. Otherwise read `code`/`state` query params and `const pending = options.store.pending;`. If `!pending || !code || !state || pending.state !== state`, `return c.html(renderErrorPage('state_mismatch', 'The callback state did not match the pending session.'));`. Otherwise `options.store.pending = undefined;` then, inside a `try`: `const tokenSet = await options.adapter.exchangeCode({ code, state, codeVerifier: pending.codeVerifier, redirectUri: pending.redirectUri });` → `const user = await options.adapter.getUser(tokenSet.accessToken);` → `const documents = await options.adapter.listIssued(tokenSet.accessToken);` → `return c.html(renderResultPage(user, documents));`. In the `catch (err)`: `const message = err instanceof Error ? err.message : 'unknown error'; return c.html(renderErrorPage('exchange_failed', message));`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter demo-web test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/demo-web/src/server.ts apps/demo-web/src/server.test.ts
git commit -m "feat(demo-web): add createApp with /, /start and /callback routes"
```

---

### Task 4: startDemo(), CLI, barrel, coverage, and final verification

**Files:**
- Create: `apps/demo-web/src/start-demo.ts`
- Test: `apps/demo-web/src/start-demo.test.ts`
- Modify: `apps/demo-web/src/index.ts`
- Modify: `apps/demo-web/src/index.test.ts`
- Modify: `apps/demo-web/package.json`
- Create: `apps/demo-web/bin/start.js`

**Interfaces:**
- Produces: `interface StartDemoOptions { port?: number }`, `interface DemoHandle { url: string; close(): Promise<void> }`, `async function startDemo(options?: StartDemoOptions): Promise<DemoHandle>`.
- Consumes: `createApp` from Task 3 (`./server.js`); `createDemoStore` from Task 2 (`./session.js`); `createSimulatorAdapter` from `@lockerstack/adapter-simulator`; `startSimulator`, `SimulatorHandle` from `simulator`; `serve` from `@hono/node-server`.

- [ ] **Step 1: Write the failing tests**

`apps/demo-web/src/start-demo.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { startDemo } from './start-demo.js';

function randomPort(): number {
  return 20000 + Math.floor(Math.random() * 10000);
}

describe('startDemo', () => {
  it('boots on the configured port and serves the home page', async () => {
    const port = randomPort();
    const demo = await startDemo({ port });

    expect(demo.url).toBe(`http://localhost:${port}`);
    const res = await fetch(`${demo.url}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('SIMULATED');

    await demo.close();
  });

  it('completes a full click-through journey over real sockets', async () => {
    const port = randomPort();
    const demo = await startDemo({ port });

    const startRes = await fetch(`${demo.url}/start?scenario=success`, { redirect: 'manual' });
    expect(startRes.status).toBe(302);
    const authorizeLocation = startRes.headers.get('location')!;

    const authorizeRes = await fetch(authorizeLocation, { redirect: 'manual' });
    expect(authorizeRes.status).toBe(302);
    const callbackLocation = authorizeRes.headers.get('location')!;
    expect(callbackLocation.startsWith(demo.url)).toBe(true);

    const callbackRes = await fetch(callbackLocation);
    expect(callbackRes.status).toBe(200);
    const body = await callbackRes.text();
    expect(body).toContain('Simulated User');
    expect(body).toContain('PANCR');

    await demo.close();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter demo-web test`
Expected: FAIL — `start-demo.ts` does not exist.

- [ ] **Step 3: Implement `apps/demo-web/src/start-demo.ts`**

```ts
import { serve } from '@hono/node-server';
import { createSimulatorAdapter } from '@lockerstack/adapter-simulator';
import { startSimulator, type SimulatorHandle } from 'simulator';
import { createApp } from './server.js';
import { createDemoStore } from './session.js';

export interface StartDemoOptions {
  port?: number;
}

export interface DemoHandle {
  url: string;
  close(): Promise<void>;
}

export async function startDemo(options: StartDemoOptions = {}): Promise<DemoHandle>
```

Body: `const port = options.port ?? 3939; const selfBaseUrl = \`http://localhost:${port}\`;` (compute this *before* booting anything — the demo's own port is fixed and known upfront, unlike the embedded simulator's). `const simulator: SimulatorHandle = await startSimulator();` `const adapter = createSimulatorAdapter({ baseUrl: simulator.url });` `const store = createDemoStore();` `const app = createApp({ adapter, simulatorBaseUrl: simulator.url, selfBaseUrl, store });`. Return `new Promise((resolve) => { const server = serve({ fetch: app.fetch, port }, () => { resolve({ url: selfBaseUrl, close: () => new Promise<void>((res) => { server.close(() => { simulator.close().then(res); }); }) }); }); })`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter demo-web test`
Expected: PASS

- [ ] **Step 5: Rewrite `apps/demo-web/src/index.ts` as a barrel and extend its test**

`apps/demo-web/src/index.ts`:
```ts
export const DEMO_WEB_PACKAGE_NAME = 'demo-web';

export * from './session.js';
export * from './start-demo.js';
```

(`server.ts`/`pages.ts` stay internal — `createApp` and the page renderers are implementation detail, matching every prior app's barrel pattern.)

Replace the body of `apps/demo-web/src/index.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { createDemoStore, DEMO_WEB_PACKAGE_NAME, startDemo } from './index.js';

describe('public surface', () => {
  it('re-exports the session store and startDemo from the barrel', () => {
    expect(DEMO_WEB_PACKAGE_NAME).toBe('demo-web');
    expect(createDemoStore().pending).toBeUndefined();
    expect(typeof startDemo).toBe('function');
  });
});
```

Run: `pnpm --filter demo-web test` — Expected: PASS (this is a liveness check on existing exports, not new behavior; no RED step needed here).

- [ ] **Step 6: Add the CLI entry point**

`apps/demo-web/bin/start.js`:
```js
#!/usr/bin/env node
import { startDemo } from '../dist/index.js';

const port = process.env.PORT ? Number(process.env.PORT) : undefined;
const demo = await startDemo({ port });
console.log(`LockerStack demo (SIMULATED, not the real DigiLocker service) running at ${demo.url}`);
console.log('Open that URL in a browser and click "Connect to DigiLocker (Simulated)".');
```

Plain ESM JavaScript, not type-checked, depends on `dist/index.js` existing (only works after `pnpm --filter demo-web build`). No test for this file — it's a thin wrapper around `startDemo`, which is already fully tested.

- [ ] **Step 7: Add coverage reporting**

Add to `apps/demo-web/package.json` scripts: `"test:coverage": "vitest run --coverage"`. Run: `pnpm add -D --filter demo-web @vitest/coverage-v8` then `pnpm --filter demo-web test:coverage`.
Expected: overall line/branch coverage ≥85% (this plan's own call, matching `adapter-simulator`'s bar). If below that, add the missing test case(s) to the relevant existing test file.

- [ ] **Step 8: Run the full package and repo pipeline**

Run: `pnpm --filter demo-web build && pnpm --filter demo-web typecheck && pnpm lint && pnpm --filter demo-web test`
Expected: all succeed, zero Biome errors (non-null-assertion warnings in test code are acceptable, matching every prior plan).

- [ ] **Step 9: Commit**

```bash
git add apps/demo-web pnpm-lock.yaml
git commit -m "feat(demo-web): add startDemo(), CLI, and finalize public barrel export"
```
