# dsh-access-gate

Admission by **who the caller is**, not by what the caller claims.

A DSH plugin for the `connection` carrier. It complements the harness's own gate — a launch
token exchanged for a signed cookie — so a machine can reach the surface without a browser
round-trip, while a stranger reaching the port gets nothing.

## Why

DSH's native gate has no loopback exemption: every caller needs the cookie, and the cookie is
obtained by opening a token URL once. That is right for a browser, awkward for a fleet that
wants machine access without a human clicking a URL.

The obvious shortcut — "treat local and trusted hosts as authenticated" — is where this went
wrong once already. A plugin in this role decided locality from the **`Host` request header**,
which the caller writes. Sending `Host: 127.0.0.1` from another machine was enough to open the
whole surface: the WebUI, the API, and any plugin route on the same port.

This plugin decides locality from the **TCP peer address** (`req.socket.remoteAddress`) and
identity from an **`Authorization: Bearer` key**. Nothing else.

## Two scopes

| Caller | Admitted as |
|:--|:--|
| Loopback socket | full — no credential needed |
| Remote socket presenting the fleet key | full |
| Anything else | ordinary — falls through to DSH's native cookie gate |

"Full" here means the carrier stops asking; it does not bypass any authorisation the host
applies afterwards. Peer principals and their policies are unchanged — in current DSH only
non-owner kinds (a liveshare viewer) are restricted, and the owner is never checked.

## Install

```bash
dsh plugin --profile web add 'file:/path/to/dsh-access-gate'
```

Then provide the key through the environment, **never** in the config file:

```bash
printf 'ACCESS_GATE_KEY=%s\n' "$(openssl rand -hex 32)" >> ~/.dsh/iris.env   # chmod 600
```

Restart the service, then confirm by behaviour rather than by a log line — the carrier's logger is
not always wired into the host's journal:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9901/    # 200, admitted as loopback
curl -s -o /dev/null -w '%{http_code}\n' http://<host>:9901/       # 401, no credential
```

## Configuration

```yaml
- id: access-gate
  name: dsh-access-gate
  config:
    keyEnv: ACCESS_GATE_KEY   # variable name; the value stays in the environment
    keys: []                  # inline keys, for tests only
    allowLoopback: true       # false = loopback also needs the key
```

No key configured means the bearer path is inert: loopback is still admitted (unless
`allowLoopback: false`), remote callers are refused with 401.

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

- It gates the **carrier** (browser entry and API requests), not plugin routes. A plugin that
  serves its own HTTP surface must authorise its own callers — an installed plugin has to be
  safe on its own, so that responsibility does not belong to a shared gate.
- It does not decide what an admitted caller may do. That stays with the host's access model.
- Removing the plugin restores stock DSH behaviour: it wraps two carrier hooks and delegates
  unchanged whenever it does not recognise the caller.

## Licence

MIT.
