# `@lockerstack/adapter-direct` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@lockerstack/adapter-direct`, a `DigiLockerAdapter` implementation that talks to the real, live DigiLocker service (BYOK) for `buildAuthorizationUrl`, `exchangeCode`, `getUser`, `listIssued`, mirroring `@lockerstack/adapter-simulator`'s shape with the real endpoint paths, field names, and a richer error-mapping table.

**Architecture:** One file (`adapter.ts`) exporting the four standalone functions plus `createDirectAdapter(config)`, following `adapter-simulator`'s exact pattern (`fetchOrUpstreamUnavailable`, `parseResponseBody`, Zod schemas at the boundary). A local fake HTTP server (plain `node:http`) stands in for DigiLocker in tests, since there is no sandbox and no live credentials.

**Tech Stack:** TypeScript strict/ESM, Zod, Vitest, tsup, Biome. Depends only on `@lockerstack/core` (workspace) and `zod`.

**Spec:** `docs/superpowers/specs/2026-12-08-adapter-direct-design.md`

## Global Constraints

- TypeScript strict/ESM, extends `tsconfig.base.json`.
- `client_secret` is a constructor/config arg, never logged, used only in the HTTP Basic auth header.
- Every response is validated at the boundary with Zod (`SpecMismatch` on a schema failure).
- Default `baseUrl`: `https://digilocker.meripehchaan.gov.in` (production host; no sandbox URL exists per the spec).
- `exchangeCode` uses `POST /public/oauth2/2/token` (v2) only this round — v1 is explicitly out of scope.
- `getFile`, `getCertificateXml`, `getEAadhaarXml`, `pullDocument`, `meta.*`, `refresh` are stubbed with `ConfigurationError`/`undefined` exactly like `adapter-simulator` does today.
- `code_challenge_method` is always `S256` — never configurable.
- This package is **spec-conformant, unverified** — comment that status at the point any genuinely-guessed behavior (the `listIssued` envelope shape, the token request body's `client_id`, `token_type` case-insensitivity) is implemented, per CLAUDE.md's spec-pinned rule.

## Review Focus

- **A `530`/`5xx` response with a non-JSON body** (an HTML gateway page, a timeout page from a proxy) — must raise `UpstreamUnavailable`, not `SpecMismatch`; a malformed 5xx is an outage, not a shape violation. Covered in Task 2.
- **`listIssued` receiving the enveloped `{ items: [...] }` shape** instead of a bare array — must still resolve to a flat `IssuedDocument[]`, not throw `SpecMismatch` on the one shape the real service is reported to actually use. Covered in Task 3.
- **`getUser` receiving explicit `null` for an optional field** (e.g. `email: null`) rather than the field being absent — must normalize to `undefined` on `DigiLockerUser`, not throw `SpecMismatch` or leak `null` into a `string | undefined` field. Covered in Task 3.
- **`token_type` arriving as `"bearer"` (lowercase)** instead of `"Bearer"` — per `docs/open-questions.md` #9's note on spec sample typos; must still resolve to the literal `'Bearer'` on `TokenSet`, not throw. Covered in Task 2.
- **A `400 invalid_client` response during token exchange** — must raise `ConfigurationError` (the caller's own credentials/setup is wrong), not `TokenInvalid` (which would wrongly suggest the *token*, not the *client*, is the problem, making a caller mis-debug their config as a runtime auth failure). Covered in Task 2.

---

## Task 1: Package scaffolding + `buildAuthorizationUrl`

**Files:**
- Create: `packages/adapter-direct/package.json`
- Create: `packages/adapter-direct/tsconfig.json`
- Create: `packages/adapter-direct/src/adapter.ts`
- Create: `packages/adapter-direct/src/adapter.test.ts`
- Create: `packages/adapter-direct/src/index.ts`
- Create: `packages/adapter-direct/src/index.test.ts`

**Interfaces:**
- Produces: `export function buildAuthorizationUrl(baseUrl: string, input: AuthorizeInput): { url: string }` in `adapter.ts` (types from `@lockerstack/core`).

- [ ] **Step 1: Scaffold `package.json`, `tsconfig.json`** following `packages/adapter-simulator/package.json`/`tsconfig.json` exactly: name `@lockerstack/adapter-direct`, description "HTTP-client implementation of the DigiLockerAdapter interface, talking to the real, live DigiLocker service (BYOK). Spec-conformant, unverified against live DigiLocker — see docs/design.md §15/§17.", dependencies `@lockerstack/core: workspace:*` and `zod` at the version pinned in `packages/adapter-simulator/package.json`; devDependencies `@types/node`, `@vitest/coverage-v8`, `tsup`, `typescript`, `vitest` at the same versions used elsewhere. Same `build`/`test`/`test:coverage`/`lint`/`typecheck` scripts.

- [ ] **Step 2: Write the failing test** in `packages/adapter-direct/src/adapter.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildAuthorizationUrl } from './adapter.js';

describe('buildAuthorizationUrl', () => {
  it('builds a URL against the real authorize endpoint with every required field', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'client-1',
      redirectUri: 'https://app.example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme',
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://digilocker.meripehchaan.gov.in');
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

  it('echoes optional fields only when present, with the documented param names', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
      scope: 'openid',
      acr: 'pan',
      reqDoctype: ['PANCR', 'DRVLC'],
      consentValidTill: 1700000000,
      prompt: 'login_mobile',
      loginHint: '9999999999',
      dlFlow: 'signup',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('scope')).toBe('openid');
    expect(parsed.searchParams.get('acr')).toBe('pan');
    expect(parsed.searchParams.get('req_doctype')).toBe('PANCR,DRVLC');
    expect(parsed.searchParams.get('consent_valid_till')).toBe('1700000000');
    expect(parsed.searchParams.get('prompt')).toBe('login_mobile');
    expect(parsed.searchParams.get('login_hint')).toBe('9999999999');
    expect(parsed.searchParams.get('dl_flow')).toBe('signup');
  });

  it('omits optional fields entirely when absent', () => {
    const { url } = buildAuthorizationUrl('https://digilocker.meripehchaan.gov.in', {
      clientId: 'c',
      redirectUri: 'https://example.com',
      state: 's',
      codeChallenge: 'cc',
      purpose: 'Test',
      serviceName: 'Test',
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.has('scope')).toBe(false);
    expect(parsed.searchParams.has('req_doctype')).toBe(false);
  });
});
```

- [ ] **Step 2b: Run test to verify it fails** — `pnpm --filter @lockerstack/adapter-direct test`. Expected: FAIL, `./adapter.js` not found.

- [ ] **Step 3: Implement `buildAuthorizationUrl` in `packages/adapter-direct/src/adapter.ts`.** Path `/public/oauth2/1/authorize` on `baseUrl`. Set `response_type=code`, `client_id`, `redirect_uri`, `state`, `code_challenge`, `code_challenge_method=S256`, `purpose`, `service_name` unconditionally. Set `scope`, `acr`, `prompt`, `login_hint`, `dl_flow` only when the corresponding `AuthorizeInput` field is present. Set `req_doctype` only when `input.reqDoctype` is present, joined with `,`. Set `consent_valid_till` only when `input.consentValidTill` is present, as `String(input.consentValidTill)`.

- [ ] **Step 4: Run test to verify it passes.** Expected: PASS.

- [ ] **Step 5: Create `packages/adapter-direct/src/index.ts`** re-exporting `./adapter.js`, and `index.test.ts` with a smoke test (`expect(typeof buildAuthorizationUrl).toBe('function')`), matching every other package's `index.test.ts` pattern.

- [ ] **Step 6: Run `pnpm --filter @lockerstack/adapter-direct build && pnpm --filter @lockerstack/adapter-direct typecheck`.** Expected: both succeed. (Run `pnpm install` from the repo root first if the new package isn't yet linked.)

- [ ] **Step 7: Commit.**

```bash
git add packages/adapter-direct
git commit -m "feat(adapter-direct): scaffold package, add buildAuthorizationUrl"
```

---

## Task 2: Fake DigiLocker test server + `exchangeCode`

**Files:**
- Create: `packages/adapter-direct/src/test-server.ts`
- Create: `packages/adapter-direct/src/adapter.test.ts` (append)
- Modify: `packages/adapter-direct/src/adapter.ts` (add `exchangeCode`, error-mapping helpers)

**Interfaces:**
- Produces: `export interface FakeDigiLockerServer { url: string; close(): Promise<void>; }` and `export function startFakeDigiLocker(routes: FakeRoutes): Promise<FakeDigiLockerServer>` in `test-server.ts`, where `FakeRoutes` is a simple `Record<string, (req, res) => void>`-style map keyed by `"METHOD /path"` (implementer's choice of exact shape — this is test infrastructure, not public API, so no further pinning needed beyond "test files can register a canned JSON response, status, and headers per route, and assert on the request received").
- Produces: `export async function exchangeCode(baseUrl: string, input: ExchangeInput, clientId: string, clientSecret: string, fetchImpl: typeof fetch): Promise<TokenSet>` in `adapter.ts`.
- Produces for Task 3: `export function mapErrorResponse(res: Response, body: unknown, context: string): LockerStackError` (or equivalent internal helper covering the Review Focus error-mapping table — exact name is the implementer's call, but it must be reused by `getUser`/`listIssued` in Task 3, so name it clearly and export it from `adapter.ts` even if not re-exported from `index.ts`).

- [ ] **Step 1: Implement `startFakeDigiLocker` in `packages/adapter-direct/src/test-server.ts`** using `node:http`'s `createServer`, listening on an ephemeral port (`listen(0)`), returning `{ url: 'http://localhost:<port>', close }`. This stands in for the live DigiLocker service in every subsequent test — real DigiLocker is unreachable in CI per the design doc.

- [ ] **Step 2: Write the failing tests**, appended to `packages/adapter-direct/src/adapter.test.ts`, using `startFakeDigiLocker` to return the exact v2 token response shape from `docs/design.md` §7.2 (`access_token`, `expires_in`, `token_type`, `scope`, `id_token`, `consent_valid_till`, `mobile`, `purpose`):

```ts
import { startFakeDigiLocker } from './test-server.js';

describe('exchangeCode', () => {
  it('exchanges a code via POST /public/oauth2/2/token with Basic auth and maps every TokenSet field', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          access_token: 'at-1', expires_in: 3600, token_type: 'Bearer',
          scope: 'openid', id_token: 'jwt-1', consent_valid_till: 1700000000,
          mobile: '9999999999', purpose: 'Account verification',
        }));
      },
    });
    try {
      const tokenSet = await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1', 'secret-1', fetch,
      );
      expect(tokenSet).toEqual({
        accessToken: 'at-1', expiresIn: 3600, tokenType: 'Bearer',
        scope: 'openid', idToken: 'jwt-1', consentValidTill: 1700000000,
        mobile: '9999999999', purpose: 'Account verification',
      });
    } finally {
      await server.close();
    }
  });

  it('normalizes a lowercase token_type to the literal Bearer', async () => {
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'at-1', expires_in: 3600, token_type: 'bearer' }));
      },
    });
    try {
      const tokenSet = await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1', 'secret-1', fetch,
      );
      expect(tokenSet.tokenType).toBe('Bearer');
    } finally {
      await server.close();
    }
  });

  it('sends client_id in the body and a Basic auth header built from clientId/clientSecret', async () => {
    let capturedAuth: string | undefined;
    let capturedBody = '';
    const server = await startFakeDigiLocker({
      'POST /public/oauth2/2/token': (req, res) => {
        capturedAuth = req.headers.authorization;
        req.on('data', (chunk) => { capturedBody += chunk; });
        req.on('end', () => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ access_token: 'at-1', expires_in: 3600, token_type: 'Bearer' }));
        });
      },
    });
    try {
      await exchangeCode(
        server.url,
        { code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' },
        'client-1', 'secret-1', fetch,
      );
      expect(capturedAuth).toBe(`Basic ${Buffer.from('client-1:secret-1').toString('base64')}`);
      expect(capturedBody).toContain('client_id=client-1');
    } finally {
      await server.close();
    }
  });

  it('throws TokenInvalid for 401 invalid_token', async () => {/* status 401, body {error: 'invalid_token'} → rejects.toMatchObject({ code: 'token_invalid' }) */});
  it('throws TokenInvalid for 400 invalid_grant', async () => {/* status 400, body {error: 'invalid_grant'} → code: 'token_invalid' */});
  it('throws ConfigurationError for 400 invalid_client', async () => {/* status 400, body {error: 'invalid_client'} → code: 'configuration_error' */});
  it('throws ConfigurationError for 400 invalid_grant_type', async () => {/* status 400, body {error: 'invalid_grant_type'} → code: 'configuration_error' */});
  it('throws UpstreamUnavailable for a 530 response', async () => {/* status 530, body {error: 'partner_service_unresponsive'} → code: 'upstream_unavailable', httpStatus: 530 */});
  it('throws UpstreamUnavailable for a 500 with a non-JSON body', async () => {/* status 500, body 'Internal Server Error' (not JSON) → code: 'upstream_unavailable' */});
  it('throws SpecMismatch for a 400 with a non-JSON body', async () => {/* status 400, body 'nope' → code: 'spec_mismatch' */});
  it('throws SpecMismatch for a 200 response that fails the token schema', async () => {/* status 200, body {unexpected: 'shape'} → code: 'spec_mismatch' */});
  it('wraps a rejected fetchImpl in UpstreamUnavailable', async () => {/* fetchImpl that throws → code: 'upstream_unavailable' */});
});
```

Fill in the six commented-out test bodies following the pattern of the fully-written tests above and `adapter-simulator`'s existing error-path tests (`packages/adapter-simulator/src/adapter.test.ts`) — same `startFakeDigiLocker`/fake-fetch structure, different status/body per case, asserting via `rejects.toMatchObject({ code: ... })` and, where noted, `httpStatus`.

- [ ] **Step 3: Run tests to verify they fail.** Expected: FAIL, `exchangeCode`/`./test-server.js` not found.

- [ ] **Step 4: Implement the error-mapping helper and `exchangeCode` in `packages/adapter-direct/src/adapter.ts`**, per the Global Constraints' error table:
  - A `parseJsonBody`/`parseResponseBody` pair identical in shape to `adapter-simulator`'s (copy, don't abstract across packages — see design doc's anti-goal on not inventing cross-package abstractions this round).
  - A `mapErrorResponse(res, context)` async helper: if `res.status >= 500`, try to parse JSON; on parse failure or on success, throw `UpstreamUnavailable(context, res.status, { upstreamError: parsed?.error })` (status alone is enough to classify as an outage, per Review Focus). If `res.status < 500`: try to parse `{ error, error_description }`; on parse failure, throw `SpecMismatch`; on success, switch on `parsed.error`: `'invalid_token'` → `TokenInvalid`; `'insufficient_scope'` → `InsufficientScope`; `'invalid_client'` or `'invalid_grant_type'` → `ConfigurationError`; anything else (including `'invalid_grant'`) → `TokenInvalid` with `upstreamError: parsed.error`.
  - `exchangeCode(baseUrl, input, clientId, clientSecret, fetchImpl)`: `POST /public/oauth2/2/token`, `content-type: application/x-www-form-urlencoded`, `authorization: Basic <base64(clientId:clientSecret)>`, body `grant_type=authorization_code&client_id=<clientId>&code=<input.code>&redirect_uri=<input.redirectUri>&code_verifier=<input.codeVerifier>`. On `!res.ok`, `throw await mapErrorResponse(res, 'authorization code exchange failed')`. On success, parse with a Zod schema requiring `access_token: z.string()`, `expires_in: z.number()`, `token_type: z.string()` (not a literal — normalize separately) and optional `scope`/`id_token`/`consent_valid_till`/`mobile`/`purpose`; map to `TokenSet` with `tokenType: parsed.token_type.toLowerCase() === 'bearer' ? 'Bearer' : parsed.token_type as 'Bearer'` (comment that a non-"bearer" value here would itself be a live-verification finding) and the optional fields included only when present (respecting `exactOptionalPropertyTypes`).

- [ ] **Step 5: Run tests to verify they pass.** Expected: PASS.

- [ ] **Step 6: Run `pnpm --filter @lockerstack/adapter-direct typecheck`.** Expected: succeeds.

- [ ] **Step 7: Commit.**

```bash
git add packages/adapter-direct
git commit -m "feat(adapter-direct): add fake test server and exchangeCode"
```

---

## Task 3: `getUser`, `listIssued`, `createDirectAdapter`, changeset

**Files:**
- Modify: `packages/adapter-direct/src/adapter.ts` (add `getUser`, `listIssued`, `createDirectAdapter`)
- Modify: `packages/adapter-direct/src/adapter.test.ts` (append)
- Modify: `packages/adapter-direct/src/index.ts` (final export list)
- Create: `.changeset/<name>.md`
- Modify: `README.md` (add `@lockerstack/adapter-direct` row, flip to "✅ built")

**Interfaces:**
- Consumes: `mapErrorResponse`, `parseResponseBody`, `startFakeDigiLocker` from Tasks 1–2.
- Produces: `export async function getUser(baseUrl: string, accessToken: string, fetchImpl: typeof fetch): Promise<DigiLockerUser>`.
- Produces: `export async function listIssued(baseUrl: string, accessToken: string, fetchImpl: typeof fetch): Promise<IssuedDocument[]>`.
- Produces: `export interface DirectAdapterConfig { clientId: string; clientSecret: string; baseUrl?: string; fetchImpl?: typeof fetch; logger?: (level: 'info' | 'error', message: string) => void; }` and `export function createDirectAdapter(config: DirectAdapterConfig): DigiLockerAdapter`.

- [ ] **Step 1: Write the failing tests**, appended to `adapter.test.ts`:

```ts
describe('getUser', () => {
  it('fetches from GET /public/oauth2/1/user with a Bearer header and maps every documented field', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/1/user': (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          digilockerid: 'dl-1', name: 'Real User', dob: '01011990',
          gender: 'M', eaadhaar: 'Y', reference_key: 'rk-1',
          mobile: '9999999999', picture: 'https://x', email: 'u@example.com',
        }));
      },
    });
    try {
      const user = await getUser(server.url, 'at-1', fetch);
      expect(user).toEqual({
        digilockerid: 'dl-1', name: 'Real User', dob: '01011990',
        gender: 'M', eaadhaar: 'Y', referenceKey: 'rk-1',
        mobile: '9999999999', picture: 'https://x', email: 'u@example.com',
      });
    } finally {
      await server.close();
    }
  });

  it('normalizes null optional fields to undefined instead of throwing', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/1/user': (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ digilockerid: 'dl-1', name: 'Real User', dob: '01011990', email: null }));
      },
    });
    try {
      const user = await getUser(server.url, 'at-1', fetch);
      expect(user.email).toBeUndefined();
    } finally {
      await server.close();
    }
  });

  it('throws TokenInvalid for a 401 invalid_token response', async () => {/* mirrors exchangeCode's equivalent test */});
});

describe('listIssued', () => {
  it('returns a flat array when the response is a bare array', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/2/files/issued': (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify([
          { name: 'PAN', uri: 'u', doctype: 'PANCR', issuerid: 'IN001', issuer: 'ITD', mime: 'application/pdf' },
        ]));
      },
    });
    try {
      const docs = await listIssued(server.url, 'at-1', fetch);
      expect(docs).toHaveLength(1);
      expect(docs[0]?.doctype).toBe('PANCR');
    } finally {
      await server.close();
    }
  });

  it('returns a flat array when the response is an { items } envelope', async () => {
    const server = await startFakeDigiLocker({
      'GET /public/oauth2/2/files/issued': (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          items: [{ name: 'PAN', uri: 'u', doctype: 'PANCR', issuerid: 'IN001', issuer: 'ITD', mime: 'application/pdf' }],
        }));
      },
    });
    try {
      const docs = await listIssued(server.url, 'at-1', fetch);
      expect(docs).toHaveLength(1);
      expect(docs[0]?.doctype).toBe('PANCR');
    } finally {
      await server.close();
    }
  });
});

describe('createDirectAdapter', () => {
  it('defaults baseUrl to the production host', async () => {
    // buildAuthorizationUrl's returned url should start with
    // https://digilocker.meripehchaan.gov.in when no baseUrl is configured
    const adapter = createDirectAdapter({ clientId: 'c', clientSecret: 's' });
    const { url } = adapter.buildAuthorizationUrl({
      clientId: 'c', redirectUri: 'https://example.com', state: 's',
      codeChallenge: 'cc', purpose: 'Test', serviceName: 'Test',
    });
    expect(url.startsWith('https://digilocker.meripehchaan.gov.in')).toBe(true);
  });

  it('calls an injected logger once at creation time with the unverified-status notice', () => {
    const calls: Array<[string, string]> = [];
    createDirectAdapter({
      clientId: 'c', clientSecret: 's',
      logger: (level, message) => calls.push([level, message]),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toContain('unverified');
  });

  it('getFile, getCertificateXml, getEAadhaarXml, pullDocument and meta.* all reject with ConfigurationError', async () => {
    const adapter = createDirectAdapter({ clientId: 'c', clientSecret: 's' });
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

  it('refresh and revoke are not implemented (optional/no-op on the interface)', async () => {
    const adapter = createDirectAdapter({ clientId: 'c', clientSecret: 's' });
    expect(adapter.refresh).toBeUndefined();
    await expect(adapter.revoke('some-token')).resolves.toBeUndefined();
  });
});
```

(Add `import { ConfigurationError } from '@lockerstack/core';` to the test file's imports if not already present from an earlier task.)

- [ ] **Step 2: Run tests to verify they fail.** Expected: FAIL, `getUser`/`listIssued`/`createDirectAdapter` not found.

- [ ] **Step 3: Implement `getUser` in `adapter.ts`.** `GET /public/oauth2/1/user` on `baseUrl`, header `authorization: Bearer <accessToken>`. On `!res.ok`, `throw await mapErrorResponse(res, 'access token was rejected (getUser)')`. Zod schema: `digilockerid`/`name`/`dob` required strings; `gender`/`eaadhaar`/`reference_key`/`mobile`/`picture`/`email` each `z.string().nullable().optional()`. Map `reference_key` → `referenceKey`; convert every `null` to `undefined` before constructing the `DigiLockerUser` (respecting `exactOptionalPropertyTypes` — include a key only when its value is a defined string).

- [ ] **Step 4: Implement `listIssued` in `adapter.ts`.** `GET /public/oauth2/2/files/issued` on `baseUrl`, same Bearer header and error path (context: `'access token was rejected (listIssued)'`). Zod schema: `z.union([z.array(issuedDocumentSchema), z.object({ items: z.array(issuedDocumentSchema) })])`, where `issuedDocumentSchema` has the same five required string fields `adapter-simulator` already defines (`name`, `uri`, `doctype`, `issuerid`, `issuer`, `mime`). Normalize: `Array.isArray(parsed) ? parsed : parsed.items`.

- [ ] **Step 5: Implement `DirectAdapterConfig`, `createDirectAdapter` in `adapter.ts`.** `baseUrl` defaults to `'https://digilocker.meripehchaan.gov.in'`; `fetchImpl` defaults to global `fetch`. On creation, if `config.logger` is set, call it once: `config.logger('info', 'adapter-direct is unverified against the live DigiLocker service — see docs/design.md §15/§17')`. Returned adapter: `buildAuthorizationUrl`/`exchangeCode`/`getUser`/`listIssued` delegate to the standalone functions (passing `config.clientId`/`config.clientSecret` into `exchangeCode`); `revoke` is a no-op async function (comment: no exercised caller yet, same as `adapter-simulator`); `refresh` is omitted entirely (optional on the interface); `getFile`/`getCertificateXml`/`getEAadhaarXml`/`pullDocument`/`meta.{issuers,docTypes,params}` all call a `notSupported(method)` helper identical to `adapter-simulator`'s, with the message `` `${method} is not supported by adapter-direct yet` ``.

- [ ] **Step 6: Run tests to verify they pass.** Expected: PASS.

- [ ] **Step 7: Finalize `packages/adapter-direct/src/index.ts`** — export everything public from `adapter.ts` (`buildAuthorizationUrl`, `exchangeCode`, `getUser`, `listIssued`, `createDirectAdapter`, `DirectAdapterConfig`) and from `test-server.ts` is **not** exported from `index.ts` (test-only infrastructure).

- [ ] **Step 8: Run full package check** — `pnpm --filter @lockerstack/adapter-direct build && pnpm --filter @lockerstack/adapter-direct test && pnpm --filter @lockerstack/adapter-direct lint && pnpm --filter @lockerstack/adapter-direct typecheck`. Expected: all succeed.

- [ ] **Step 9: Add a changeset** at `.changeset/<name>.md` for `"@lockerstack/adapter-direct": minor`, describing `createDirectAdapter` and noting its unverified-against-live status.

- [ ] **Step 10: Update root `README.md`'s package table** — add `@lockerstack/adapter-direct` marked `✅ built (unverified against live DigiLocker)`.

- [ ] **Step 11: Run the full workspace regression** — `pnpm build && pnpm test && pnpm lint && pnpm typecheck` from the repo root. Expected: all succeed, including every previously-built package.

- [ ] **Step 12: Commit.**

```bash
git add packages/adapter-direct README.md .changeset
git commit -m "feat(adapter-direct): add getUser, listIssued, createDirectAdapter, changeset"
```
