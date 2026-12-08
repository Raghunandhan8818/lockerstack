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

Status: Phases 1–4 of the roadmap are built and merged — `core`,
`adapter-mock`, the `simulator`, `adapter-simulator`, a minimal clickable
`demo-web`, `@lockerstack/server`, `@lockerstack/adapter-direct`
(**unverified** against live DigiLocker), `@lockerstack/testkit`
(scenario helpers, `runJourney`, Vitest matchers, a zero-secret GitHub
Action), `@lockerstack/react` (`useDigiLocker()`, redirect mode only),
and the `lockerstack` CLI (`doctor`, `simulate`, `init`) all exist and
pass their own tests. Phase 4's "demo app" roadmap item is delivered via
`lockerstack init`'s scaffolded output, not a separate package — see
`docs/superpowers/specs/2026-12-08-phase4-design.md` for why. Pluggable
stores beyond `createMemoryStore()`, React Native, and a docs site
haven't started. See [`docs/design.md`](docs/design.md) for the full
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

For the design doc and open questions rendered as a browsable site:

```
pnpm --filter docs build
node apps/docs/bin/docs.js
```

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
| `@lockerstack/react` | ✅ built | `useDigiLocker()` hook for web (redirect mode only; popup mode and React Native not yet implemented) |
| `@lockerstack/react-native` | planned | Same hook API for React Native |
| `@lockerstack/testkit` | ✅ built | `startScenarioSimulator`, `FakeClock`, `runJourney`, Vitest matchers, zero-secret GitHub Action (monorepo-only until `simulator` is published) |
| `lockerstack` (CLI) | ✅ built | `doctor`, `simulate`, `init` (scaffolds a runnable demo app — this *is* the roadmap's "demo app" item; `simulate` is monorepo-only until `simulator` is published) |
| `docs` | ✅ built | Browsable site rendering `docs/design.md`/`docs/open-questions.md` plus the package table above |

## License

Apache-2.0. See [LICENSE](LICENSE).
