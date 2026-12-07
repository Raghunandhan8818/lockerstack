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

Commits are checked against Conventional Commits (`commitlint`, via a husky
hook) and staged files are checked with Biome (`pnpm lint` / `pnpm format`)
before commit.

## Ground rules

See [`CLAUDE.md`](CLAUDE.md) for the full set of coding conventions, tooling
choices and workflow rules (one package at a time, adapters not forks,
everything injectable, security defaults, etc.) — it applies to every
contributor, not just Claude Code.

## Branding

Don't use DigiLocker or Government of India logos/marks anywhere in this
repo. The simulator's consent UI must stay visibly labelled "SIMULATED".

See `docs/design.md` for the full architecture and roadmap, and
`docs/open-questions.md` for known spec gaps.
