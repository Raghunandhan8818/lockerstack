# LockerStack

**SDK, simulator and test kit for DigiLocker requester integration.**

> ⚠️ **Disclaimer:** LockerStack is an independent, open-source project. It is
> **not affiliated with, endorsed by, or sponsored by** DigiLocker, NeGD, MeitY
> or the Government of India. The bundled simulator is clearly labelled as
> **SIMULATED** and must never be mistaken for the real DigiLocker service.

LockerStack makes DigiLocker **requester** integration easy for developers —
and, just as importantly, **testable in CI without real user state**.

- **SDK** — TypeScript backend SDK, React web SDK, React Native SDK.
- **Simulator** — a local DigiLocker-compatible server for development and CI.
- **TestKit** — helpers, matchers and a GitHub Action for success, denial,
  cancellation, expiry and error journeys.
- **BYOK** — bring your own DigiLocker requester credentials. Otherwise run
  against the simulator or an in-process mock. No vendor, no hosted backend,
  no proprietary service required.

Status: Phase 1 and Phase 2 of the roadmap are built and merged — `core`,
`adapter-mock`, the `simulator`, `adapter-simulator`, a minimal clickable
`demo-web`, `@lockerstack/server` (session + callback + document-fetch
SDK, Hono-coupled), and `@lockerstack/adapter-direct` (talks to the real,
live DigiLocker service — **unverified**, no sandbox or live credentials
exist to test it against) all exist and pass their own tests. Pluggable
stores beyond `createMemoryStore()` haven't started. Phase 3 is
underway: `@lockerstack/testkit` (scenario helpers, `runJourney`, Vitest
matchers, a zero-secret GitHub Action) is built; the `lockerstack` CLI
hasn't started. See [`docs/design.md`](docs/design.md) for the full
design doc, target spec version, and known open questions.

## Try it

```
pnpm install
pnpm --filter demo-web build
node apps/demo-web/bin/start.js
```

Open the printed URL and click "Connect to DigiLocker (Simulated)" — it
boots an embedded simulator, runs a real PKCE/OAuth round trip, and shows
the fetched (synthetic) user and documents.

## Packages

| Package | Status | Responsibility |
|---|---|---|
| `@lockerstack/core` | ✅ built | Types, normalized document models, session state machine, error taxonomy, PKCE/state utilities |
| `@lockerstack/adapter-mock` | ✅ built | In-process `DigiLockerAdapter` implementation for fast unit tests |
| `simulator` | ✅ built | Local DigiLocker-compatible HTTP server (SIMULATED) for development and CI |
| `@lockerstack/adapter-simulator` | ✅ built | HTTP-client `DigiLockerAdapter` implementation talking to a running simulator |
| `demo-web` | ✅ built (minimal) | Clickable smoke-test demo running fully against the simulator; a fuller Next.js version is planned for a later phase |
| `@lockerstack/server` | ✅ built | `createLockerStackServer`: `createSession`, `handleCallback` (Hono), `fetchDocuments`, plus `createMemoryStore()` |
| `@lockerstack/adapter-direct` | ✅ built (unverified against live DigiLocker) | `buildAuthorizationUrl`, `exchangeCode` (v2), `getUser`, `listIssued` against the real spec; no sandbox/credentials exist to verify it |
| `@lockerstack/store-*` | planned | Pluggable session/token store beyond memory: Redis, SQL |
| `@lockerstack/react` | planned | `useDigiLocker()` hook for web |
| `@lockerstack/react-native` | planned | Same hook API for React Native |
| `@lockerstack/testkit` | ✅ built | `startScenarioSimulator`, `FakeClock`, `runJourney`, Vitest matchers, zero-secret GitHub Action (monorepo-only until `simulator` is published) |
| `lockerstack` (CLI) | planned | `init`, `doctor`, `simulate` |

## License

Apache-2.0. See [LICENSE](LICENSE).
