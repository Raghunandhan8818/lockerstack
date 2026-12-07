# Open Questions

Tracked copy of `docs/design.md` §17. Resolve before relying on live mode;
none of these block simulator/mock development.

| # | Gap | Impact | Plan |
|---|---|---|---|
| 1 | No sandbox base URL, test accounts or sandbox behaviour in the spec | Live verification | Check whether the demo citizen/partner portals referenced in the workflow manual still work; ask support |
| 2 | Refresh/v1 token APIs: removed in v2.0 per history, still documented in v2.4 | Token strategy | Config flags; confirm with support/sandbox |
| 3 | `id_token` verification details (keys, issuer, algorithm) not seen | OIDC verification | Check discovery/JWKS; ask support |
| 4 | XML certificate formats doc (v1.9) not yet read | Normalized PAN/DL/e-Aadhaar models | Read before Phase 2 |
| 5 | Allowed redirect schemes for mobile (custom schemes / universal links) unconfirmed | React Native design | Ask support; document findings |
| 6 | Full requester terms and SOP text only partly reviewed | Retention, branding, third-party use | Read in full |
| 7 | Partner portal configuration (redirect registration, approved doc types per client) not in spec | `doctor` checks, docs | Document after onboarding or via support |
| 8 | Rate limits, auth-code lifetime, refresh rotation unstated | Simulator realism | Make configurable; verify later |
| 9 | Sample JSON in the spec contains typos | Fixture accuracy | Follow described behaviour, not literal samples |
| 10 | Spec has no documented redirect error code for "user abandoned the consent page" (only `user_loggedout` for logout) | Simulator's `cancelled` scenario fidelity | `apps/simulator` emits a synthetic `error=user_cancelled` on `/authorize` redirects (see `docs/superpowers/plans/2026-12-08-lockerstack-simulator.md` Task 3) — a LockerStack invention, not part of the real spec; revisit if support clarifies the real behaviour |

## Questions to send to DigiLocker support

1. Is there a sandbox/UAT environment and base URL for requesters, and can an open-source SDK/simulator author get access for compatibility testing?
2. Are the refresh-token and v1 access-token APIs still supported in v2.4?
3. Where are the signing keys, issuer and algorithm for the `id_token` documented?
4. Are custom URL schemes or universal/app links permitted as `redirect_uri` for mobile clients?
5. Are there published rate limits, authorization-code lifetimes and refresh-token rotation rules?
6. Any restrictions on distributing an open-source SDK and simulator that mimics the requester API?
