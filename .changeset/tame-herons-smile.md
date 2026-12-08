---
"@lockerstack/core": minor
---

Add `@lockerstack/core`: shared types, normalized document models, the
`DigiLockerAdapter` interface, the session state machine (`SessionMachine`
and pure `transition()`), the typed error taxonomy (`LockerStackError` and
its 14 subclasses), and PKCE/state generation and verification utilities
(`generateCodeVerifier`, `generateCodeChallenge`, `generateState`,
`verifyCodeChallenge`).
