# apps/simulator — Phase 1 scope

**Intent:** the first version of the local DigiLocker-compatible HTTP server
(`docs/design.md` §9), scoped to the Phase 1 roadmap bar (§14): "happy path +
denial/cancel/expiry," done when a Node script completes a journey against
it. Full §9 (file/XML/HMAC endpoints, meta APIs, all 14 scenarios, Docker
image, full strictness validation) is later-phase scope.

**Goals:** a programmatic `startSimulator()` an in-process Node script (and
later, CI) can boot, drive a full OAuth journey against via plain `fetch`,
and shut down — proving `@lockerstack/core`'s state machine and
`@lockerstack/adapter-mock`'s sibling, a real (simulated) HTTP adapter path,
both reach `DOCUMENTS_READY` or a clean terminal failure state.

**Non-goals (this pass):** file/certificate/e-Aadhaar endpoints, HMAC
signing, meta APIs, pull document, the full 14-scenario list, Docker
packaging, the "SIMULATED" HTML consent page (that needs Playwright/TestKit,
Phase 3) — a plain redirect-based authorize endpoint stands in for it now.

## Scope decisions (mine, approved to proceed)

- **Framework:** Hono + `@hono/node-server`. Lightweight, ESM-native, good
  TS support; resolves the "Hono or Fastify" open choice in `design.md`'s
  tooling table.
- **Scenarios (4, not 14):** `success | denied | cancelled | token_expired`.
  - `expired_session` (client never calls back before its session TTL)
    needs **no simulator behavior at all** — it's already fully handled by
    `SessionMachine`'s TTL logic in `@lockerstack/core`, tested there. Not
    reimplemented here.
  - `token_expired` gives Phase 1 its "expiry" coverage and deliberately
    mirrors `adapter-mock`'s `token_invalid` scenario — same shape, so a
    later contract-test suite (design.md §9's "fidelity guard," Phase 2) can
    run against both with one test body.
  - `expired_consent`, `insufficient_scope`, `hmac_mismatch`,
    `pull_pending`, `upstream_530`, etc. are real §9 scenarios, deferred to
    a later simulator task, not dropped.
- **Scenario selection:** one global, process-wide `POST /__control/scenario`
  (no per-session isolation yet — one simulator process per test run is the
  assumed usage, matching how `adapter-mock` and the future TestKit use it).
  `POST /__control/reset` clears issued codes/tokens and resets to `success`.
- **`cancelled`'s wire shape:** the real spec has no documented
  "user abandoned consent" error code (only `user_loggedout` for logout).
  The simulator emits a synthetic `error=user_cancelled` redirect param —
  deterministic and fetch-testable, no real browser timeout needed. Noted
  in `docs/open-questions.md` as a documented simulator-only divergence.
- **Endpoints in scope**, mirroring `adapter-mock`'s method surface minus
  file/meta/pull/revoke/refresh:
  - `GET /public/oauth2/1/authorize` — scenario-driven redirect only, no
    real consent page yet.
  - `POST /public/oauth2/2/token` — exchanges `code` for a token set; PKCE
    `code_verifier` is checked against the stored `code_challenge` using
    `@lockerstack/core`'s `verifyCodeChallenge` (real crypto, not stubbed).
  - `GET /public/oauth2/1/user`, `GET /public/oauth2/2/files/issued` —
    bearer-token-gated; `token_expired` scenario makes both 401.
- **Package shape:** `apps/simulator`, unscoped npm name `simulator` (per
  `design.md` §6's packages table — "keep DigiLocker out of package
  names," already true), depends on `@lockerstack/core` for PKCE
  verification only; everything else mirrors the real wire format
  (snake_case JSON, `error`/`error_description`), not core's SDK types,
  since this process stands in for the upstream server, not the SDK.
  Excluded from Changesets versioning (already in `.changeset/config.json`'s
  `ignore` list).
- **Public API:** `startSimulator(options?): Promise<{ url: string; close(): Promise<void> }>`,
  the same shape `design.md` §10 already promises TestKit will use later.
  A thin CLI (`bin/simulator.js`) wraps it for manual/Docker use, cheap to
  include now.

**What's left to the builder (the plan):** exact session/code storage shape,
exact HTTP status codes and JSON field names per endpoint, test structure.
