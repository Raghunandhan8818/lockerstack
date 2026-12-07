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

Status: early development, pre-release. See [`docs/design.md`](docs/design.md)
for the full design doc, target spec version, and known open questions.

## Packages (planned)

| Package | Responsibility |
|---|---|
| `@lockerstack/core` | Types, normalized document models, session state machine, error taxonomy, PKCE/state utilities |
| `@lockerstack/server` | Session + callback + document-fetch API, framework adapters |
| `@lockerstack/adapter-direct` | Talks to live DigiLocker per the pinned spec (BYOK) |
| `@lockerstack/adapter-simulator` / `adapter-mock` | Same interface against the simulator / in-process |
| `@lockerstack/store-*` | Pluggable session/token store: memory, Redis, SQL |
| `@lockerstack/react` | `useDigiLocker()` hook for web |
| `@lockerstack/react-native` | Same hook API for React Native |
| `@lockerstack/testkit` | Playwright helpers, Vitest/Jest matchers, GitHub Action |
| `lockerstack` (CLI) | `init`, `doctor`, `simulate` |

## License

Apache-2.0. See [LICENSE](LICENSE).
