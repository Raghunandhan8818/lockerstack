# `@lockerstack/adapter-direct` design

## Intent

Phase 2 roadmap item (`docs/design.md` §14: "Server SDK, stores,
`adapter-direct`, contract tests"). This package implements the
`DigiLockerAdapter` interface from `@lockerstack/core` against the real,
live DigiLocker service (BYOK — bring your own client credentials), so
`@lockerstack/server` can run the exact same app code against either
`adapter-simulator` or `adapter-direct` — the Phase 2 done-criterion in
§14. It mirrors `adapter-simulator`'s shape (HTTP client over injected
`fetch`, Zod validation at the network boundary, typed errors from the
taxonomy) rather than inventing a new pattern.

Per `docs/design.md` §15/§17 (no sandbox URL is published, and live-mode
onboarding requires DigiLocker registration this project doesn't have),
this package cannot be exercised against the real service during
development. It is **spec-conformant, unverified** until someone with
real credentials runs it — the same status `docs/design.md` already
assigns to live mode generally. Tests run against a local fake HTTP
server shaped exactly like DigiLocker's documented request/response
contracts (per `docs/design.md` §7), not against the simulator (whose
shapes are deliberately simplified and already differ from the real
spec in places noted in `docs/open-questions.md`).

## Goals

- Implement `buildAuthorizationUrl`, `exchangeCode`, `getUser`,
  `listIssued` against the real endpoints in `docs/design.md` §7.1–7.4:
  - `GET /public/oauth2/1/authorize` (§7.1) — not an API call, just URL
    construction; echoes every `AuthorizeInput` field the spec documents
    as a query param.
  - `POST /public/oauth2/2/token` (§7.2, v2) for `exchangeCode`, per the
    decision below.
  - `GET /public/oauth2/1/user` (§7.3) for `getUser`.
  - `GET /public/oauth2/2/files/issued` (§7.4) for `listIssued`.
- Default base URL: the production host from the spec,
  `https://digilocker.meripehchaan.gov.in`, overridable via config (no
  sandbox URL is published to default to instead).
- Client authentication: HTTP Basic (`client_id`/`client_secret`), per
  §7.2 — the spec's first-listed option and the one that keeps secrets
  out of a form body that might get logged.
- Zod schemas validate every response at the boundary (same rule as
  `adapter-simulator` and CLAUDE.md's "validate at the edges").
- Typed errors from the taxonomy on every failure path: `TokenInvalid`
  (401/`invalid_token`, 400/`invalid_grant`), `InsufficientScope` (403),
  `UpstreamUnavailable` (530/5xx and network failures), `SpecMismatch`
  (response doesn't match the documented shape).

## Non-goals (this round)

- `getFile`, `getCertificateXml`, `getEAadhaarXml`, `pullDocument`,
  `meta.*` — stub with `ConfigurationError`, same as
  `adapter-simulator` ships today. These need HMAC verification
  (`getFile`/`getCertificateXml`/`getEAadhaarXml`) and meta-call signing
  (`meta.*`, §7.5) that are real, separate pieces of work — not a
  smaller version of this package's scope, a different one.
- `refresh()` — the v1 refresh-token API's status is an open question
  (`docs/open-questions.md` #2); not implementing it now avoids
  committing to an endpoint the spec itself is inconsistent about.
- `revoke()` — `POST /public/oauth2/1/revoke` exists in the spec but
  isn't exercised by any current caller (`@lockerstack/server` never
  calls `adapter.revoke`); stub as a documented no-op like
  `adapter-simulator`'s, with a comment pointing at this gap rather than
  silently guessing at its request shape.
- v1 token endpoint (`POST /public/oauth2/1/token`) — not implemented
  this round per the decision below; left as a documented future
  `tokenEndpoint: 'v1'` config option, not built now.
- Live verification — out of reach without DigiLocker credentials. The
  package ships labeled unverified; verifying it is separate work for
  whoever has real access.

## Anti-goals

- Don't let this package silently diverge from `adapter-simulator`'s
  established conventions (fetch injection, Zod-at-the-edge, the same
  `fetchOrUpstreamUnavailable`/`parseResponseBody` helper shapes) without
  a reason — consistency here is what makes "same app code, swap the
  adapter" actually true.
- Don't invent a sandbox URL or pretend one exists; the caller must set
  `baseUrl` explicitly for anything other than production.
- Don't guess at response shapes `docs/design.md` doesn't document —
  where the spec is silent or inconsistent (open-questions.md), either
  leave the path unimplemented (as above) or comment the guess at the
  point it's made, per CLAUDE.md's spec-pinned rule.

## Constraints

- TypeScript strict/ESM, extends `tsconfig.base.json`.
- Depends only on `@lockerstack/core` (workspace) and `zod` — same
  dependency footprint as `adapter-simulator`.
- Vitest; meaningful coverage, not held to `core`'s ≥90% bar.
- Biome clean, Conventional Commits, one changeset.
- `client_secret` is a constructor/config arg (never reached-for
  globally), and is never logged — it's used only inside the HTTP Basic
  header and, in a future meta-call package, inside an HMAC computation.

## Decision: token endpoint version

**v2 by default, v1 left unimplemented this round** — per your call.
Matches the changelog's stated direction (v1/refresh "removed" as of
v2.0) and keeps `exchangeCode`'s shape identical to what
`adapter-mock`/`adapter-simulator` already model: a bare `TokenSet`
(`accessToken`, `expiresIn`, `tokenType`, optional `scope`/`idToken`),
with `getUser` as a separate, required second call — exactly
`docs/design.md` §7.3's "call the user API once after obtaining the
token" guidance. `LockerStackServerConfig` and `fetchDocuments` in
`@lockerstack/server` already assume this two-call shape (Task 3/4 of
the server plan), so this is also the path that needs zero changes
there. A `tokenEndpoint: 'v1' | 'v2'` config field is named here as
future work but not built now — v1's richer response (refresh_token,
digilockerid, name, dob inline) is a genuinely different `TokenSet`
shape, not a smaller version of v2's, and deserves its own plan if a
caller's registered client turns out to require it.

## API sketch

```ts
import { createDirectAdapter } from '@lockerstack/adapter-direct';

const adapter = createDirectAdapter({
  clientId: 'your-client-id',
  clientSecret: process.env.DIGILOCKER_CLIENT_SECRET!,
  // baseUrl defaults to https://digilocker.meripehchaan.gov.in
});
```

Mirrors `adapter-simulator`'s `createSimulatorAdapter({ baseUrl,
fetchImpl? })` shape, with `clientId`/`clientSecret` added (the
simulator doesn't need them since it isn't checking real credentials).

## Test strategy

A local fake HTTP server (plain Node `http.createServer`, no framework
dependency needed for a handful of fixed routes) standing in for
DigiLocker itself, returning fixture responses shaped exactly like
`docs/design.md` §7.2–7.4's documented fields (`access_token`,
`expires_in`, `token_type`, `scope`, `id_token`; `digilockerid`, `name`,
`dob`, `gender`, `eaadhaar`, `reference_key`, `mobile`, `picture`,
`email`; the issued-documents array) — not the simulator's shapes, which
already differ in small ways. Covers: happy path for each of the four
operations, the 401/`invalid_token`, 403/`insufficient_scope`, and
530/`partner_service_unresponsive` error codes from §7.7, a
non-JSON/malformed response (`SpecMismatch`), and a network failure
(`UpstreamUnavailable`) — the same matrix `adapter-simulator`'s test
suite already covers, adapted to the real endpoint paths and field
names.

## Resolved mechanics (settled by the builder, per the check below)

1. **`listIssued`'s response shape is ambiguous in the spec** (bare array
   vs. an `{ items: [...] }` envelope, which the live service is widely
   reported to use). Accept both via a Zod union; normalize to a bare
   `IssuedDocument[]` internally. Commented at the point of ambiguity per
   CLAUDE.md's spec-pinned rule, since this can't be verified without
   live access.

2. **HTTP-status/error-code → typed-error mapping**, replacing
   `adapter-simulator`'s simpler "every non-2xx is `TokenInvalid`":
   - `401 invalid_token` → `TokenInvalid`
   - `403 insufficient_scope` → `InsufficientScope`
   - `400 invalid_grant` → `TokenInvalid` (bad/expired/reused code — a
     runtime condition, matches `adapter-simulator`'s precedent)
   - `400 invalid_client` / `400 invalid_grant_type` → `ConfigurationError`
     (these indicate the caller's own `clientId`/`clientSecret`/grant
     setup is wrong, not an upstream or token-state problem)
   - any other 4xx with a parseable `{ error, error_description }` body →
     `TokenInvalid`, with the raw `error` preserved as `upstreamError`
     (closest existing taxonomy fit; keeps unrecognized codes debuggable
     rather than crashing the adapter)
   - `5xx`/`530` (`partner_service_unresponsive`, `repository_service_*`,
     `unexpected_error`, or any 5xx) → `UpstreamUnavailable` with the real
     `httpStatus`
   - a non-JSON body on a `5xx` (e.g. an HTML gateway page) →
     `UpstreamUnavailable`, not `SpecMismatch` — a malformed 5xx is an
     outage, not a spec violation
   - a non-JSON body on a `4xx`, or a `2xx` that fails its success schema
     → `SpecMismatch`, as `adapter-simulator` already does
   - Precedence: HTTP status selects the family (4xx vs 5xx) first; the
     `error` field selects the specific class within 4xx.

3. **Optional `AuthorizeInput` fields are echoed as-is, with no
   client-side validation**: `scope`, `acr`, `reqDoctype` (joined with
   `,` as `req_doctype`), `consentValidTill` (as `consent_valid_till`),
   `prompt`, `loginHint` (as `login_hint`), `dlFlow` (as `dl_flow`) — all
   included only when present on the input. No cross-field checks
   (e.g. rejecting `loginHint` without `prompt=login_mobile`) and no
   character-rule validation on `purpose`/`serviceName` — DigiLocker
   validates these server-side, and duplicating that validation client-side
   adds maintenance burden the spec doesn't ask for (consistent with
   "adapters, not forks" keeping the adapter thin). Spec params with no
   `AuthorizeInput` field (`verified_mobile`, `amr`, `pla`, `plsignup`,
   `ulsignup`) are out of scope, confirming the design's "echoes every
   `AuthorizeInput` field" wording.

4. **All documented v2 token fields with a `TokenSet` slot are mapped**:
   `accessToken`, `expiresIn`, `tokenType` (required); `scope`, `idToken`,
   `consentValidTill`, `mobile`, `purpose` (optional, mapped when
   present). `token_type` is matched case-insensitively
   (`/^bearer$/i`) and normalized to the literal `'Bearer'`, per
   `docs/open-questions.md` #9 noting the spec's own sample typos.
   `expires_in` stays a strict `z.number()` — the spec documents it as a
   number; if live testing ever finds otherwise, that's a comment at the
   point of divergence then, not a guess now.

5. **`id_token` is passed through raw and unverified**, with a code
   comment pointing at `docs/open-questions.md` #3 (id_token verification
   is an open question, not a gap this package introduces — nothing in
   the current taxonomy claims to verify it, so passing it through
   unverified doesn't regress an existing security default).

6. **No `clientId` cross-check between config and `AuthorizeInput`.**
   `buildAuthorizationUrl` uses `input.clientId` (per-call, matching
   `adapter-simulator`'s existing precedent exactly); `config.clientId`
   is used only for the Basic-auth header on `exchangeCode` (`core`'s
   `ExchangeInput` has no `clientId` field at all). A caller passing
   mismatched values is a caller bug the type system doesn't catch
   today for `adapter-simulator` either — not a new problem this
   package needs to solve.

7. **`getUser`'s optional fields accept `null` or absence**, normalized
   to `undefined` before mapping into `DigiLockerUser` (whose fields are
   `string | undefined`, never `string | null`) — real APIs commonly
   send explicit `null` for a missing optional field. `dob` is accepted
   as any string; no DDMMYYYY format validation, matching
   `adapter-mock`/`adapter-simulator`'s existing leniency there.

8. **The token request body includes `client_id` alongside the Basic
   auth header** (common OAuth2 requirement even when Basic auth is
   used) plus `grant_type=authorization_code`, `code`, `redirect_uri`,
   `code_verifier`. This is a best-effort default, commented as unverified
   against live DigiLocker like everything else in this package.

9. **Release scaffolding matches `adapter-simulator`'s**: same
   `package.json`/`tsconfig.json` shape, tsup build, one changeset. An
   optional `logger` field is added to `DirectAdapterConfig` (CLAUDE.md:
   injectable, not reached-for), and `createDirectAdapter` calls it once
   at creation time — `logger?.('info', 'adapter-direct is unverified
   against the live DigiLocker service — see docs/design.md §15/§17')`
   — so a caller who opts into logging gets a standing reminder of this
   package's unverified status.

## Test matrix

Happy path for each of the four operations; `401 invalid_token`,
`403 insufficient_scope`, `400 invalid_client`, `400 invalid_grant_type`,
`400 invalid_grant`, an unrecognized `400` error code, `530
partner_service_unresponsive`, a non-JSON `5xx` body, a non-JSON `4xx`
body, a `2xx` response failing its schema, a network failure
(`UpstreamUnavailable` via a rejected `fetchImpl`), `listIssued` against
both the bare-array and `{ items }`-envelope response shapes, `getUser`
with `null` optional fields, `token_type` arriving as `bearer` (lowercase)
— run against the local fake HTTP server described above, not the
simulator.

## What's left to the builder

- Exact Basic-auth header construction (`Buffer.from(...).toString('base64')`
  — straightforward, no design choice).
- Whether the fake test server lives in `packages/adapter-direct/test/fixtures/`
  or inline in the test file — a file-organization call, not a design one.
- Exact Zod schema field lists for `getUser`/`listIssued` responses —
  pinned by §7.3/§7.4's documented field names and the resolved mechanics
  above; the builder writes the schemas, not a new field list.
