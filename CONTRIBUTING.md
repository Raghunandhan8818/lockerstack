# Contributing to LockerStack

LockerStack is an independent, open-source project (not affiliated with
DigiLocker/NeGD/MeitY). Contributions are welcome.

## Setup

```
pnpm install
pnpm build
pnpm test
```

Requires Node 20+ and pnpm (see `package.json#packageManager`).

## Ground rules

- **Adapters, not forks.** New upstreams (e.g. an aggregator) should be a new
  `packages/adapter-*` implementing the `DigiLockerAdapter` interface from
  `@lockerstack/core`, not a fork of the SDK.
- **Spec-pinned.** The simulator and `adapter-direct` target the spec version
  pinned in `docs/design.md`. Call out any divergence explicitly.
- **No real credentials in tests.** CI must run with zero secrets, against
  the simulator or mock adapter.
- **Security defaults stay on.** PKCE, state checks, HMAC verification and
  token redaction are not optional flags.

## Branding

Don't use DigiLocker or Government of India logos/marks anywhere in this
repo. The simulator's consent UI must stay visibly labelled "SIMULATED".

See `docs/design.md` for the full architecture and roadmap, and
`docs/open-questions.md` for known spec gaps.
