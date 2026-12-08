---
"@lockerstack/server": minor
---

Add `@lockerstack/server`: a Hono-coupled session, callback, and
document-fetch SDK driving `@lockerstack/core`'s state machine against a
`DigiLockerAdapter` and a pluggable `SessionStore`. Exposes
`createLockerStackServer(config)` with `createSession`, `handleCallback`
(takes a Hono `Context`, returns a `Response`), and `fetchDocuments`
(cached after the first call), plus a first `createMemoryStore()`
implementation of `SessionStore`.
