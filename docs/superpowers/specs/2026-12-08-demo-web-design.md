# apps/demo-web — minimal clickable demo

**Intent:** prove the whole LockerStack stack works end-to-end in a real
browser, not just in tests — the user's own ask ("is there any way we can
test this in an app??"). This is deliberately the small Option 2 from
that conversation, built on top of the now-completed Option 3
(`@lockerstack/adapter-simulator`), per the agreed "3 then 2" order.

**Goals:** a single Node process a human can start and click through —
"Connect to DigiLocker (Simulated)" → redirected to the simulator's real
authorize page → redirected back → see the fetched fixture user and
documents rendered on a results page. Also expose the 3 failure scenarios
(`denied`, `cancelled`, `token_expired`) as separate buttons, so clicking
through all 4 is itself a manual smoke test of the whole system.

**Non-goals (this pass):** Next.js, React, React Native — `docs/design.md`
§6/§14 already plans a full `demo-web`/`demo-native` pair for Phase 4 with
richer UI. This is a plain Express-less Hono server rendering raw HTML
strings, reusing the same package name (`demo-web`, already anticipated in
`.changeset/config.json`'s `ignore` list) since Phase 4's eventual rewrite
is expected to replace this file-for-file, not coexist with it.

## Scope decisions

- **Stack:** Hono + `@hono/node-server` (same as `apps/simulator`, no new
  tooling to learn), depending on `@lockerstack/core`, `@lockerstack/adapter-simulator`,
  and `simulator` — all `workspace:*`.
- **Session state:** one in-memory "pending session" object
  (`{ codeVerifier, state }`) on the server — not multi-user-safe, fine for
  a single-human demo. No cookies/auth; this is a smoke-test harness, not
  a real app.
- **Boot sequence:** the demo process boots its own embedded `simulator`
  instance via `startSimulator()` on startup, then builds a
  `createSimulatorAdapter({ baseUrl: simulator.url })` — one process, one
  command, nothing external to run first.
- **Routes:**
  - `GET /` — a page with 4 buttons: Connect (Success), Connect (Denied),
    Connect (Cancelled), Connect (Token Expired).
  - `GET /start?scenario=<name>` — sets the embedded simulator's scenario
    via its control API, generates a fresh PKCE verifier/state via
    `@lockerstack/core`, stores the pending session, redirects to
    `adapter.buildAuthorizationUrl(...)`.
  - `GET /callback` — reads `code`/`error`/`state` from the query string.
    On `error`, renders a page showing which scenario fired. On `code`,
    verifies `state` matches the pending session, calls
    `adapter.exchangeCode` → `adapter.getUser` → `adapter.listIssued`,
    renders the fetched user + documents.
- **Still real TDD:** routes get Vitest tests via `app.request()` plus one
  real-socket end-to-end test per scenario, same rigor as every other
  package in this project — this is not treated as throwaway despite being
  a "demo."
