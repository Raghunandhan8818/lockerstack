---
"@lockerstack/adapter-direct": minor
---

Add `@lockerstack/adapter-direct`: an HTTP-client implementation of the
`DigiLockerAdapter` interface talking to the real, live DigiLocker
service (BYOK). Implements `buildAuthorizationUrl`, `exchangeCode` (v2
token endpoint), `getUser`, and `listIssued`, with a real spec-shaped
error-mapping table and a no-op `revoke`. `getFile`, `getCertificateXml`,
`getEAadhaarXml`, `pullDocument`, `meta.*`, and `refresh` are not yet
implemented. **Unverified against live DigiLocker** — no sandbox exists
and this project has no live credentials; tested against a local fake
HTTP server shaped to match the documented spec. See
`docs/design.md` §15/§17 before using this against production traffic.
