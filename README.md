---
description: "Admission by **who the caller is**, not by what the caller claims."
kind: "package-reference"
---

# @astra-lab-group/astra-dsh-access

English | [中文](README.zh.md)

## Summary


Admission by **who the caller is**, not by what the caller claims.

A DSH plugin for the `connection` carrier. It complements the harness's own gate — a launch token exchanged for a signed cookie — so a machine can reach the surface without a browser round-trip, while a stranger reaching the port gets nothing.

## Table of Contents

- Why
- Two scopes
- Install
- Configuration
- Verify
- Scope and limits
- Licence
- Human login
- Configuration
- Two hard constraints

## Why

DSH's native gate has no loopback exemption: every caller needs the cookie, and the cookie is obtained by opening a token URL once. That is right for a browser, awkward for a fleet that wants machine access without a human clicking a URL.

The obvious shortcut — "treat local and trusted hosts as authenticated" — is where this went wrong once already. A plugin in this role decided locality from the **`Host` request header**, which the caller writes. Sending `Host: 127.0.0.1` from another machine was enough to open the whole surface: the WebUI, the API, and any plugin route on the same port.

This plugin decides locality from the **TCP peer address** (`req.socket.remoteAddress`) and identity from an **`Authorization: Bearer` key**. Nothing else.

## Two scopes

| Caller | Admitted as |
|:--|:--|
| Loopback socket | full — no credential needed |
| Remote socket presenting the fleet key | full |
| Anything else | ordinary — falls through to DSH's native cookie gate |

"Full" here means the carrier stops asking; it does not bypass any authorisation the host applies afterwards. Peer principals and their policies are unchanged — in current DSH only non-owner kinds (a liveshare viewer) are restricted, and the owner is never checked.

## Install

```bash
dsh plugin --profile web add 'file:/path/to/astra-dsh-access'
```

Then provide the key through the environment, **never** in the config file:

```bash
printf 'ACCESS_GATE_KEY=%s\n' "$(openssl rand -hex 32)" >> ~/.dsh/iris.env   # chmod 600
```

Restart the service, then confirm by behaviour rather than by a log line — the carrier's logger is not always wired into the host's journal:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9901/    # 200, admitted as loopback
curl -s -o /dev/null -w '%{http_code}\n' http://<host>:9901/       # 401, no credential
```

## Configuration

```yaml
- id: astra-access-gate
  name: '@astra-lab-group/astra-dsh-access'
  config:
    keyEnv: ACCESS_GATE_KEY   # variable name; the value stays in the environment
    keys: []                  # inline keys, for tests only
    allowLoopback: true       # false = loopback also needs the key
```

No key configured means the bearer path is inert: loopback is still admitted (unless `allowLoopback: false`), remote callers are refused with 401.

## Verify

```bash
# loopback: admitted
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9901/            # 200

# remote, no credential: refused — including a forged Host
curl -s -o /dev/null -w '%{http_code}\n' http://<host>:9901/               # 401
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: 127.0.0.1' http://<host>:9901/   # 401

# remote with the key: admitted
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $KEY" http://<host>:9901/  # 200
```

The third line is the regression test that matters: a forged `Host` must never widen access.

## Scope and limits

- It gates the **carrier** (browser entry and API requests), not plugin routes. A plugin that serves its own HTTP surface must authorise its own callers — an installed plugin has to be safe on its own, so that responsibility does not belong to a shared gate.
- It does not decide what an admitted caller may do. That stays with the host's access model.
- Removing the plugin restores stock DSH behaviour: it wraps the carrier's admission points (`requestRejection`, `authorizeIndex`, `admit`, `admitConnection`) and delegates unchanged whenever it does not recognise the caller.

## Licence

AGPL-3.0-or-later.

## Human login

`GET /login` serves a form; `POST /login` verifies a username and password against `~/.dsh/web-users.json` and, on success, redirects the browser to the URL that makes DSH mint its own signed session cookie. The plugin never signs a cookie itself: the launch token comes from `ctx.connection.authenticatedUrl(origin)`, where `origin` is built from the request's own socket and the listener's port, never from a header.

What that buys, and what it costs:

- **The cookie outlives a restart.** The signing secret is durable in the DSH home; only the launch token is per-process. A browser that has logged in once stays logged in across restarts, so nobody has to hunt for a token URL again.
- **One credential per person, not per machine.** The account store is keyed by username, so the same passphrase works from any device the person uses.
- **The account store holds scrypt records only.** `scripts/mint-user.mjs` reads the passphrase from stdin and prints the record; the plaintext never reaches disk, git, or this repository.
- **Failures are indistinguishable.** Unknown user, wrong password, disabled account and a throttled caller all answer the same sentence with the same status, so the form cannot be used to enumerate accounts. The throttle is per `(socket peer, username)` — ten failures, sixty seconds — and is never announced.

### Configuration

| Key | Default | Meaning |
|:--|:--|:--|
| `login.enabled` | `false` | serve `GET/POST /login` at all |
| `login.usersFile` | `~/.dsh/web-users.json` | account store, mode 600 |
| `login.usersFileEnv` | — | name of an environment variable that overrides the path |
| `login.maxFailures` | `10` | failures before a lock, per peer and username |
| `login.lockoutSeconds` | `60` | how long that lock lasts |
| `login.passwordless` | `false` | **reachable equals owner** — see below |

`login.passwordless: true` hands a session to any caller that can reach `/login`, with no credential at all. It is the same hole as the deleted `auth-exempt` plugin: reachability becomes authorisation, and a browser on that network can be steered into driving the host. It exists for a deliberate, temporary "this box is a demo" state and must never be left on.

### Two hard constraints

1. **Judged by socket, never by header.** Admission uses `req.socket.remoteAddress` and the `Authorization` header. Reading `Host` or `X-Forwarded-*` would let a caller choose its own privilege — the exact bug that made `Host: 127.0.0.1` open the whole surface.
2. **A proxy and loopback privilege cannot both be on.** If a forwarder sits in front of the listener, point it at the concrete bind address, not at `127.0.0.1`. Otherwise every proxied caller arrives as loopback and inherits the owner scope. With a proxy in place, the trust boundary belongs at the outermost listener, where the peer set can still be restricted.

## Dev Note

Developed in this repository: `pnpm run build` compiles and `pnpm run test` runs the suite.

## Model Experience

None, as the carrier gate authenticates HTTP callers before any request reaches a session.

#### KV Cache effect

It issues no model request and rewrites no session content; admitted traffic behaves exactly as it does without the gate.

## Known Limitations and Deferred Work

- **Carrier scope only** — plugin routes authorise themselves, so installing this gate does not protect a plugin's own HTTP surface.
- **Manual key distribution** — the bearer key reaches machines through the environment, which this package does not manage.
