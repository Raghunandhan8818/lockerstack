---
"lockerstack": minor
---

Add the `lockerstack` CLI: `doctor` (validates redirect URI shape, base
URL reachability, client credentials, and simulator URL presence from
env vars — never throws on missing values), `simulate` (boots a real
simulator and optionally sets a scenario via its control API), and
`init` (scaffolds a small, real, runnable demo app — a Hono server on
`@lockerstack/server` + `@lockerstack/adapter-simulator`, plus a plain
HTML page — into a target directory; refuses to overwrite existing
files without `--force`).

**Known limitation:** `simulate` depends on `simulator` as a real
(non-dev) dependency, and `simulator` is currently `private` and
excluded from this project's changesets — the same limitation already
documented for `@lockerstack/testkit`. Until `simulator` is published
separately, `lockerstack simulate` only works inside this monorepo.
