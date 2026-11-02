/**
 * dsh-access-gate — admit the carrier's callers by who they are, not by what they claim.
 *
 * DSH's own gate is a launch token exchanged for a signed cookie, and it has no loopback
 * exemption: every caller, local or not, needs that cookie. This plugin adds two things on top
 * of it, and nothing else:
 *
 *   full     — a loopback socket, or a caller presenting the fleet key → admitted without a cookie
 *   ordinary — everyone else                                        → DSH's native cookie gate
 *
 * The decision reads `req.socket.remoteAddress` for locality and `Authorization: Bearer` for
 * identity. It never reads the `Host` header: that header is caller-written, and an earlier
 * plugin in this role decided locality from it, so `Host: 127.0.0.1` opened the whole surface
 * to any remote caller.
 *
 * Both carrier hooks are wrapped and delegated to unchanged when the caller is not recognised,
 * so removing the plugin restores stock behaviour exactly.
 */

import { timingSafeEqual } from 'node:crypto'

export const name = 'access-gate'

/** The carrier service whose admission hooks this plugin composes. */
export const inject = ['connection']

interface RequestLike {
  readonly headers?: Record<string, string | string[] | undefined>
  readonly socket?: { readonly remoteAddress?: string | undefined }
}

export interface GateConfig {
  /** Environment variable holding the fleet key; empty or absent disables the bearer path. */
  readonly keyEnv?: string
  /** Inline fleet keys (prefer `keyEnv`, which keeps the secret out of the config file). */
  readonly keys?: readonly string[]
  /** Admit loopback callers without a credential (default true). */
  readonly allowLoopback?: boolean
}

const LOOPBACK_V4 = /^127\./

/** Loopback by TCP peer address. */
export function isLoopback(request: RequestLike): boolean {
  const address = request.socket?.remoteAddress ?? ''
  if (address === '::1' || address === '::ffff:127.0.0.1') return true
  if (address.startsWith('::ffff:')) return LOOPBACK_V4.test(address.slice(7))
  return LOOPBACK_V4.test(address)
}

function presentedKey(request: RequestLike): string | undefined {
  const raw = request.headers?.['authorization']
  const header = Array.isArray(raw) ? raw[0] : raw
  if (typeof header !== 'string') return undefined
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match?.[1]?.trim()
}

function keyMatches(presented: string, expected: string): boolean {
  const a = Buffer.from(presented, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Resolve the configured keys once at boot; the config carries a variable name, not the secret. */
export function resolveKeys(config: GateConfig, env: NodeJS.ProcessEnv = process.env): string[] {
  const keys: string[] = []
  if (config.keyEnv !== undefined) {
    const value = env[config.keyEnv]
    if (typeof value === 'string' && value.trim() !== '') keys.push(value.trim())
  }
  for (const key of config.keys ?? []) {
    if (typeof key === 'string' && key.trim() !== '') keys.push(key.trim())
  }
  return keys
}

/** Whether this request is admitted without DSH's own token. */
export function admits(request: RequestLike, keys: readonly string[], allowLoopback = true): boolean {
  if (allowLoopback && isLoopback(request)) return true
  const presented = presentedKey(request)
  if (presented === undefined) return false
  return keys.some(key => keyMatches(presented, key))
}

type ConnLike = {
  requestRejection: (request: unknown) => unknown
  authorizeIndex: (request: unknown, response: unknown) => boolean
}

interface LoggerLike {
  readonly info?: (message: string) => void
  readonly warn?: (message: string) => void
}

interface GateContext {
  inject?: (names: string[], fn: (context: unknown) => void) => void
  logger?: LoggerLike
}

export function apply(ctx: GateContext, config: GateConfig = {}): void {
  const keys = resolveKeys(config)
  const allowLoopback = config.allowLoopback !== false

  const install = (connCtx: unknown): void => {
    const conn = (connCtx as { connection?: ConnLike }).connection
    if (!conn) return
    if (keys.length === 0 && !allowLoopback) {
      ctx.logger?.warn?.('[access-gate] no key and allowLoopback=false: every caller needs a token cookie')
    }

    const rejection = conn.requestRejection.bind(conn)
    conn.requestRejection = (request: unknown): unknown =>
      admits(request as RequestLike, keys, allowLoopback) ? undefined : rejection(request)

    const authorize = conn.authorizeIndex.bind(conn)
    conn.authorizeIndex = (request: unknown, response: unknown): boolean =>
      admits(request as RequestLike, keys, allowLoopback) ? true : authorize(request, response)

    const scope = `keys=${keys.length}, loopback=${allowLoopback ? 'admitted' : 'needs key'}`
    const line = `[access-gate] admission by socket address + bearer (${scope})`
    ctx.logger?.info?.(line)
    // The carrier's logger is not always wired into the host's journal; also write to stdout so the
    // resolved scope is visible at boot, which is what the README tells an operator to look for.
    try { process.stdout.write(line + '\n') } catch { /* host has no stdout (tests) */ }
  }

  if (typeof ctx.inject === 'function') ctx.inject(['connection'], install)
  else install(ctx)
}
