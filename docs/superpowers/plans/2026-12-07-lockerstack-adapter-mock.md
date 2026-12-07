# @lockerstack/adapter-mock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@lockerstack/adapter-mock` — an in-process, deterministic implementation of the `DigiLockerAdapter` interface from `@lockerstack/core`, for fast unit tests with zero network calls and zero secrets.

**Architecture:** One factory function, `createMockAdapter(config?)`, returns an object satisfying `DigiLockerAdapter`. Fixtures (user, tokens, documents, files, issuers, etc.) are supplied at construction with sane defaults; a single `scenario` field selects which typed `@lockerstack/core` error (if any) the relevant methods throw. No control API, no mutable state after construction — this is the "mock" mode from `docs/design.md` §5, not the future `simulator` package (which gets the control API, HTTP surface, and full scenario list in §9).

**Scope decision carried from brainstorming:** of the simulator's full scenario list (§9), only 7 map onto `DigiLockerAdapter` methods with an existing `@lockerstack/core` error class: `token_invalid`, `insufficient_scope`, `consent_expired`, `hmac_mismatch`, `pull_pending`, `upstream_unavailable`, plus `success`. `denied`/`cancelled` are redirect-time outcomes the session state machine handles without ever calling the adapter (there is no `code` to exchange). `uri_exists`/`record_not_found`/`aadhaar_not_linked`/`aadhaar_not_available` have no dedicated error class in core yet — out of scope for this package; add them to core's error taxonomy first if a later package needs them.

**Tech Stack:** TypeScript 5 (strict, ESM), Vitest, tsup, Biome, pnpm workspace package `@lockerstack/adapter-mock`, depending on `@lockerstack/core` via `workspace:*`.

**Spec:** `docs/design.md` §5 (modes), §6 (packages), §7.5 (meta APIs are signed with client secret, not bearer token — no `accessToken` parameter), §7.7 (error codes, incl. `pull_response_pending` being "not a failure"), §8.2 (adapter interface), §8.6 (error taxonomy), §9 (simulator scenarios, for naming precedent only — see scope decision above), §14 (roadmap). Also `CLAUDE.md` and the already-merged `@lockerstack/core` package at `packages/core/src/` (read `adapter.ts`, `types.ts`, `errors.ts` for the exact interface and error classes this plan implements against).

## Global Constraints

- TypeScript strict mode, ESM-only (`"type": "module"`); tsconfig extends `tsconfig.base.json`, must not loosen `strict`, `noUncheckedIndexedAccess`, or `exactOptionalPropertyTypes`.
- Biome is the only lint/format tool (repo-root config already covers this package).
- Vitest is the test runner.
- Conventional Commits enforced by commitlint; husky `pre-commit` runs `biome check --staged`.
- No new error types: every thrown error is one of the 14 existing `LockerStackError` subclasses already exported by `@lockerstack/core` — this package adds none.
- No `Clock` dependency: nothing in this package reads or depends on the current time (unlike `core`'s `SessionMachine`), so none of its functions take a `Clock` parameter. This is a deliberate scope decision, not an oversight — note it if a reviewer asks why "everything injectable" doesn't apply here.
- No persistence beyond what's explicitly passed into `createMockAdapter`'s `config` argument; no module-level mutable state.
- Depends on `@lockerstack/core` via `workspace:*` — this package has exactly one runtime dependency.
- No real network calls anywhere in this package's code, ever — that is the entire point of "mock" versus the future "simulator".

## Review Focus

- `getFile`/`getCertificateXml`/`getEAadhaarXml`/`pullDocument` must throw `DocumentNotFound` (not return `undefined`, not throw a generic `TypeError`) for a uri/issuer+docType pair that isn't in the configured fixtures.
- `buildAuthorizationUrl` must never throw, even under the `upstream_unavailable` scenario — it is local URL construction with no network call, the one method genuinely exempt from every scenario.
- `meta.issuers`/`meta.docTypes`/`meta.params` must **not** be affected by `token_invalid`/`insufficient_scope`/`consent_expired`, since the real `DigiLockerAdapter.meta` methods take no `accessToken` parameter at all (signed with client secret per §7.5) — a naive implementation might gate everything uniformly through one shared check.
- `pullDocument` under `pull_pending` must throw the typed `PullPending` error (§7.7: "not a failure", informational), not silently return a success-shaped `{ uri }`.
- `createMockAdapter()` called with **no** config at all must still produce a fully working adapter with sane defaults (a default user, a default Bearer token, empty lists) — the common case for a quick unit test.

---

### Task 1: Package scaffold

**Files:**
- Create: `packages/adapter-mock/package.json`
- Create: `packages/adapter-mock/tsconfig.json`
- Create: `packages/adapter-mock/src/index.ts`
- Test: `packages/adapter-mock/src/index.test.ts`

**Interfaces:**
- Produces: a working `@lockerstack/adapter-mock` workspace package, depending on `@lockerstack/core` via `workspace:*`, with `build`/`test`/`lint`/`typecheck` scripts.

- [ ] **Step 1: Create `packages/adapter-mock/package.json`**

```json
{
  "name": "@lockerstack/adapter-mock",
  "version": "0.1.0",
  "description": "In-process mock implementation of the DigiLockerAdapter interface for fast, deterministic unit tests.",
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
  }
}
```

- [ ] **Step 2: Create `packages/adapter-mock/tsconfig.json`**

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

Run: `pnpm add --filter @lockerstack/adapter-mock @lockerstack/core@workspace:*`
Run: `pnpm add -D --filter @lockerstack/adapter-mock vitest tsup typescript @types/node`

(`@types/node` is needed from the start this time — Task 1 of the `core` plan hit this gap on a later task; see that plan's ledger.)

- [ ] **Step 4: Create a placeholder entry point**

`packages/adapter-mock/src/index.ts`:
```ts
export const ADAPTER_MOCK_PACKAGE_NAME = '@lockerstack/adapter-mock';
```

- [ ] **Step 5: Write a sanity test**

`packages/adapter-mock/src/index.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { ADAPTER_MOCK_PACKAGE_NAME } from './index.js';

describe('package scaffold', () => {
  it('exports a package name constant', () => {
    expect(ADAPTER_MOCK_PACKAGE_NAME).toBe('@lockerstack/adapter-mock');
  });
});
```

- [ ] **Step 6: Run the full pipeline**

Run: `pnpm --filter @lockerstack/adapter-mock test && pnpm --filter @lockerstack/adapter-mock typecheck && pnpm --filter @lockerstack/adapter-mock build && pnpm lint`
Expected: all four succeed with no errors.

- [ ] **Step 7: Commit**

```bash
git add packages/adapter-mock pnpm-lock.yaml
git commit -m "chore: scaffold @lockerstack/adapter-mock package"
```

---

### Task 2: Config types and defaults

**Files:**
- Create: `packages/adapter-mock/src/config.ts`
- Test: `packages/adapter-mock/src/config.test.ts`

**Interfaces:**
- Produces: `type MockScenario`, `interface MockAdapterConfig`, `const DEFAULT_SCENARIO: MockScenario`, `const DEFAULT_USER: DigiLockerUser`, `const DEFAULT_TOKEN_SET: TokenSet`.
- Consumes: `DigiLockerUser`, `DocType`, `Issuer`, `IssuedDocument`, `SearchParam`, `TokenSet`, `VerifiedFile` from `@lockerstack/core`.

Exact scenario set (7 values, matching 6 existing `@lockerstack/core` error classes plus `'success'` — see the plan header's scope decision): `'success' | 'token_invalid' | 'insufficient_scope' | 'consent_expired' | 'hmac_mismatch' | 'pull_pending' | 'upstream_unavailable'`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO, DEFAULT_TOKEN_SET, DEFAULT_USER } from './config.js';
import type { MockAdapterConfig, MockScenario } from './config.js';

describe('config defaults', () => {
  it('defaults to the success scenario', () => {
    expect(DEFAULT_SCENARIO).toBe('success');
  });

  it('provides a default user fixture', () => {
    expect(DEFAULT_USER.digilockerid).toBe('mock-dl-1');
    expect(DEFAULT_USER.name).toBe('Mock User');
  });

  it('provides a default Bearer token fixture', () => {
    expect(DEFAULT_TOKEN_SET.tokenType).toBe('Bearer');
    expect(DEFAULT_TOKEN_SET.accessToken).toBe('mock-access-token');
  });

  it('accepts an empty config object', () => {
    const config: MockAdapterConfig = {};
    expect(config).toBeDefined();
  });

  it('accepts every scenario literal', () => {
    const scenarios: MockScenario[] = [
      'success',
      'token_invalid',
      'insufficient_scope',
      'consent_expired',
      'hmac_mismatch',
      'pull_pending',
      'upstream_unavailable',
    ];
    expect(scenarios).toHaveLength(7);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: FAIL — `config.ts` does not exist.

- [ ] **Step 3: Implement `packages/adapter-mock/src/config.ts`**

```ts
import type {
  DigiLockerUser,
  DocType,
  Issuer,
  IssuedDocument,
  SearchParam,
  TokenSet,
  VerifiedFile,
} from '@lockerstack/core';

export type MockScenario =
  | 'success'
  | 'token_invalid'
  | 'insufficient_scope'
  | 'consent_expired'
  | 'hmac_mismatch'
  | 'pull_pending'
  | 'upstream_unavailable';

export interface MockAdapterConfig {
  scenario?: MockScenario;
  user?: DigiLockerUser;
  tokenSet?: TokenSet;
  issuedDocuments?: IssuedDocument[];
  files?: Record<string, VerifiedFile>;
  certificates?: Record<string, VerifiedFile>;
  eAadhaarXml?: VerifiedFile;
  issuers?: Issuer[];
  docTypes?: Record<string, DocType[]>;
  searchParams?: Record<string, SearchParam[]>;
  pullResults?: Record<string, { uri: string }>;
}

export const DEFAULT_SCENARIO: MockScenario = 'success';

export const DEFAULT_USER: DigiLockerUser = {
  digilockerid: 'mock-dl-1',
  name: 'Mock User',
  dob: '01011990',
};

export const DEFAULT_TOKEN_SET: TokenSet = {
  accessToken: 'mock-access-token',
  expiresIn: 3600,
  tokenType: 'Bearer',
};
```

(`files`/`certificates` are keyed by document `uri`; `docTypes` is keyed by issuer `orgId`; `searchParams` is keyed by `` `${orgId}:${docType}` ``; `pullResults` is keyed by `` `${issuerId}:${docType}` `` — Task 3 relies on these exact key shapes.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-mock/src/config.ts packages/adapter-mock/src/config.test.ts
git commit -m "feat(adapter-mock): add MockAdapterConfig types and defaults"
```

---

### Task 3: createMockAdapter — happy path and fixture-miss behavior

**Files:**
- Create: `packages/adapter-mock/src/adapter.ts`
- Test: `packages/adapter-mock/src/adapter.test.ts`

**Interfaces:**
- Produces: `function createMockAdapter(config?: MockAdapterConfig): DigiLockerAdapter`.
- Consumes: `MockAdapterConfig`, `MockScenario`, `DEFAULT_SCENARIO`, `DEFAULT_USER`, `DEFAULT_TOKEN_SET` from Task 2 (`./config.js`); `DigiLockerAdapter` and `DocumentNotFound` from `@lockerstack/core`.

This task implements every method's **success-path and fixture-miss** behavior — not yet the `scenario`-driven error injection, which is Task 4. `scenario` is read into a local variable here but not acted on yet.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { DocumentNotFound } from '@lockerstack/core';
import type { DigiLockerUser, IssuedDocument, TokenSet, VerifiedFile } from '@lockerstack/core';
import { createMockAdapter } from './adapter.js';

describe('createMockAdapter — happy path', () => {
  it('builds an authorization URL that echoes the input', () => {
    const adapter = createMockAdapter();
    const { url } = adapter.buildAuthorizationUrl({
      clientId: 'client-1',
      redirectUri: 'https://example.com/callback',
      state: 'state-1',
      codeChallenge: 'challenge-1',
      purpose: 'Account verification',
      serviceName: 'Acme Onboarding',
    });
    expect(url).toContain('state=state-1');
    expect(url).toContain('client_id=client-1');
  });

  it('exchangeCode returns the configured token set', async () => {
    const tokenSet: TokenSet = { accessToken: 'custom-at', expiresIn: 1200, tokenType: 'Bearer' };
    const adapter = createMockAdapter({ tokenSet });
    await expect(
      adapter.exchangeCode({ code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' }),
    ).resolves.toEqual(tokenSet);
  });

  it('exchangeCode returns a default token set when none is configured', async () => {
    const adapter = createMockAdapter();
    const tokenSet = await adapter.exchangeCode({
      code: 'c',
      state: 's',
      codeVerifier: 'v',
      redirectUri: 'https://example.com',
    });
    expect(tokenSet.tokenType).toBe('Bearer');
    expect(tokenSet.accessToken).toBeTruthy();
  });

  it('revoke resolves without throwing', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.revoke('some-token')).resolves.toBeUndefined();
  });

  it('getUser returns the configured user', async () => {
    const user: DigiLockerUser = { digilockerid: 'dl-x', name: 'Test User', dob: '15081990' };
    const adapter = createMockAdapter({ user });
    await expect(adapter.getUser('at')).resolves.toEqual(user);
  });

  it('listIssued returns the configured documents', async () => {
    const issuedDocuments: IssuedDocument[] = [
      {
        name: 'PAN',
        uri: 'in.gov.pan-PANCR-X',
        doctype: 'PANCR',
        issuerid: 'IN001',
        issuer: 'ITD',
        mime: 'application/pdf',
      },
    ];
    const adapter = createMockAdapter({ issuedDocuments });
    await expect(adapter.listIssued('at')).resolves.toEqual(issuedDocuments);
  });

  it('listIssued defaults to an empty list', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.listIssued('at')).resolves.toEqual([]);
  });

  it('getFile returns the fixture registered for the requested uri', async () => {
    const file: VerifiedFile = { data: new Uint8Array([1]), mimeType: 'application/pdf', hmac: 'h' };
    const adapter = createMockAdapter({ files: { 'uri-1': file } });
    await expect(adapter.getFile('at', 'uri-1')).resolves.toEqual(file);
  });

  it('getFile throws DocumentNotFound for an unregistered uri', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getFile('at', 'missing-uri')).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('getCertificateXml returns the fixture registered for the requested uri', async () => {
    const certificate: VerifiedFile = {
      data: new Uint8Array([2]),
      mimeType: 'application/xml',
      hmac: 'h',
    };
    const adapter = createMockAdapter({ certificates: { 'uri-2': certificate } });
    await expect(adapter.getCertificateXml('at', 'uri-2')).resolves.toEqual(certificate);
  });

  it('getCertificateXml throws DocumentNotFound for an unregistered uri', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getCertificateXml('at', 'missing-uri')).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('getEAadhaarXml returns the configured fixture', async () => {
    const xml: VerifiedFile = { data: new Uint8Array([3]), mimeType: 'application/xml', hmac: 'h' };
    const adapter = createMockAdapter({ eAadhaarXml: xml });
    await expect(adapter.getEAadhaarXml('at')).resolves.toEqual(xml);
  });

  it('getEAadhaarXml throws DocumentNotFound when none is configured', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.getEAadhaarXml('at')).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('pullDocument returns the fixture registered for issuerId+docType', async () => {
    const adapter = createMockAdapter({
      pullResults: { 'IN001:PANCR': { uri: 'in.gov.pan-PANCR-X' } },
    });
    await expect(
      adapter.pullDocument('at', { issuerId: 'IN001', docType: 'PANCR', params: {}, consent: 'Y' }),
    ).resolves.toEqual({ uri: 'in.gov.pan-PANCR-X' });
  });

  it('pullDocument throws DocumentNotFound for an unregistered issuerId+docType pair', async () => {
    const adapter = createMockAdapter();
    await expect(
      adapter.pullDocument('at', { issuerId: 'IN999', docType: 'XXXXX', params: {}, consent: 'Y' }),
    ).rejects.toBeInstanceOf(DocumentNotFound);
  });

  it('meta.issuers returns the configured issuers', async () => {
    const adapter = createMockAdapter({ issuers: [{ id: 'IN001', name: 'ITD' }] });
    await expect(adapter.meta.issuers()).resolves.toEqual([{ id: 'IN001', name: 'ITD' }]);
  });

  it('meta.docTypes returns [] for an org with no configured doc types', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.meta.docTypes('IN001')).resolves.toEqual([]);
  });

  it('meta.params returns [] for an org/docType with no configured params', async () => {
    const adapter = createMockAdapter();
    await expect(adapter.meta.params('IN001', 'PANCR')).resolves.toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: FAIL — `adapter.ts` does not exist.

- [ ] **Step 3: Implement `packages/adapter-mock/src/adapter.ts`**

Signature: `export function createMockAdapter(config: MockAdapterConfig = {}): DigiLockerAdapter` — the exact shape of `DigiLockerAdapter` (13 members: `buildAuthorizationUrl`, `exchangeCode`, `refresh?`, `revoke`, `getUser`, `listIssued`, `getFile`, `getCertificateXml`, `getEAadhaarXml`, `pullDocument`, `meta.issuers`, `meta.docTypes`, `meta.params`) is already defined in `packages/core/src/adapter.ts` — implement every member except the optional `refresh` (leave it unimplemented/absent, exactly like the fake adapter in `packages/core/src/adapter.test.ts` does, since this package has no fixture config for it and the interface marks it optional).

Start the function body by destructuring the config with defaults into local `const`s: `scenario` (from `config.scenario ?? DEFAULT_SCENARIO`), `user`, `tokenSet`, `issuedDocuments` (`?? []`), `files` (`?? {}`), `certificates` (`?? {}`), `eAadhaarXml` (as-is, may be `undefined`), `issuers` (`?? []`), `docTypes` (`?? {}`), `searchParams` (`?? {}`), `pullResults` (`?? {}`). `scenario` is read here but not yet consulted by any method body in this task — Task 4 adds that.

Implementation notes for each returned method (algorithm, not determined by the interface signatures alone):
- `buildAuthorizationUrl`: build a `URLSearchParams` from `{ client_id: input.clientId, redirect_uri: input.redirectUri, state: input.state, code_challenge: input.codeChallenge, purpose: input.purpose, service_name: input.serviceName }` and return `{ url: \`https://mock.lockerstack.test/authorize?${params.toString()}\` }`. Synchronous, never throws.
- `exchangeCode`: return `tokenSet` as-is.
- `revoke`: do nothing, resolve.
- `getUser`: return `user` as-is.
- `listIssued`: return `issuedDocuments` as-is.
- `getFile(_, uri)`: look up `files[uri]`; if `undefined`, `throw new DocumentNotFound(\`no mock file fixture for uri: ${uri}\`)`; else return it.
- `getCertificateXml(_, uri)`: same pattern against `certificates[uri]`, message `` `no mock certificate fixture for uri: ${uri}` ``.
- `getEAadhaarXml()`: if `eAadhaarXml` is `undefined`, `throw new DocumentNotFound('no mock e-Aadhaar XML fixture configured')`; else return it.
- `pullDocument(_, input)`: key = `` `${input.issuerId}:${input.docType}` ``; look up `pullResults[key]`; if `undefined`, `throw new DocumentNotFound(\`no mock pull result fixture for issuerId=${input.issuerId}, docType=${input.docType}\`)`; else return it.
- `meta.issuers()`: return `issuers` as-is.
- `meta.docTypes(orgId)`: return `docTypes[orgId] ?? []`.
- `meta.params(orgId, docType)`: return `` searchParams[`${orgId}:${docType}`] ?? [] ``.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-mock/src/adapter.ts packages/adapter-mock/src/adapter.test.ts
git commit -m "feat(adapter-mock): implement createMockAdapter happy path and fixture-miss errors"
```

---

### Task 4: Scenario error injection

**Files:**
- Modify: `packages/adapter-mock/src/adapter.ts`
- Modify: `packages/adapter-mock/src/adapter.test.ts`

**Interfaces:**
- Produces: two private helpers inside `adapter.ts`, `assertNotUnavailable(scenario: MockScenario): void` and `assertTokenValid(scenario: MockScenario): void` (not exported — internal to the module).
- Consumes: `UpstreamUnavailable`, `TokenInvalid`, `InsufficientScope`, `ConsentExpired`, `HmacMismatch`, `PullPending` from `@lockerstack/core`; everything from Task 3.

This task layers scenario-driven error injection on top of Task 3's methods. It does not change any Task 3 happy-path test's expected result (all of Task 3's tests use the default `scenario: 'success'`, which triggers none of these guards).

- [ ] **Step 1: Write the failing tests**

Append to `packages/adapter-mock/src/adapter.test.ts`:

```ts
import { ConsentExpired, HmacMismatch, InsufficientScope, PullPending, TokenInvalid, UpstreamUnavailable } from '@lockerstack/core';

describe('createMockAdapter — scenario injection', () => {
  it('upstream_unavailable makes every network-backed method throw UpstreamUnavailable(530)', async () => {
    const adapter = createMockAdapter({ scenario: 'upstream_unavailable' });
    await expect(
      adapter.exchangeCode({ code: 'c', state: 's', codeVerifier: 'v', redirectUri: 'https://example.com' }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.revoke('at')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.listIssued('at')).rejects.toBeInstanceOf(UpstreamUnavailable);
    await expect(adapter.meta.issuers()).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('upstream_unavailable does not affect buildAuthorizationUrl (no network call)', () => {
    const adapter = createMockAdapter({ scenario: 'upstream_unavailable' });
    expect(() =>
      adapter.buildAuthorizationUrl({
        clientId: 'c',
        redirectUri: 'https://example.com',
        state: 's',
        codeChallenge: 'cc',
        purpose: 'Test',
        serviceName: 'Test',
      }),
    ).not.toThrow();
  });

  it('token_invalid makes bearer-token-gated methods throw TokenInvalid', async () => {
    const adapter = createMockAdapter({ scenario: 'token_invalid' });
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(TokenInvalid);
    await expect(adapter.listIssued('at')).rejects.toBeInstanceOf(TokenInvalid);
  });

  it('token_invalid does not affect meta calls (meta is not bearer-token-gated)', async () => {
    const adapter = createMockAdapter({ scenario: 'token_invalid' });
    await expect(adapter.meta.issuers()).resolves.toEqual([]);
  });

  it('insufficient_scope makes bearer-token-gated methods throw InsufficientScope', async () => {
    const adapter = createMockAdapter({ scenario: 'insufficient_scope' });
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(InsufficientScope);
  });

  it('consent_expired makes bearer-token-gated methods throw ConsentExpired', async () => {
    const adapter = createMockAdapter({ scenario: 'consent_expired' });
    await expect(adapter.getUser('at')).rejects.toBeInstanceOf(ConsentExpired);
  });

  it('hmac_mismatch makes file-returning methods throw HmacMismatch instead of returning fixtures', async () => {
    const adapter = createMockAdapter({
      scenario: 'hmac_mismatch',
      files: { 'uri-1': { data: new Uint8Array(), mimeType: 'application/pdf', hmac: 'h' } },
      certificates: { 'uri-1': { data: new Uint8Array(), mimeType: 'application/xml', hmac: 'h' } },
      eAadhaarXml: { data: new Uint8Array(), mimeType: 'application/xml', hmac: 'h' },
    });
    await expect(adapter.getFile('at', 'uri-1')).rejects.toBeInstanceOf(HmacMismatch);
    await expect(adapter.getCertificateXml('at', 'uri-1')).rejects.toBeInstanceOf(HmacMismatch);
    await expect(adapter.getEAadhaarXml('at')).rejects.toBeInstanceOf(HmacMismatch);
  });

  it('pull_pending makes pullDocument throw PullPending instead of returning a fixture', async () => {
    const adapter = createMockAdapter({
      scenario: 'pull_pending',
      pullResults: { 'IN001:PANCR': { uri: 'x' } },
    });
    await expect(
      adapter.pullDocument('at', { issuerId: 'IN001', docType: 'PANCR', params: {}, consent: 'Y' }),
    ).rejects.toBeInstanceOf(PullPending);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: FAIL — scenarios are read into a variable in Task 3's code but never checked, so every one of these tests gets a resolved value instead of a rejection.

- [ ] **Step 3: Add the scenario guards to `packages/adapter-mock/src/adapter.ts`**

Add two module-private functions above `createMockAdapter`:

```ts
function assertNotUnavailable(scenario: MockScenario): void
function assertTokenValid(scenario: MockScenario): void
```

- `assertNotUnavailable`: if `scenario === 'upstream_unavailable'`, `throw new UpstreamUnavailable('mock upstream unavailable', 530, { upstreamError: 'partner_service_unresponsive' })`.
- `assertTokenValid`: if `scenario === 'token_invalid'`, `throw new TokenInvalid('mock access token is invalid', { upstreamError: 'invalid_token' })`; else if `scenario === 'insufficient_scope'`, `throw new InsufficientScope('mock token lacks required scope', { upstreamError: 'insufficient_scope' })`; else if `scenario === 'consent_expired'`, `throw new ConsentExpired('mock consent has expired')`.

Wire them into the existing method bodies, in this order (outage check first, then token check, then the method's own fixture logic):
- `exchangeCode`, `revoke`: call `assertNotUnavailable(scenario)` as the first line. (Not `assertTokenValid` — these aren't bearer-token-gated calls.)
- `getUser`, `listIssued`: call `assertNotUnavailable(scenario)` then `assertTokenValid(scenario)` as the first two lines.
- `getFile`, `getCertificateXml`: call `assertNotUnavailable(scenario)`, then `assertTokenValid(scenario)`, then — before the fixture lookup — `if (scenario === 'hmac_mismatch') throw new HmacMismatch('mock file HMAC does not match');` (adjust the message per method, e.g. `'mock certificate XML HMAC does not match'`).
- `getEAadhaarXml`: same three checks (outage, token, hmac_mismatch with message `'mock e-Aadhaar XML HMAC does not match'`) before its fixture lookup.
- `pullDocument`: `assertNotUnavailable(scenario)`, then `assertTokenValid(scenario)`, then `if (scenario === 'pull_pending') throw new PullPending('mock issuer will verify this pull request later');` before its fixture lookup.
- `meta.issuers`, `meta.docTypes`, `meta.params`: call **only** `assertNotUnavailable(scenario)` — no `assertTokenValid`, per the Review Focus item (meta takes no `accessToken`).
- `buildAuthorizationUrl`: unchanged — no guard calls at all.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: PASS (all of Task 3's and Task 4's tests).

- [ ] **Step 5: Commit**

```bash
git add packages/adapter-mock/src/adapter.ts packages/adapter-mock/src/adapter.test.ts
git commit -m "feat(adapter-mock): add scenario-driven error injection"
```

---

### Task 5: Barrel export, coverage, and final package verification

**Files:**
- Modify: `packages/adapter-mock/src/index.ts`
- Modify: `packages/adapter-mock/package.json`
- Test: `packages/adapter-mock/src/index.test.ts`

**Interfaces:**
- Produces: the complete public surface of `@lockerstack/adapter-mock`, re-exported from one entry point.
- Consumes: every export from Tasks 2–4.

- [ ] **Step 1: Extend the sanity test into a real public-surface test**

Replace the body of `packages/adapter-mock/src/index.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  ADAPTER_MOCK_PACKAGE_NAME,
  createMockAdapter,
  DEFAULT_SCENARIO,
  DEFAULT_TOKEN_SET,
  DEFAULT_USER,
} from './index.js';

describe('public surface', () => {
  it('re-exports every module from the barrel', () => {
    expect(ADAPTER_MOCK_PACKAGE_NAME).toBe('@lockerstack/adapter-mock');
    expect(DEFAULT_SCENARIO).toBe('success');
    expect(DEFAULT_USER.digilockerid).toBe('mock-dl-1');
    expect(DEFAULT_TOKEN_SET.tokenType).toBe('Bearer');
    expect(createMockAdapter().state ?? 'adapter-created').toBe('adapter-created');
  });
});
```

(The last assertion is just a liveness check that `createMockAdapter()` with zero config doesn't throw — `DigiLockerAdapter` has no `state` field, so `.state` is always `undefined`, and the `??` fallback always wins; this directly exercises Review Focus item 5.)

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: FAIL — `index.ts` doesn't re-export `createMockAdapter`/config exports yet.

- [ ] **Step 3: Rewrite `packages/adapter-mock/src/index.ts` as a barrel**

```ts
export const ADAPTER_MOCK_PACKAGE_NAME = '@lockerstack/adapter-mock';

export * from './adapter.js';
export * from './config.js';
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @lockerstack/adapter-mock test`
Expected: PASS

- [ ] **Step 5: Add coverage reporting and confirm meaningful coverage**

Add to `packages/adapter-mock/package.json` scripts: `"test:coverage": "vitest run --coverage"`. Run: `pnpm add -D --filter @lockerstack/adapter-mock @vitest/coverage-v8` then `pnpm --filter @lockerstack/adapter-mock test:coverage`.
Expected: overall line/branch coverage ≥85% (this package isn't held to `core`'s 90% bar per `docs/design.md` §19, which names only `core` and the state machine — ≥85% here is this plan's own call for "meaningful coverage" per `CLAUDE.md`). If below that, add the missing test case(s) to the relevant existing test file rather than adding new production code.

- [ ] **Step 6: Run the full package and repo pipeline**

Run: `pnpm --filter @lockerstack/adapter-mock build && pnpm --filter @lockerstack/adapter-mock typecheck && pnpm lint && pnpm --filter @lockerstack/adapter-mock test`
Expected: all succeed, zero Biome findings.

- [ ] **Step 7: Commit**

```bash
git add packages/adapter-mock pnpm-lock.yaml
git commit -m "feat(adapter-mock): finalize public barrel export and verify coverage"
```
