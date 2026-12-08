---
"@lockerstack/adapter-mock": minor
---

Add `@lockerstack/adapter-mock`: an in-process implementation of the
`DigiLockerAdapter` interface backed by synthetic fixtures, for fast unit
tests without a network round trip. Supports a `scenario` option to
simulate `success`, `token_invalid`, `insufficient_scope`,
`consent_expired`, `hmac_mismatch`, `pull_pending`, and
`upstream_unavailable` journeys.
