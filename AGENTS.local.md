# Private layer — machine and identity specifics (never published).

## Paths

- Dev copy: HC01 `~/Projects/hermes-projects/angelia/astra-dsh-access-gate`
- Forgejo: `http://ds425plus.nb.internal:3000/alrcatraz/astra-dsh-access-gate`
  (push over SSH: `ssh://git@ds425plus.nb.internal:3022/...`)

## Identity

- Repo-local: `Alrcatraz <alrcatraz@gmx.com>`, signingkey `B01ECDF27D2D156D`,
  `commit.gpgsign = true`, `tag.gpgsign = true`.

## Remotes

- `origin` → Forgejo (private). No public mirror for this repository.

## Tests

- `npx vitest run` (vitest 3; no build step required).
