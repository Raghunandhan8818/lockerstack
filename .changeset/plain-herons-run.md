---
"@lockerstack/testkit": minor
---

Add `@lockerstack/testkit`: scenario-driven simulator control
(`startScenarioSimulator`, `setScenario`), a `FakeClock` for testing
session expiry without waiting, a `runJourney` helper that drives a
full session end-to-end against a real simulator and a real
`@lockerstack/server`, and Vitest `matchers` (`toBeConsented`,
`toHaveDocument`, `toBeDenied`, `toBeCancelled`, `toBeExpired`) to
assert on the result. `vitest` is a peer dependency — call
`expect.extend(matchers)` yourself.

**Known limitation:** `testkit` depends on `simulator` as a real
(non-dev) dependency, and `simulator` is currently `private` and
excluded from this project's changesets. Until `simulator` is published
separately (a release-policy decision, tracked as follow-up work),
`startScenarioSimulator`/`runJourney` only work inside this monorepo —
`@lockerstack/testkit` is not yet standalone-installable from npm.
