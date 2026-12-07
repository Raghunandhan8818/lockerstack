---
"@lockerstack/adapter-simulator": minor
---

Add `@lockerstack/adapter-simulator`: an HTTP-client implementation of the
`DigiLockerAdapter` interface that talks to a real running `simulator`
instance. Implements `buildAuthorizationUrl`, `exchangeCode`, `getUser`,
`listIssued`, and a no-op `revoke`. `getFile`, `getCertificateXml`,
`getEAadhaarXml`, `pullDocument`, and `meta.*` reject with a typed
`ConfigurationError` until the Phase 1 simulator implements those routes.
