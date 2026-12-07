# LockerStack — Open-Source DigiLocker SDK, Simulator & TestKit
### Scope & Technical Design

> **Project:** LockerStack — an unofficial, open-source DigiLocker requester SDK, simulator and test kit.
> **Status:** Draft v0.1 · **Date:** 2026-12-07 · **Target spec:** Requester – Meri Pehchaan API Specification **v2.4 (Sep 2026)**
> **Disclaimer:** This is an independent, unofficial project. It is not affiliated with, endorsed by, or sponsored by DigiLocker, NeGD, MeitY or the Government of India. The simulator is clearly labelled as simulated and must never be mistaken for the real service.

---

## 1. TL;DR

**LockerStack** is an independent, open-source, self-hostable toolkit that makes DigiLocker **requester** integration easy for developers and, just as importantly, **testable in CI without real user state**.

- **SDK** — TypeScript backend SDK, React web SDK, React Native SDK.
- **Simulator** — a local DigiLocker-compatible server for development and CI.
- **TestKit** — helpers, matchers and a GitHub Action for success, denial, cancellation, expiry and error journeys.
- **Principle** — *Bring your own DigiLocker credentials (BYOK).* Otherwise run against the simulator or an in-process mock. No vendor, no hosted backend, no proprietary service required.

**First proof of value:** clone → configure → integrate into the sample app → retrieve a document → run the whole journey against the simulator in CI, without hand-building the redirect/WebView flow.

---

## 2. Problem Statement

Teams integrate DigiLocker through WebViews or provider SDKs and end up handling, by hand:

| Pain | Detail |
|---|---|
| Redirects & deep links | Authorization is a DigiLocker web page; the result arrives as a redirect with `code`/`state` or `error`. Web and mobile behave differently. |
| Consent, cancel, errors, expiry | Denial and logout come back as redirect query params; tokens expire; consent has its own expiry (`consent_valid_till`). |
| Security details | PKCE (S256), `state`, exact redirect URI match, HMAC verification of downloaded files, signed meta-API calls. Easy to get subtly wrong. |
| Untestable in automation | Provider sandboxes can require real Aadhaar numbers and live data; mock/test identities aren't supported. |
| Vendor dependency | Provider SDKs are tied to the provider's API, credentials and pricing. |

---

## 3. Goals and Non-Goals

### Goals (MVP)
1. TypeScript backend SDK
2. React web SDK
3. React Native SDK
4. DigiLocker session + document flow
5. Local simulator
6. CI automation testing helpers
7. A complete demo application

### Non-goals (until v1.0)
- PAN verification services, face match, liveness
- Multi-provider KYC orchestration
- A hosted/managed service of any kind
- Issuer-side APIs (push/pull to issuers) beyond what the requester flow needs
- Storing or processing customers' documents on our infrastructure

---

## 4. Personas

- **Integrator (primary):** a backend/mobile developer at a company that already has, or is pursuing, direct requester access. Wants a typed, secure, boring integration.
- **QA / SDET:** needs deterministic journeys in CI, including failure modes.
- **Self-hoster / platform team:** wants no third-party runtime dependency.
- **Contributor:** wants to write an adapter (e.g. for an aggregator) without forking the SDK.

---

## 5. Architecture Principles

1. **BYOK.** The customer owns their requester access, credentials, backend and data.
2. **One API, three modes.** Same application code in `live`, `simulator` and `mock`.
3. **Adapters, not forks.** A small adapter interface isolates every upstream.
4. **Spec-pinned.** The simulator and live adapter target one pinned spec version, with a compatibility table.
5. **Secure by default.** PKCE, state checks, HMAC verification, token redaction, no persistence unless a store is configured.
6. **Everything injectable.** Clock, HTTP client, logger, token store.
7. **Official rules win.** The integration must follow DigiLocker's requester authorization and consent requirements.

### Modes

| Mode | Credentials | Network | Typical use |
|---|---|---|---|
| `live` | Customer's own requester credentials | DigiLocker | Production |
| `@lockerstack/simulator` | None | Local/Docker | Dev, CI, demos |
| `mock` | None | In-process | Fast unit tests |

---

## 6. System Architecture

```
┌──────────────────────┐     ┌────────────────────────────────────────────┐
│  Your app            │     │  Your backend                              │
│  React / React Native│◄───►│  server-sdk  ──►  core (state machine,     │
│  useDigiLocker()     │     │                    models, errors)         │
└──────────────────────┘     │       │                                    │
                             │       ▼                                    │
                             │  adapters:  digilocker-direct | simulator | mock
                             │  stores:    memory | redis | sql           │
                             └───────────────┬────────────────────────────┘
                                             │
                    ┌────────────────────────┴───────────────┐
                    ▼                                        ▼
        DigiLocker (live, BYOK)                 Simulator (Docker, local)
                                                        ▲
                                                        │ control API
                                              TestKit (Playwright / Vitest / Maestro / GH Action)
```

### Naming

- **Project:** LockerStack. Descriptive subtitle for README/GitHub: *SDK, simulator and test kit for DigiLocker requester integration.*
- **npm scope (to confirm availability):** `@lockerstack/*`. Fallback: `@<your-handle>/lockerstack-*`.
- **CLI:** `lockerstack` (`init`, `doctor`, `simulate`). **GitHub Action:** `<your-handle>/lockerstack-testkit@v1`.
- Keep "DigiLocker" out of package and org names; use it only in descriptions.

### Packages

| Package | Responsibility |
|---|---|
| `@lockerstack/core` | Types, normalized document models, session state machine, error taxonomy, PKCE/state utilities |
| `@lockerstack/server` | `createSession`, `handleCallback`, `getStatus`, `fetchDocuments`, framework adapters (Express, Fastify, Next) |
| `@lockerstack/adapter-direct` | Talks to DigiLocker per the pinned spec (BYOK) |
| `@lockerstack/adapter-simulator` / `adapter-mock` | Same interface against the simulator / in-process |
| `@lockerstack/store-*` | Pluggable session/token store: memory, Redis, SQL |
| `@lockerstack/react` | `useDigiLocker()` hook, optional button, redirect and popup modes |
| `@lockerstack/react-native` | System auth browser session, deep-link handling, same hook API |
| `simulator` | Spec-mirroring server, consent UI (labelled simulated), control API, fixtures |
| `@lockerstack/testkit` | Playwright helpers, Vitest/Jest matchers, RN E2E helpers, GitHub Action |
| `lockerstack` (CLI) | `init`, `doctor`, `simulate` |
| `demo` | Next.js + Express + React Native sample running fully on the simulator |

---

## 7. DigiLocker Requester Spec — What We Know (v2.4)

Production base host in the spec: `https://digilocker.meripehchaan.gov.in`. **No sandbox URL is published in the spec** (see §17).

### 7.1 Authorization (`GET /public/oauth2/1/authorize` — a web page, not an API call)

| Parameter | Req | Notes |
|---|---|---|
| `response_type` | ✔ | `code` |
| `client_id` | ✔ | From partner registration |
| `redirect_uri` | ✔ | Must exactly match the registered URI |
| `state` | ✔ | Echoed back on redirect |
| `code_challenge` | ✔ | Base64URL(SHA256(verifier)), verifier 43–128 chars from `[A-Za-z0-9-._~]` |
| `code_challenge_method` | ✔ | `S256` only |
| `purpose` | ✔ | Letters, digits, spaces, underscores; shown on consent screen |
| `service_name` | ✔ | Same character rules; shown beside purpose |
| `dl_flow` | – | `signup` to send a user without an account to signup |
| `verified_mobile` | – | Skips OTP in signup flow (trusted clients only) |
| `scope` | – | `openid` to receive an `id_token` |
| `acr` | – | `pan`, `aadhaar` or `driving_licence` |
| `req_doctype` | – | Comma-separated doc types, e.g. `PANCR,DRVLC`; limited to types approved for the client |
| `amr` | – | Space-separated auth methods (signup-only, sign-in-only, both) |
| `pla`, `plsignup`, `ulsignup` | – | `Y` flags for pinless / username-less flows |
| `consent_valid_till` | – | UNIX seconds, IST |
| `prompt` | – | `login` or `login_mobile` |
| `login_hint` | – | Only with `prompt=login_mobile` |

**Redirect result:** `code` + `state` on success. On denial or other failures: `error`, `error_description`, `state`. Logout returns `error=user_loggedout`.

### 7.2 Tokens

| Endpoint | Purpose | Notes |
|---|---|---|
| `POST /public/oauth2/2/token` | Code exchange, OpenID Connect | Returns `access_token`, `expires_in`, `token_type=Bearer`, `scope`, `id_token` (JWT), `consent_valid_till`, plus `mobile` and `purpose` |
| `POST /public/oauth2/1/token` | Code exchange (v1) | Adds `refresh_token`, `digilockerid`, `name`, `dob` (DDMMYYYY), `gender`, `eaadhaar`, `new_account`, `reference_key`, `mobile`, `purpose` |
| `POST /public/oauth2/1/token` (`grant_type=refresh_token`) | Refresh | Basic auth; returns new access + refresh tokens |
| `POST /public/oauth2/1/revoke` | Revoke access/refresh token | Basic auth; `token`, optional `token_type_hint` |
| `GET /signin/logout/Y` | Revoke session (browser URL) | `client_id`, `redirect_uri` |

Client authentication: HTTP Basic, or `client_id`/`client_secret` in the form body. `code_verifier` is required when a `code_challenge` was sent and is mandatory for mobile clients.

> ⚠️ **Spec inconsistency:** the revision history (v2.0) says the refresh-token API and v1 access-token API were removed, but the v2.4 body still documents both. Treated as an open question (§17) and made configurable.

### 7.3 Account APIs

| Endpoint | Returns |
|---|---|
| `GET /public/oauth2/1/user` | `digilockerid`, `name`, `dob`, `gender`, `eaadhaar`, `reference_key`, `mobile`, `picture`, `email` |
| `GET /public/oauth2/1/apaar` | APAAR id, student and academic details |

The spec recommends calling the user API once after obtaining the token and caching the result.

### 7.4 File APIs (Bearer token)

| Endpoint | Purpose |
|---|---|
| `GET /public/oauth2/1/files/{id}` | Self-uploaded documents/folders |
| `GET /public/oauth2/2/files/issued` | Issued documents (name, `uri`, `doctype`, `issuerid`, `issuer`, `mime`) |
| `GET /public/oauth2/1/file/uri` | File content by `uri`; **response header `hmac`** |
| `GET /public/oauth2/1/xml/uri` | Machine-readable certificate XML for issued docs; `hmac` header |
| `GET /public/oauth2/3/xml/eaadhaar` | e-Aadhaar XML; `hmac` header |
| `POST /public/oauth2/1/file/upload` | Upload JPG/JPEG/PNG/PDF (≤10 MB), request `hmac` |
| `POST /public/oauth2/1/pull/pulldocument` | Pull a document from an issuer into the user's DigiLocker |

**HMAC rule:** HMAC-SHA256 of the file bytes keyed with the client secret, Base64-encoded. The spec strongly recommends clients verify it — the SDK will do this automatically.

**Pull Document consent:** the partner app must capture consent (`consent=Y`) and display the mandated consent sentence naming the issuer and certificate. The SDK ships a consent helper that renders exactly that text.

### 7.5 Meta APIs (signed with client secret)

`POST …/pull/issuers`, `…/pull/doctype`, `…/pull/parameters`, `…/public/statistics/1/counts`. Parameters include `clientid`, `ts` (UNIX seconds, **IST**, not older than 30 minutes) and `hmac` (SHA-256 over `client secret + clientid + [orgid] + [doctype] + ts` in a spec-defined order). The spec recommends caching this metadata.

### 7.6 Scopes seen in the spec

`files.issueddocs`, `files.uploadeddocs`, `userdetails`, `openid`, `partners.PANCR`, `partners.DRVLC`, plus per-URI scopes such as `issued/in.gov.pan-PANCR-<number>`.

### 7.7 Error codes (selection)

| Code | HTTP | Meaning |
|---|---|---|
| `invalid_token` | 401 | Access token invalid/expired/revoked |
| `insufficient_scope` | 403 | Token lacks privilege |
| `invalid_client` / `invalid_grant` / `invalid_grant_type` | 400 | Bad credentials / refresh token / grant type |
| `invalid_uri`, `uri_missing` | 404 / 400 | File URI problems |
| `aadhaar_not_linked`, `aadhaar_not_available` | 404 (files), 400 (pull) | Aadhaar not linked / data unavailable |
| `apaar_not_linked`, `apaar_not_available` | 404 | APAAR issues |
| `pull_response_pending` | 400 | Issuer will verify; **not a failure** |
| `uri_exists` | 400 | Already in Issued Documents |
| `record_not_found` | 404 | No issuer record for criteria |
| `partner_service_unresponsive`, `repository_service_*`, `unexpected_error` | **530** / 500 | Upstream failures |
| `hmac_mismatch` etc. | 400 | Upload HMAC problems |

---

## 8. SDK Design

### 8.1 Session state machine

```
CREATED ─► AUTHORIZING ─► CALLBACK_RECEIVED ─► TOKEN_EXCHANGED ─► DOCUMENTS_READY
              │                  │                    │
              ├─► DENIED         ├─► FAILED           ├─► FAILED
              ├─► CANCELLED      └─► EXPIRED          └─► EXPIRED
              └─► EXPIRED
```

Rules: pure transition function; terminal states are `DOCUMENTS_READY`, `DENIED`, `CANCELLED`, `EXPIRED`, `FAILED`; callback replay and state mismatch move to `FAILED` with a typed error; every transition emits an event.

### 8.2 Adapter interface (proposed)

```ts
export interface DigiLockerAdapter {
  buildAuthorizationUrl(input: AuthorizeInput): { url: string };
  exchangeCode(input: ExchangeInput): Promise<TokenSet>;
  refresh?(refreshToken: string): Promise<TokenSet>;      // behind a config flag
  revoke(token: string, hint?: 'access_token' | 'refresh_token'): Promise<void>;
  getUser(accessToken: string): Promise<DigiLockerUser>;
  listIssued(accessToken: string): Promise<IssuedDocument[]>;
  getFile(accessToken: string, uri: string): Promise<VerifiedFile>;   // HMAC checked
  getCertificateXml(accessToken: string, uri: string): Promise<VerifiedFile>;
  getEAadhaarXml(accessToken: string): Promise<VerifiedFile>;
  pullDocument(accessToken: string, input: PullInput): Promise<{ uri: string }>;
  meta: { issuers(): Promise<Issuer[]>; docTypes(orgId: string): Promise<DocType[]>; params(orgId: string, docType: string): Promise<SearchParam[]> };
}
```

### 8.3 Server SDK usage (proposed)

```ts
import { createLockerStack } from '@lockerstack/server';
import { directAdapter } from '@lockerstack/adapter-direct';
import { redisStore } from '@lockerstack/store-redis';

const dl = createLockerStack({
  adapter: directAdapter({ clientId, clientSecret, redirectUri, specVersion: '2.4', tokenEndpoint: 'v2' }),
  store: redisStore(redis),
  sessionTtlSeconds: 600,
});

app.post('/dl/session', async (req, res) => {
  const session = await dl.createSession({
    purpose: 'Account verification',      // validated: letters, digits, spaces, underscores
    serviceName: 'Acme Onboarding',
    documents: ['PANCR', 'DRVLC'],
  });
  res.json({ sessionId: session.id, authorizeUrl: session.authorizeUrl });
});

app.get('/dl/callback', dl.expressCallback({
  onSuccess: (session) => res.redirect(`/done?sid=${session.id}`),
  onDenied:  (session) => res.redirect(`/denied?sid=${session.id}`),
}));

app.get('/dl/session/:id/documents', async (req, res) => {
  res.json(await dl.fetchDocuments(req.params.id));  // normalized + raw escape hatch
});
```

### 8.4 React / React Native

```tsx
const { start, status, documents, error } = useDigiLocker({ sessionEndpoint: '/dl/session' });
// status: idle | authorizing | processing | ready | denied | cancelled | expired | failed
```

- Web: redirect or popup mode.
- React Native: system auth browser session by default (WebView opt-in), deep-link/app-link return handled by the SDK. **Which redirect schemes DigiLocker allows is unconfirmed** (§17).

### 8.5 Normalized documents

```ts
type NormalizedDocument = {
  kind: 'pan' | 'driving_licence' | 'aadhaar_xml' | 'other';
  uri: string; issuer: string; docType: string;
  fields: Record<string, string>;     // parsed from certificate XML where available
  files: { pdf?: VerifiedFile; xml?: VerifiedFile };
  raw: unknown;                       // escape hatch
};
```

### 8.6 Error taxonomy (SDK-level)

`AuthorizationDenied`, `AuthorizationCancelled`, `SessionExpired`, `StateMismatch`, `CallbackReplayed`, `ConsentExpired`, `TokenInvalid`, `InsufficientScope`, `DocumentNotFound`, `PullPending`, `HmacMismatch`, `UpstreamUnavailable` (530/5xx), `ConfigurationError`, `SpecMismatch`. Each carries the upstream `error`/`error_description` where applicable.

### 8.7 Security defaults

- S256 PKCE and `state` generated per session; verified on callback; single-use.
- Exact redirect URI validation in `doctor`.
- Tokens never logged; log redaction helper.
- No persistence unless a store is configured; documents are returned, not stored, by default.
- HMAC verified on every file download; mismatch throws.
- Clock injected (IST-aware) for signed meta calls and expiry tests.

---

## 9. Simulator

A spec-mirroring server with a configurable base URL, packaged as a Docker image and an npm CLI.

**Implements:** authorize page (consent UI clearly marked *SIMULATED*), token (v1/v2), refresh (flagged), revoke, logout, user, issued docs, file/XML/e-Aadhaar with correct `hmac` header, pull document, meta APIs with timestamp/HMAC validation, real error codes including the **530** pattern.

**Strictness:** rejects missing/invalid `purpose`/`service_name`, non-S256 PKCE, mismatched `code_verifier`, redirect URI mismatch, stale `ts`.

**Scenarios (selectable per session via control API):**

| Scenario | Behaviour |
|---|---|
| `success` | Full journey with fixtures |
| `denied` | Redirect with `error=access_denied` |
| `cancelled` | User abandons the consent page |
| `expired_session` | Session TTL exceeded (time-travel) |
| `expired_consent` | `consent_valid_till` elapsed |
| `token_expired` | 401 `invalid_token`, optional refresh path |
| `insufficient_scope` | 403 |
| `pull_pending` | 400 `pull_response_pending` |
| `uri_exists` / `record_not_found` | Pull outcomes |
| `aadhaar_not_linked` / `aadhaar_not_available` | e-Aadhaar outcomes |
| `hmac_mismatch` | Corrupted file integrity |
| `upstream_530` | `partner_service_unresponsive` |
| `slow` | Injected latency |
| `callback_replay` | Second use of a code |

**Control API (sketch):** `POST /__control/scenario`, `POST /__control/time/advance`, `POST /__control/reset`, `GET /__control/requests` (inspect what the SDK sent).

**Fixtures:** synthetic PAN, driving licence and e-Aadhaar XML in the documented formats, visibly marked as samples.

**Fidelity guard:** the same contract-test suite runs against the simulator and, when credentials exist, the live adapter.

---

## 10. TestKit

| Piece | What it gives you |
|---|---|
| `startSimulator()` | Boots/stops the simulator (Docker or in-process) |
| `scenario(name)` | Selects a scenario per test |
| Playwright helpers | Drive the simulated consent screen: approve, deny, abandon |
| Matchers | `expect(session).toBeConsented()`, `.toHaveDocument('PANCR')`, `.toBeDenied()` |
| Time control | Advance clock to test expiry without waiting |
| Request inspector | Assert PKCE, state, scopes, HMAC verification happened |
| RN E2E helpers | Maestro flows and deep-link return helpers |
| GitHub Action | `uses: <your-handle>/lockerstack-testkit@v1` — boots the simulator, runs the suite, uploads traces |

```ts
test('user denies consent', async ({ page }) => {
  await scenario('denied');
  const session = await startJourney(page, { documents: ['PANCR'] });
  await expect(session).toBeDenied();
});
```

---

## 11. CLI

- `init` — scaffolds env, simulator config, a sample route and a sample test.
- `doctor` — validates redirect URI format, credential presence, spec version, clock skew, reachability.
- `simulate` — starts the simulator with a chosen scenario.

---

## 12. Demo Application

Next.js + Express backend + React Native client, running fully on the simulator. Pages: start, consent (simulated), result with normalized document, and failure screens for each scenario. Recorded CI run included in the README.

---

## 13. Repository Layout

```
/
├─ packages/
│  ├─ core/  server-sdk/  adapter-direct/  adapter-simulator/  adapter-mock/
│  ├─ stores/  react-sdk/  react-native-sdk/  testkit/  cli/
├─ apps/
│  ├─ simulator/  demo-web/  demo-native/  docs/
├─ docs/
│  ├─ spec-notes.md  design.md  open-questions.md  security.md  compatibility.md
├─ .github/workflows/  ci.yml  release.yml
└─ LICENSE (Apache-2.0 or MIT)  ·  README.md  ·  CONTRIBUTING.md  ·  SECURITY.md
```

**Tooling:** pnpm workspaces, Turborepo, tsup, Vitest, Zod, Hono or Fastify (simulator), Playwright, Maestro, Changesets, Docusaurus/Starlight.

---

## 14. Roadmap (≈12 weeks, part-time)

| Phase | Weeks | Deliverable | Done when |
|---|---|---|---|
| 0 | 1 | Spec pinned, `spec-notes.md`, `design.md`, name/license | Adapter interface and state machine written |
| 1 | 2–4 | `core`, `mock`, `simulator` (happy path + denial/cancel/expiry) | Node script completes journey on simulator |
| 2 | 5–6 | Server SDK, stores, `adapter-direct`, contract tests | Same app code runs on simulator and live config |
| 3 | 7–8 | TestKit, remaining scenarios, GitHub Action | Zero-secret CI run of the full journey |
| 4 | 9–10 | React SDK, CLI, demo app | Clone → first document < 10 min on a clean machine |
| 5 | 11–12 | React Native, docs site, launch | npm release, docs snippets tested in CI |

If time slips, cut React Native last; a polished web SDK + TestKit beats three half-finished SDKs.

---

## 15. Prerequisites

**To start (free):** Node 20+, pnpm, Docker, Git/GitHub; Xcode/Android Studio for the RN phase. Refresh OAuth 2.0 code flow, PKCE, redirect/deep-link security, token handling.

**For live mode only (do not block on it):** requester registration through API Setu. The onboarding SOP requires organizations with official domain email IDs, and the requester terms require a senior authorized representative to onboard. Foreign firms additionally need an Indian mobile number and an India-hosted server for API access. Approval is not automatic. Treat live mode as **spec-conformant, unverified** until someone with credentials verifies it.

**Before coding (30 min):** name, license (Apache-2.0 suggested for the patent grant), package scope, pinned spec version, README disclaimer, and an employer/IP check if there is any overlap with work.

---

## 16. Compliance, Legal and Branding

- The requester terms (June 2025) impose obligations on the *requester organization* — e.g. complying with the DigiLocker Terms of Use and API specs, audits, and prompt personal-data-breach notification. The SDK should make these easy to follow (no default persistence, redaction) but cannot discharge them for customers.
- Do not use DigiLocker or government logos/marks in the simulator or demo in a way that implies the real service.
- Consent text for Pull Document must be displayed as mandated by the spec.
- Publish a security policy and a short privacy guide.
- Read the full requester terms and the XML certificate formats document before the first release (only partially reviewed so far).

---

## 17. Known Gaps and Open Questions

| # | Gap | Impact | Plan |
|---|---|---|---|
| 1 | No sandbox base URL, test accounts or sandbox behaviour in the spec | Live verification | Check whether the demo citizen/partner portals referenced in the workflow manual still work; ask support |
| 2 | Refresh/v1 token APIs: removed in v2.0 per history, still documented in v2.4 | Token strategy | Config flags; confirm with support/sandbox |
| 3 | `id_token` verification details (keys, issuer, algorithm) not seen | OIDC verification | Check discovery/JWKS; ask support |
| 4 | XML certificate formats doc (v1.9) not yet read | Normalized PAN/DL/e-Aadhaar models | Read before Phase 2 |
| 5 | Allowed redirect schemes for mobile (custom schemes / universal links) unconfirmed | React Native design | Ask support; document findings |
| 6 | Full requester terms and SOP text only partly reviewed | Retention, branding, third-party use | Read in full |
| 7 | Partner portal configuration (redirect registration, approved doc types per client) not in spec | `doctor` checks, docs | Document after onboarding or via support |
| 8 | Rate limits, auth-code lifetime, refresh rotation unstated | Simulator realism | Make configurable; verify later |
| 9 | Sample JSON in the spec contains typos | Fixture accuracy | Follow described behaviour, not literal samples |

### Questions to send to DigiLocker support
1. Is there a sandbox/UAT environment and base URL for requesters, and can an open-source SDK/simulator author get access for compatibility testing?
2. Are the refresh-token and v1 access-token APIs still supported in v2.4?
3. Where are the signing keys, issuer and algorithm for the `id_token` documented?
4. Are custom URL schemes or universal/app links permitted as `redirect_uri` for mobile clients?
5. Are there published rate limits, authorization-code lifetimes and refresh-token rotation rules?
6. Any restrictions on distributing an open-source SDK and simulator that mimics the requester API?

---

## 18. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Spec drift or misreading | Pin version, contract tests, compatibility table |
| Simulator mistaken for the real thing | "SIMULATED" branding, disclaimer, no official marks |
| Live mode unverified | Label clearly; invite verification reports |
| Scope creep | Frozen non-goals until v1.0 |
| Sensitive data handling | No default persistence, redaction, security guide |
| Onboarding barrier limits adoption | Lead with simulator/TestKit value; adapters for other upstreams are community-extensible |

---

## 19. Success Metrics

- Clone → first document in **< 10 minutes**; complete flow in **< 20 lines** of app code.
- Full test suite runs with **zero secrets**.
- **≥ 90%** coverage on `core` and the state machine.
- Every documentation snippet executed in CI.

---

## 20. Portfolio Framing

Lead the README with the simulator + CI story, then the architecture diagram, then a short demo recording. Resume bullet style (single line, built → metric): *"Built an open-source DigiLocker SDK and simulator that cut integration-test setup from X to Y."*

---

## 21. Glossary

**Requester** — organization that asks users for consent to read their DigiLocker documents. **Issuer** — organization that issues documents into DigiLocker. **BYOK** — bring your own credentials. **PKCE** — Proof Key for Code Exchange. **URI (DigiLocker)** — identifier of a document, e.g. `in.gov.pan-PANCR-<number>`. **doctype** — five-character document type code. **HMAC** — keyed hash used to verify file integrity and sign meta calls.

---

## 22. Sources

- API Setu DigiLocker resource page — https://apisetu.gov.in/digilocker
- Requester – Meri Pehchaan API Specification v2.4 — https://cdn.apisetu.gov.in/portal/assets/Requester-MeriPehchaan-APISpecificationv2.4.pdf
- Partner Organisation Onboarding SOP — https://cf-media.api-setu.in/resources/Partners-SOP.pdf
- Requester Terms of Use (June 2025) — https://cf-media.api-setu.in/resources/DigiLocker-Terms-of-User-Requester-june-2025.pdf
- Requester workflow manual — https://cdn.apisetu.gov.in/portal/assets/workflow_requester.pdf
- Cashfree DigiLocker sandbox note (real Aadhaar required) — https://www.cashfree.com/docs/api-reference/vrs/v2/digilocker/digilocker-integration.md
