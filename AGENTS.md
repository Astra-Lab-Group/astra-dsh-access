# AGENTS.md — @astra-lab-group/astra-dsh-access

## Scope

The Astra Harness access gate, published as `@astra-lab-group/astra-dsh-access`. A DSH plugin for
the Host connection carrier: admission by who the caller is — a loopback socket
or a bearer key — ahead of DSH's own launch-token cookie gate, plus an optional
human login page (`/login`).

It patches the public `connection` service surface only (`admit`,
`admitConnection`, `requestRejection`, `authorizeIndex`), so the same package
installs on stock DSH and on Astra Harness.

## Layout

- `src/` — admission (`admits`), the login page and its account store, the
  rate limiter and the form plumbing.
- `tests/` — unit tests for admission and the login path.
- `docs/design/main.md` — the package contract.

## Commands

```sh
pnpm install
pnpm run build
pnpm run typecheck
pnpm test
```
