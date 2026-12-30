# @astra-lab-group/astra-dsh-access — design and contract

Status: first version. Scope: the admission rule on the `connection` carrier.

## Purpose

Admission by **who the caller is**, not by what the caller claims. The harness's
native gate (a launch token exchanged for a signed cookie) has no loopback
exemption, which is right for a browser but awkward for a fleet that needs
machine access without a human clicking a URL. This plugin adds exactly that
exemption — and nothing else.

## The rule

| Caller | Admitted as |
|:--|:--|
| loopback socket | full — no credential needed |
| remote socket presenting the fleet key | full |
| anything else | ordinary — falls through to the native cookie gate |

- **Locality comes from the TCP peer address** (`req.socket.remoteAddress`).
- **Identity comes from the `Authorization: Bearer` key.**
- "Full" means the carrier stops asking; it never bypasses an authorisation the
  host applies afterwards (peer principals and their policies are unchanged).

## Why the `Host` header is forbidden here

A plugin in this role once decided locality from the `Host` request header —
which the caller writes. Sending `Host: 127.0.0.1` from another machine was
enough to open the WebUI, the API, and every plugin route on that port. The
incident is the reason this contract names the peer address explicitly and
rejects the header by name.

## Failure semantics

- A missing or wrong key from a remote socket is not an error: the caller is
  ordinary and meets the native gate.
- Key comparison is constant-time; a malformed header is "no key".
- A loopback socket is always full, regardless of headers.

## Non-goals

User management, trust tiers, rate limiting, per-route policies. This plugin
decides admission only.
