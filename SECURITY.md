# Security Policy

LockerStack is BYOK: your DigiLocker requester credentials, backend and user
data stay on your own infrastructure. The SDK itself:

- Generates PKCE (S256) and `state` per session and verifies them on callback.
- Verifies the `hmac` header on every file/XML download; a mismatch throws.
- Never logs tokens; a redaction helper is applied to SDK logs.
- Persists nothing unless you configure a store — documents are returned to
  your app, not stored, by default.

## Reporting a vulnerability

Please open a private security advisory on GitHub (or email the maintainer —
see repo profile) rather than a public issue. Include reproduction steps and
affected package/version. We'll acknowledge within a few days.

## Scope

This policy covers the LockerStack packages in this repository. It does not
cover DigiLocker itself — report issues with the live DigiLocker service to
NeGD/MeitY through their own channels.
