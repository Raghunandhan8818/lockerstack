# CLAUDE.md

Guidance for Claude Code (and human contributors) working in this repo.

## What this is

LockerStack: an independent, open-source DigiLocker **requester** SDK,
simulator and test kit. See `docs/design.md` for the full architecture,
roadmap and decisions, and `docs/open-questions.md` for known spec gaps.
This is not affiliated with DigiLocker/NeGD/MeitY — keep that disclaimer
intact anywhere it currently appears.

## Workflow

- **One package at a time.** Follow the roadmap in `docs/design.md` §14.
  Don't start the next package until the current one builds, is tested,
  and is merged.
- Every non-trivial package gets a short plan (via `superpowers:writing-plans`
  or equivalent) before implementation starts — this project treats planning
  as part of the work, not overhead to skip.
- Use `superpowers:test-driven-development` for new packages: write a
  failing test for the behavior, then implement.

## Tooling

- **Package manager:** pnpm workspaces (`packageManager` field is pinned —
  don't use npm/yarn).
- **Build orchestration:** Turborepo (`turbo.json`). Add a `build`/`test`/
  `lint`/`typecheck` script to every new package so Turbo can pick it up.
- **Language:** TypeScript, strict mode, ESM-only (`"type": "module"`).
  Extend `tsconfig.base.json` from each package; don't loosen `strict`,
  `noUncheckedIndexedAccess`, or `exactOptionalPropertyTypes` per-package.
- **Lint/format:** Biome (`biome.json`) — single tool, no ESLint/Prettier.
  Run `pnpm lint` / `pnpm format`. Markdown files are excluded from Biome
  (hand-formatted; Biome's table reflow is unwanted there).
- **Tests:** Vitest. Target ≥90% coverage on `core` and the state machine
  (per `docs/design.md` §19); other packages should have meaningful
  coverage but aren't held to that bar.
- **Package bundler:** tsup for publishable packages.
- **Versioning/releases:** Changesets (`.changeset/`). Every PR that
  changes a published package's behavior needs a changeset
  (`pnpm changeset`). Apps (`demo-*`, `simulator`) are excluded — see
  `.changeset/config.json` `ignore` list.
- **Commits:** Conventional Commits, enforced by commitlint via a husky
  `commit-msg` hook. Use `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`,
  `test:`, `ci:` prefixes. A husky `pre-commit` hook runs `biome check
  --staged`.

## Coding conventions

- **Adapters, not forks.** Any new upstream (aggregator, alternate
  provider) is a new `packages/adapter-*` implementing the
  `DigiLockerAdapter` interface from `@lockerstack/core` — never a fork of
  the SDK or a provider-specific branch inside it.
- **Everything injectable.** Clock, HTTP client, logger, token store are
  constructor/config args, never reached for globally (`Date.now()`,
  `fetch` directly, `console.log`) inside `core` or the adapters — this is
  what makes the simulator/mock swap and deterministic CI tests possible.
- **No persistence by default.** Don't add caching/storage inside `core`
  or an adapter unless a store is explicitly configured by the caller.
- **Validate at the edges.** Use Zod schemas for anything crossing a
  network boundary (authorize params, token responses, webhook-like
  callbacks) so malformed upstream data fails loudly and typed.
- **Security defaults are not configurable away**: PKCE S256 + `state`
  generation/verification, HMAC verification on file downloads, token
  redaction in logs. If a feature needs to disable one of these, that's a
  design discussion, not a quick flag.
- **Error taxonomy.** New failure modes are typed errors added to the
  taxonomy in `docs/design.md` §8.6 (in `@lockerstack/core`), not ad hoc
  thrown strings/generic `Error`.
- **Spec-pinned.** The simulator and `adapter-direct` target the spec
  version in `docs/design.md`'s header. If behavior must diverge from the
  spec (see `docs/open-questions.md`), comment why at the point of
  divergence.

## Branding / compliance

- No DigiLocker or Government of India logos/marks anywhere in this repo.
- The simulator's consent UI must stay visibly labelled "SIMULATED".
- Don't commit real credentials, real Aadhaar/PAN numbers, or any live
  DigiLocker response data — simulator fixtures must be synthetic.

## Running things

```
pnpm install        # install workspace deps
pnpm build           # turbo build across packages
pnpm test            # turbo test across packages
pnpm lint            # biome check .
pnpm format          # biome format --write .
pnpm typecheck       # turbo typecheck across packages
pnpm changeset       # record a changeset for a package change
```
