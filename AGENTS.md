# Working agreement — astra-dsh-access-gate

## Hard rules

1. **Fail-closed.** Every authorisation decision denies on doubt: an unknown
   user, a hashing failure, a rate-limit overflow and an internal error all
   reject. Nothing in this plugin may fail open.
2. **No secrets in the clear or in logs.** Passwords are stored only as
   hashes (`hash.ts`); tokens are compared with timing-safe comparison; no
   secret is ever logged, echoed or serialised.
3. **The gate is the only door.** Surface plugins must not implement their own
   credential checks; they consume this gate's decision.
4. **The contract is the SSOT.** Behaviour changes start in the design docs,
   land with the tests and the code in one batch.

## Change ladder (astra-harness GOVERNANCE §10)

- L0 bug fix: fix directly, add the regression test with the fix.
- L1 behaviour change: tests first, code second.
- L2 contract change: docs → CI tests → code, one batch.

## Branches

`main` (releases, tags) ◀ PR ◀ `development` (integration) ◀ `feat/*`.

## Commits

Conventional commits, GPG-signed, repo-local identity
(`Alrcatraz <alrcatraz@gmx.com>`, signingkey `B01ECDF27D2D156D`).
