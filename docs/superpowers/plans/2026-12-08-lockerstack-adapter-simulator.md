# @lockerstack/adapter-simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@lockerstack/adapter-simulator` — an HTTP-client implementation of the `DigiLockerAdapter` interface from `@lockerstack/core`, talking to a real running `simulator` instance (`apps/simulator`, already merged) instead of being in-process like `adapter-mock`.

**Architecture:** Independently-testable pure/async functions (`buildAuthorizationUrl`, `exchangeCode`, `getUser`, `listIssued`) are built first, each targeting one real simulator endpoint and validating its response with Zod. `createSimulatorAdapter(config)` assembles them — plus a no-op `revoke` and typed-rejection stubs for the 5 methods the Phase 1 simulator doesn't implement — into the full `DigiLockerAdapter` object only once every piece is proven.

**Tech Stack:** TypeScript 5 (strict, ESM), Zod, Vitest, tsup, Biome, pnpm workspace package `@lockerstack/adapter-simulator`, depending on `@lockerstack/core` (runtime) and `simulator` (devDependency only, to boot a real server in tests).

**Spec:** `docs/design.md` §7.1–§7.4 (real wire format), §8.2 (`DigiLockerAdapter` interface), §8.6 (error taxonomy), §8.7 ("PKCE is S256-only"); `CLAUDE.md` (Zod at network edges, everything injectable, adapters-not-forks, no new error types). The two packages this one calls into: `packages/core/src/adapter.ts` (the interface), `packages/core/src/types.ts` (`TokenSet`, `DigiLockerUser`, `IssuedDocument`, `AuthorizeInput`, `ExchangeInput`), and `apps/simulator/src/server.ts` (the real routes and response shapes this client must match exactly — read it before Task 3).

## Global Constraints

- TypeScript strict mode, ESM-only; tsconfig extends `tsconfig.base.json`, must not loosen `strict`/`noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`.
- Biome is the only lint/format tool.
- Vitest is the test runner. Tests that need a live server import `startSimulator`/`SimulatorHandle` from the `simulator` workspace package (devDependency only — never a runtime dependency of this package).
- No new error types: reuse `TokenInvalid` (non-2xx response carrying an `{error, error_description}` body), `SpecMismatch` (a response that doesn't parse as JSON, or parses but doesn't match the expected shape), `ConfigurationError` (a method the Phase 1 simulator doesn't implement yet).
- The HTTP client is injectable: every network call goes through an explicit `fetchImpl` parameter (or the `config.fetchImpl` field on the assembled adapter), defaulting to the global `fetch` — never an inline bare `fetch(...)` call with no way to substitute it.
- Every HTTP response body is validated with a Zod schema before any field is trusted — this package is the first one in the repo to actually do this (`apps/simulator`'s final review flagged the gap twice; don't repeat it here).
- **The `exactOptionalPropertyTypes` trap** (has bitten every plan so far in this project): a Zod `.optional()` field infers as `T | undefined`, which cannot be assigned directly into a position whose own optional field is declared as plain `T` (e.g. `LockerStackErrorOptions.upstreamErrorDescription?: string`). Build such objects by conditionally spreading the key — `...(x !== undefined ? { key: x } : {})` — never by assigning a `T | undefined` value straight into a `key?: T` slot.
- Depends on `@lockerstack/core` (runtime, `workspace:*`) and `zod` (runtime); `simulator` is a devDependency only (`workspace:*`).
- `baseUrl` is always explicit config, never discovered, guessed, or defaulted to a hardcoded port.

## Review Focus

- A non-2xx response from `/token`, `/user`, or `/files/issued` must become a `TokenInvalid` carrying the real upstream `error`/`error_description` losslessly — never a generic thrown `Error`, and never silently resolved as if it succeeded.
- `buildAuthorizationUrl` must hardcode `code_challenge_method=S256` itself, never take it from caller input — a caller shouldn't be able to accidentally request a weaker method through this adapter.
- The 5 not-yet-supported methods must reject with a typed `ConfigurationError` from *inside* the returned Promise (not throw synchronously outside one) — a caller using `.catch()` must see the same behavior as one using `await`/`try`.
- A response whose body doesn't parse as JSON at all, or parses but doesn't match the expected shape, must become a `SpecMismatch` — not an unhandled exception from `res.json()` itself, and not a `TypeError` from reading a field that turned out to be missing.
- The assembled adapter's `fetchImpl` default must actually reach every network call it makes — a caller supplying a custom `fetchImpl` must see it used by `exchangeCode`/`getUser`/`listIssued`, not bypassed by a stray direct call to the global `fetch`.

---

### Task 1: Package scaffold

**Files:**
- Create: `packages/adapter-simulator/package.json`
- Create: `packages/adapter-simulator/tsconfig.json`
- Create: `packages/adapter-simulator/src/index.ts`
- Test: `packages/adapter-simulator/src/index.test.ts`

**Interfaces:**
- Produces: a working `@lockerstack/adapter-simulator` workspace package, depending on `@lockerstack/core` (runtime) and `simulator` (devDependency), with `build`/`test`/`lint`/`typecheck` scripts.

- [ ] **Step 1: Create `packages/adapter-simulator/package.json`**

```json
{
  "name": "@lockerstack/adapter-simulator",
  "version": "0.1.0",
  "description": "HTTP-client implementation of the DigiLockerAdapter interface, talking to a real running LockerStack simulator instance.",
  "license": "Apache-2.0",
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": ["dist"],
  "scripts": {
    "build": "tsup src/index.ts --format esm --dts --clean --out-dir dist",
    "test": "vitest run",
    "lint": "biome check .",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@lockerstack/core": "workspace:*"
  },
  "devDependencies": {
    "simulator": "workspace:*"
  }
}
```

(`simulator` is declared directly here, not via `pnpm add`, to avoid the shell-glob expansion failure earlier plans' ledgers hit with scoped/workspace package specifiers.)

- [ ] **Step 2: Create `packages/adapter-simulator/tsconfig.json`**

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

Run: `pnpm add --filter @lockerstack/adapter-simulator zod`
Run: `pnpm add -D --filter @lockerstack/adapter-simulator vitest tsup typescript @types/node`
Run: `pnpm install` (from the repo root, to resolve the `@lockerstack/core`/`simulator` workspace links declared in Step 1)

- [ ] **Step 4: Create a placeholder entry point**

`packages/adapter-simulator/src/index.ts`:
```ts
export const ADAPTER_SIMULATOR_PACKAGE_NAME = '@lockerstack/adapter-simulator';
```

- [ ] **Step 5: Write a sanity test**

`packages/adapter-simulator/src/index.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { ADAPTER_SIMULATOR_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(ADAPTER_SIMULATOR_PACKAGE_NAME).toBe('@lockerstack/adapter-simulator');
  });
});
```

- [ ] **Step 6: Run the full pipeline**

Run: `pnpm --filter @lockerstack/adapter-simulator test && pnpm --filter @lockerstack/adapter-simulator typecheck && pnpm --filter @lockerstack/adapter-simulator build && pnpm lint`
Expected: all four succeed with no errors.

- [ ] **Step 7: Commit**

```bash
git add packages/adapter-simulator pnpm-lock.yaml
git commit -m "chore: scaffold @lockerstack/adapter-simulator package"
```

---

### Task 2: buildAuthorizationUrl

**Files:**
- Create: `packages/adapter-simulator/src/adapter.ts`
- Test: `packages/adapter-simulator/src/adapter.test.ts`

**Interfaces:**
- Produces: `interface SimulatorAdapterConfig { baseUrl: string; fetchImpl?: typeof fetch }`, `function buildAuthorizationUrl(baseUrl: string, input: AuthorizeInput): { url: string }`.
- Consumes: `AuthorizeInput` from `@lockerstack/core`.

No live simulator needed for this task — it's pure URL construction, no network call.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from './adapter.js';

describe('buildAuthorizationUrl', () => {
  it('builds a URL against the configured base, echoing every input field', () => {
    const { url } = buildAuthorizationUrl('http://localhost:9999', {
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('http://localhost:9999');
    expect(parsed.pathname).toBe('/public/oauth2/1/authorize');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('client_id')).toBe('client-1');
    expect(parsed.searchParams.get('redirect_uri')).toBe('https://app.example.com/callback');
    expect(parsed.searchParams.get('state')).toBe('state-1');
    expect(parsed.searchParams.get('code_challenge')).toBe('challenge-1');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('purpose')).toBe('Account verification');
    expect(parsed.searchParams.get('service_name')).toBe('Acme');
  });

  it('always sends code_challenge_method=S256, ignoring anything the caller might try to pass', () => {
    const { url } = buildAuthorizationUrl('http://localhost:9999', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    expect(new URL(url).searchParams.get('code_challenge_method')).toBe('S256');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: FAIL — `adapter.ts` does not exist.

- [ ] **Step 3: Implement `packages/adapter-simulator/src/adapter.ts`**

```ts
import type { AuthorizeInput } from '@lockerstack/core';

export interface SimulatorAdapterConfig {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export function buildAuthorizationUrl(baseUrl: string, input: AuthorizeInput): { url: string }
```

Build a `new URL('/public/oauth2/1/authorize', baseUrl)` and set `response_type=code`, `client_id=input.clientId`, `redirect_uri=input.redirectUri`, `state=input.state`, `code_challenge=input.codeChallenge`, `code_challenge_method=S256` (hardcoded literal, not from `input`), `purpose=input.purpose`, `service_name=input.serviceName` via `.searchParams.set(...)`. Return `{ url: url.toString() }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-simulator/src/adapter.ts packages/adapter-simulator/src/adapter.test.ts
git commit -m "feat(adapter-simulator): add buildAuthorizationUrl"
```

---

### Task 3: exchangeCode

**Files:**
- Modify: `packages/adapter-simulator/src/adapter.ts`
- Modify: `packages/adapter-simulator/src/adapter.test.ts`

**Interfaces:**
- Produces: `async function exchangeCode(baseUrl: string, input: ExchangeInput, fetchImpl: typeof fetch): Promise<TokenSet>`; a module-private `parseErrorAsTokenInvalid(res: Response, fallbackMessage: string): Promise<never>` helper that Task 4 also uses.
- Consumes: `ExchangeInput`, `TokenSet`, `TokenInvalid`, `SpecMismatch` from `@lockerstack/core`; `startSimulator`, `SimulatorHandle` from `simulator` (test-only); `generateCodeChallenge`, `generateCodeVerifier` from `@lockerstack/core` (test-only, to get a real issued code to exchange).

This task needs a live simulator — read `apps/simulator/src/server.ts`'s `/public/oauth2/2/token` route before writing the test, to match its exact success (`{access_token, expires_in, token_type}`) and failure (`{error: 'invalid_grant', error_description}`, HTTP 400) shapes.

- [ ] **Step 1: Write the failing tests**

Append to `packages/adapter-simulator/src/adapter.test.ts`:

```ts
import { generateCodeChallenge, generateCodeVerifier } from '@lockerstack/core';
import { afterEach, beforeEach } from 'vitest';
import { startSimulator, type SimulatorHandle } from 'simulator';
import { exchangeCode } from './adapter.js';

describe('exchangeCode', () => {
  let simulator: SimulatorHandle;

  beforeEach(async () => {
    simulator = await startSimulator();
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('exchanges a real code issued by the simulator for a TokenSet', async () => {
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const authorizeUrl = new URL(`${simulator.url}/public/oauth2/1/authorize`);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: 'https://app.example.com/callback',
      state: 's',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const tokenSet = await exchangeCode(
      simulator.url,
      { code, state: 's', codeVerifier: verifier, redirectUri: 'https://app.example.com/callback' },
      fetch,
    );

    expect(tokenSet.tokenType).toBe('Bearer');
    expect(typeof tokenSet.accessToken).toBe('string');
    expect(tokenSet.expiresIn).toBe(3600);
  });

  it('throws TokenInvalid carrying the upstream error when the code is unknown', async () => {
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'unknown-code', state: 's', codeVerifier: 'v', redirectUri: 'https://app.example.com/callback' },
        fetch,
      ),
    ).rejects.toMatchObject({ code: 'token_invalid', upstreamError: 'invalid_grant' });
  });

  it('throws SpecMismatch when a 200 response does not match the expected token shape', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: 'shape' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'spec_mismatch' });
  });

  it('throws SpecMismatch when a non-2xx response does not match the expected error shape', async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ unexpected: 'shape' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    await expect(
      exchangeCode(
        simulator.url,
        { code: 'any', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        fakeFetch,
      ),
    ).rejects.toMatchObject({ code: 'spec_mismatch' });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: FAIL — `exchangeCode` does not exist.

- [ ] **Step 3: Add `exchangeCode` to `packages/adapter-simulator/src/adapter.ts`**

```ts
import { SpecMismatch, TokenInvalid, type ExchangeInput, type TokenSet } from '@lockerstack/core';
import { z } from 'zod';

const tokenSuccessSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  token_type: z.literal('Bearer'),
});

const errorResponseSchema = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

async function parseErrorAsTokenInvalid(res: Response, fallbackMessage: string): Promise<never>

export async function exchangeCode(
  baseUrl: string,
  input: ExchangeInput,
  fetchImpl: typeof fetch,
): Promise<TokenSet>
```

`parseErrorAsTokenInvalid`: `try` to `await res.json()`; on a thrown parse error, `throw new SpecMismatch(\`simulator returned a non-JSON error response: ${fallbackMessage}\`)`. Otherwise `errorResponseSchema.safeParse(...)` the result; if `!parsed.success`, `throw new SpecMismatch(\`unexpected error response shape from simulator: ${fallbackMessage}\`)`. Else `throw new TokenInvalid(fallbackMessage, { upstreamError: parsed.data.error, ...(parsed.data.error_description !== undefined ? { upstreamErrorDescription: parsed.data.error_description } : {}) })` (see Global Constraints' `exactOptionalPropertyTypes` note for why the conditional spread, not a direct assignment).

`exchangeCode`: `POST` `new URL('/public/oauth2/2/token', baseUrl)` via `fetchImpl` with `content-type: application/x-www-form-urlencoded` and a `URLSearchParams({ grant_type: 'authorization_code', code: input.code, redirect_uri: input.redirectUri, code_verifier: input.codeVerifier }).toString()` body. If `!res.ok`, `return parseErrorAsTokenInvalid(res, 'authorization code exchange failed')`. Otherwise parse the JSON body the same try/catch way as the helper (on parse failure, `throw new SpecMismatch('simulator returned a non-JSON token response')`); run it through `tokenSuccessSchema.safeParse`; on failure `throw new SpecMismatch('unexpected token response shape from simulator')`; on success return `{ accessToken: parsed.data.access_token, expiresIn: parsed.data.expires_in, tokenType: parsed.data.token_type }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-simulator/src/adapter.ts packages/adapter-simulator/src/adapter.test.ts
git commit -m "feat(adapter-simulator): add exchangeCode"
```

---

### Task 4: getUser and listIssued

**Files:**
- Modify: `packages/adapter-simulator/src/adapter.ts`
- Modify: `packages/adapter-simulator/src/adapter.test.ts`

**Interfaces:**
- Produces: `async function getUser(baseUrl: string, accessToken: string, fetchImpl: typeof fetch): Promise<DigiLockerUser>`, `async function listIssued(baseUrl: string, accessToken: string, fetchImpl: typeof fetch): Promise<IssuedDocument[]>`.
- Consumes: `DigiLockerUser`, `IssuedDocument` from `@lockerstack/core`; `parseErrorAsTokenInvalid` from Task 3 (same file); `exchangeCode` from Task 3 (test-only, to get a real token to call these with).

Only the 3 required `DigiLockerUser` fields (`digilockerid`, `name`, `dob`) are parsed and returned for Phase 1 — the simulator's fixture doesn't set the optional ones (`gender`, `eaadhaar`, etc.), and adding them later is a small, additive change to `userResponseSchema` when it matters.

- [ ] **Step 1: Write the failing tests**

Append to `packages/adapter-simulator/src/adapter.test.ts`:

```ts
import { getUser, listIssued } from './adapter.js';

describe('getUser and listIssued', () => {
  let simulator: SimulatorHandle;
  let accessToken: string;

  beforeEach(async () => {
    simulator = await startSimulator();
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);
    const authorizeUrl = new URL(`${simulator.url}/public/oauth2/1/authorize`);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: 'https://app.example.com/callback',
      state: 's',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      purpose: 'Test',
      service_name: 'Test',
    }).toString();
    const authorizeRes = await fetch(authorizeUrl, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;
    const tokenSet = await exchangeCode(
      simulator.url,
      { code, state: 's', codeVerifier: verifier, redirectUri: 'https://app.example.com/callback' },
      fetch,
    );
    accessToken = tokenSet.accessToken;
  });

  afterEach(async () => {
    await simulator.close();
  });

  it('getUser returns the simulator fixture user', async () => {
    const user = await getUser(simulator.url, accessToken, fetch);
    expect(user.digilockerid).toBe('sim-dl-1');
    expect(user.name).toBe('Simulated User');
    expect(user.dob).toBe('01011990');
  });

  it('getUser throws TokenInvalid for an unknown access token', async () => {
    await expect(getUser(simulator.url, 'bogus-token', fetch)).rejects.toMatchObject({
      code: 'token_invalid',
      upstreamError: 'invalid_token',
    });
  });

  it('listIssued returns the simulator fixture documents', async () => {
    const docs = await listIssued(simulator.url, accessToken, fetch);
    expect(docs).toHaveLength(1);
    expect(docs[0]?.doctype).toBe('PANCR');
  });

  it('listIssued throws TokenInvalid for an unknown access token', async () => {
    await expect(listIssued(simulator.url, 'bogus-token', fetch)).rejects.toMatchObject({
      code: 'token_invalid',
      upstreamError: 'invalid_token',
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: FAIL — `getUser`/`listIssued` do not exist.

- [ ] **Step 3: Add `getUser` and `listIssued` to `packages/adapter-simulator/src/adapter.ts`**

```ts
import type { DigiLockerUser, IssuedDocument } from '@lockerstack/core';

const userResponseSchema = z.object({
  digilockerid: z.string(),
  name: z.string(),
  dob: z.string(),
});

const issuedDocumentSchema = z.object({
  name: z.string(),
  uri: z.string(),
  doctype: z.string(),
  issuerid: z.string(),
  issuer: z.string(),
  mime: z.string(),
});

const issuedDocumentsResponseSchema = z.array(issuedDocumentSchema);

export async function getUser(baseUrl: string, accessToken: string, fetchImpl: typeof fetch): Promise<DigiLockerUser>

export async function listIssued(baseUrl: string, accessToken: string, fetchImpl: typeof fetch): Promise<IssuedDocument[]>
```

Both: `GET` the relevant path (`/public/oauth2/1/user` or `/public/oauth2/2/files/issued`) via `fetchImpl` with header `authorization: Bearer ${accessToken}`. If `!res.ok`, `return parseErrorAsTokenInvalid(res, 'access token was rejected by the simulator')`. Otherwise parse JSON the same try/catch way as Task 3 (on parse failure throw `SpecMismatch` with a message naming which call failed). `getUser` validates with `userResponseSchema` and returns `{ digilockerid: parsed.data.digilockerid, name: parsed.data.name, dob: parsed.data.dob }` on success, `SpecMismatch` on schema failure. `listIssued` validates with `issuedDocumentsResponseSchema` and returns `parsed.data` directly on success (its fields are all required, so no `exactOptionalPropertyTypes` concern), `SpecMismatch` on schema failure.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-simulator/src/adapter.ts packages/adapter-simulator/src/adapter.test.ts
git commit -m "feat(adapter-simulator): add getUser and listIssued"
```

---

### Task 5: createSimulatorAdapter assembly

**Files:**
- Modify: `packages/adapter-simulator/src/adapter.ts`
- Modify: `packages/adapter-simulator/src/adapter.test.ts`

**Interfaces:**
- Produces: `function createSimulatorAdapter(config: SimulatorAdapterConfig): DigiLockerAdapter`.
- Consumes: `buildAuthorizationUrl`, `exchangeCode`, `getUser`, `listIssued` from Tasks 2–4 (same file); `DigiLockerAdapter`, `ConfigurationError` from `@lockerstack/core`.

- [ ] **Step 1: Write the failing tests**

Append to `packages/adapter-simulator/src/adapter.test.ts`:

```ts
import { ConfigurationError } from '@lockerstack/core';
import { createSimulatorAdapter } from './adapter.js';

describe('createSimulatorAdapter', () => {
  it('revoke resolves without making a network call', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: 'http://localhost:1' });
    await expect(adapter.revoke('some-token')).resolves.toBeUndefined();
  });

  it('getFile, getCertificateXml, getEAadhaarXml, pullDocument and meta.* all reject with ConfigurationError', async () => {
    const adapter = createSimulatorAdapter({ baseUrl: 'http://localhost:1' });
    await expect(adapter.getFile('at', 'uri')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.getCertificateXml('at', 'uri')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.getEAadhaarXml('at')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(
      adapter.pullDocument('at', { issuerId: 'i', docType: 'd', params: {}, consent: 'Y' }),
    ).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.meta.issuers()).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.meta.docTypes('org')).rejects.toBeInstanceOf(ConfigurationError);
    await expect(adapter.meta.params('org', 'doc')).rejects.toBeInstanceOf(ConfigurationError);
  });

  it('refresh is not implemented (optional on the interface)', () => {
    const adapter = createSimulatorAdapter({ baseUrl: 'http://localhost:1' });
    expect(adapter.refresh).toBeUndefined();
  });
});

describe('createSimulatorAdapter against a live simulator', () => {
  it('wires buildAuthorizationUrl, exchangeCode, getUser and listIssued through to the real endpoints', async () => {
    const simulator: SimulatorHandle = await startSimulator();
    const adapter = createSimulatorAdapter({ baseUrl: simulator.url });
    const verifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(verifier);

    const { url } = adapter.buildAuthorizationUrl({
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 's',
      codeChallenge: challenge,
      purpose: 'Test',
      serviceName: 'Test',
    });
    const authorizeRes = await fetch(url, { redirect: 'manual' });
    const code = new URL(authorizeRes.headers.get('location')!).searchParams.get('code')!;

    const tokenSet = await adapter.exchangeCode({
      code,
      state: 's',
      codeVerifier: verifier,
      redirectUri: 'https://app.example.com/callback',
    });
    const user = await adapter.getUser(tokenSet.accessToken);
    expect(user.digilockerid).toBe('sim-dl-1');
    const docs = await adapter.listIssued(tokenSet.accessToken);
    expect(docs.length).toBeGreaterThan(0);

    await simulator.close();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: FAIL — `createSimulatorAdapter` does not exist.

- [ ] **Step 3: Add `createSimulatorAdapter` to `packages/adapter-simulator/src/adapter.ts`**

```ts
import { ConfigurationError, type DigiLockerAdapter } from '@lockerstack/core';

function notSupported(method: string): Promise<never>

export function createSimulatorAdapter(config: SimulatorAdapterConfig): DigiLockerAdapter
```

`notSupported`: `return Promise.reject(new ConfigurationError(\`${method} is not supported by the Phase 1 simulator yet\`))`.

`createSimulatorAdapter`: destructure `const baseUrl = config.baseUrl; const fetchImpl = config.fetchImpl ?? fetch;`, then return an object literal with: `buildAuthorizationUrl: (input) => buildAuthorizationUrl(baseUrl, input)`, `exchangeCode: (input) => exchangeCode(baseUrl, input, fetchImpl)`, `async revoke() {}` (empty body — a comment noting the Phase 1 simulator has no `/revoke` endpoint yet is good practice but not required for the test to pass), `getUser: (accessToken) => getUser(baseUrl, accessToken, fetchImpl)`, `listIssued: (accessToken) => listIssued(baseUrl, accessToken, fetchImpl)`, `getFile: () => notSupported('getFile')`, `getCertificateXml: () => notSupported('getCertificateXml')`, `getEAadhaarXml: () => notSupported('getEAadhaarXml')`, `pullDocument: () => notSupported('pullDocument')`, and `meta: { issuers: () => notSupported('meta.issuers'), docTypes: () => notSupported('meta.docTypes'), params: () => notSupported('meta.params') }`. Do not include a `refresh` key at all (it is optional on `DigiLockerAdapter`; omitting it entirely is how `adapter.refresh` ends up `undefined`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-simulator/src/adapter.ts packages/adapter-simulator/src/adapter.test.ts
git commit -m "feat(adapter-simulator): assemble createSimulatorAdapter"
```

---

### Task 6: Barrel export, coverage, and final verification

**Files:**
- Modify: `packages/adapter-simulator/src/index.ts`
- Modify: `packages/adapter-simulator/src/index.test.ts`
- Modify: `packages/adapter-simulator/package.json`

**Interfaces:**
- Produces: the complete public surface of `@lockerstack/adapter-simulator`.
- Consumes: every export from Tasks 2–5.

- [ ] **Step 1: Extend the sanity test into a public-surface test**

Replace the body of `packages/adapter-simulator/src/index.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  ADAPTER_SIMULATOR_PACKAGE_NAME,
  buildAuthorizationUrl,
  createSimulatorAdapter,
} from './index.js';

describe('public surface', () => {
  it('re-exports the adapter functions and factory from the barrel', () => {
    expect(ADAPTER_SIMULATOR_PACKAGE_NAME).toBe('@lockerstack/adapter-simulator');
    expect(typeof buildAuthorizationUrl).toBe('function');
    expect(typeof createSimulatorAdapter).toBe('function');
    expect(typeof createSimulatorAdapter({ baseUrl: 'http://localhost:1' }).getUser).toBe('function');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: FAIL — `index.ts` doesn't re-export `adapter.js` yet.

- [ ] **Step 3: Rewrite `packages/adapter-simulator/src/index.ts` as a barrel**

```ts
export const ADAPTER_SIMULATOR_PACKAGE_NAME = '@lockerstack/adapter-simulator';

export * from './adapter.js';
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @lockerstack/adapter-simulator test`
Expected: PASS

- [ ] **Step 5: Add coverage reporting**

Add to `packages/adapter-simulator/package.json` scripts: `"test:coverage": "vitest run --coverage"`. Run: `pnpm add -D --filter @lockerstack/adapter-simulator @vitest/coverage-v8` then `pnpm --filter @lockerstack/adapter-simulator test:coverage`.
Expected: overall line/branch coverage ≥85% (this plan's own call, matching `adapter-mock`'s bar — this package is pure client logic with no HTTP-server plumbing, so it should clear `adapter-mock`'s bar rather than `apps/simulator`'s lower one). If below that, add the missing test case(s) to `adapter.test.ts`.

- [ ] **Step 6: Run the full package and repo pipeline**

Run: `pnpm --filter @lockerstack/adapter-simulator build && pnpm --filter @lockerstack/adapter-simulator typecheck && pnpm lint && pnpm --filter @lockerstack/adapter-simulator test`
Expected: all succeed, zero Biome errors (warnings from non-null assertions in test code, matching every prior plan's pattern, are acceptable).

- [ ] **Step 7: Commit**

```bash
git add packages/adapter-simulator pnpm-lock.yaml
git commit -m "feat(adapter-simulator): finalize public barrel export and verify coverage"
```
