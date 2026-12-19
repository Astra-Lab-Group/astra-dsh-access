/**
 * astra-dsh-access-gate — admit the carrier's callers by who they are, not by what they claim.
 *
 * DSH's own gate is a launch token exchanged for a signed cookie, and it has no loopback
 * exemption: every caller, local or not, needs that cookie. This plugin adds two things on top
 * of it, and nothing else:
 *
 *   full     — a loopback socket, or a caller presenting the fleet key → admitted without a cookie
 *   ordinary — everyone else                                        → DSH's native cookie gate
 *
 * The decision reads `req.socket.remoteAddress` for locality and `Authorization: *** for
 * identity. It never reads the `Host` header: that header is caller-written, and an earlier
 * plugin in this role decided locality from it, so `Host: 127.0.0.1` opened the whole surface
 * to any remote caller.
 *
 * Alongside the machine path sits a **human** one: `GET/POST /login`. That route is mounted on the
 * web server, so by design it never passes through the carrier's `admit()` — it verifies username
 * and password against a scrypt store itself, then redirects to `connection.authenticatedUrl(origin)`
 * and lets DSH mint the session cookie. Enabling it does not weaken the bearer path: a valid key
 * still admits a machine exactly as before, and the form is for browsers only.
 *
 * The carrier's admission points — requestRejection, authorizeIndex, admit and
 * admitConnection — are wrapped and delegated unchanged when the caller is not recognised,
 * so removing the plugin restores stock behaviour exactly.
 */

import { timingSafeEqual } from 'node:crypto'
import { DEFAULT_USERS_FILE, expandHome } from './users.js'
import { RateLimiter } from './rate-limit.js'
import { handleLogin, LOGIN_PATH, type LoginRequestLike, type LoginResponseLike } from './login.js'

export const name = 'astra-access'

/** The carrier service whose admission hooks this plugin composes. */
/**
 * The carrier's admission needs `connection`; the human surface needs the route registry.
 * Both are present on a web host. A host that never serves the web bundle cannot mount `/login`,
 * so this plugin belongs to the orchestrator profile and not to an inbound-only executor.
 */
export const inject = ['connection', 'webServer']

export { evaluateLogin, handleLogin, limitKey, requestOrigin, LOGIN_PATH } from './login.js'
export { hashPassword, parseHash, verifyPassword, DEFAULT_SCRYPT_PARAMS } from './hash.js'
export { parseUsers, loadUsersFile, normalizeUsername, findUser, expandHome, DEFAULT_USERS_FILE, USERNAME_PATTERN } from './users.js'
export { validateFields, parseFormUrlEncoded, collectBody, acceptsContentType, MAX_BODY_BYTES } from './form.js'
export { renderLoginPage, styleSheet, tokenBlock, escapeHtml, GENERIC_FAILURE } from './login-page.js'
export { RateLimiter } from './rate-limit.js'

/** Headers arrive either as a plain record or as a Fetch `Headers` instance. */
type HeaderBag = Record<string, string | string[] | undefined> | { get(name: string): string | null }

interface RequestLike {
  readonly headers?: HeaderBag
  readonly socket?: { readonly remoteAddress?: string | undefined }
  readonly method?: string | undefined
  readonly url?: string | undefined
}

/** The human login surface's config row. */
export interface LoginConfig {
  /** Serve `GET/POST /login` at all. Default: false — the machine path is untouched unless asked. */
  readonly enabled?: boolean
  /** Account store; `~` expands. Default: {@link DEFAULT_USERS_FILE}. */
  readonly usersFile?: string
  /** **Name** of an environment variable holding the account-store path; wins over `usersFile`. */
  readonly usersFileEnv?: string
  /** Failures per (socket peer, username) before the lock engages. Default: 10. */
  readonly maxFailures?: number
  /** How long the lock holds, in seconds. Default: 60. */
  readonly lockoutSeconds?: number
  /**
   * Reachable-equals-owner: any caller that can reach `/login` is handed a session without a
   * credential. **Default false.** Turning it on reproduces the hole the deleted `auth-exempt`
   * plugin opened — read the README before using it.
   */
  readonly passwordless?: boolean
}

export interface GateConfig {
  /** Environment variable holding the fleet key; empty or absent disables the bearer path. */
  readonly keyEnv?: string
  /** Inline fleet keys (prefer `keyEnv`, which keeps the secret out of the config file). */
  readonly keys?: readonly string[]
  /** Admit loopback callers without a credential (default true). */
  readonly allowLoopback?: boolean
  /** The human login surface. */
  readonly login?: LoginConfig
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
  const header = headerValue(request.headers, 'authorization')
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

/** Prefix of the session cookie the carrier mints (see browser-auth). */
const SESSION_COOKIE_PREFIX = 'dsh-auth-'

/** One header, whichever shape the carrier handed us. */
function headerValue(headers: HeaderBag | undefined, name: string): string | undefined {
  if (headers === undefined) return undefined
  const getter = (headers as { get?: (key: string) => string | null }).get
  if (typeof getter === 'function') return getter.call(headers, name) ?? undefined
  const raw = (headers as Record<string, string | string[] | undefined>)[name]
  return Array.isArray(raw) ? raw[0] : raw
}

/**
 * Whether a person, rather than a program, is asking for a page.
 *
 * This is the only case that should be redirected to the login page. A caller that presents a
 * bearer key is already authorised, an API path must keep honest 401/403 semantics, and a request
 * that does not announce HTML is not a navigation.
 *
 * @param request - the incoming request.
 * @returns true for a top-level HTML navigation without a credential.
 */
export function isHumanNavigation(request: RequestLike): boolean {
  const method = (request.method ?? 'GET').toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return false
  if (presentedKey(request) !== undefined) return false
  const accept = headerValue(request.headers, 'accept')
  if (accept === undefined || !accept.includes('text/html')) return false
  // The carrier mints `dsh-auth-*`; a request holding one is the carrier's call, not ours. Without
  // this, a signed-in person is redirected at every page load and the login page sends them back.
  if ((headerValue(request.headers, 'cookie') ?? '').includes(SESSION_COOKIE_PREFIX)) return false
  let path = '/'
  try {
    const url = new URL(request.url ?? '/', 'http://placeholder.invalid')
    // `?token=…` is the carrier's handshake: it mints the cookie this rule is waiting for.
    if (url.searchParams.has('token')) return false
    path = url.pathname
  } catch {
    path = '/'
  }
  if (path === LOGIN_PATH) return false
  return !(path.startsWith('/api') || path.startsWith('/a2a') || path.startsWith('/acp'))
}

/** The login row, resolved to the values the route runs on. */
export interface ResolvedLoginConfig {
  readonly enabled: boolean
  readonly usersFile: string
  readonly maxFailures: number
  readonly lockoutSeconds: number
  readonly passwordless: boolean
}

/**
 * Apply the login defaults.
 * @param config - the row's `login` block, if any.
 * @param env - process environment, for the `usersFileEnv` escape.
 */
export function resolveLoginConfig(config: LoginConfig | undefined, env: NodeJS.ProcessEnv = process.env): ResolvedLoginConfig {
  const fromEnv = config?.usersFileEnv === undefined ? undefined : env[config.usersFileEnv]
  const usersFile = typeof fromEnv === 'string' && fromEnv.trim() !== ''
    ? fromEnv.trim()
    : config?.usersFile ?? DEFAULT_USERS_FILE
  return {
    enabled: config?.enabled === true,
    usersFile: expandHome(usersFile),
    maxFailures: positive(config?.maxFailures, 10),
    lockoutSeconds: positive(config?.lockoutSeconds, 60),
    // Absent means off; only an explicit true turns on reachable-equals-owner.
    passwordless: config?.passwordless === true,
  }
}

function positive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback
}

type ConnLike = {
  requestRejection: (request: unknown) => unknown
  authorizeIndex: (request: unknown, response: unknown) => boolean
  authenticatedUrl?: (origin: string) => string
  admit?: (request: unknown) => unknown
  admitConnection?: (request: unknown) => unknown
  /** Shared browser-session Peer the carrier hands to an admitted caller. */
  browserPeer?: unknown
}

type WebServerLike = {
  readonly port?: number
  register: (route: { kind: 'exact'; path: string; handler: (req: never, res: never) => void | Promise<void> }) => unknown
}

interface LoggerLike {
  readonly info?: (message: string) => void
  readonly warn?: (message: string) => void
}

interface GateContext {
  inject?: (names: string[], fn: (context: unknown) => void) => void
  logger?: LoggerLike | undefined
}

/**
 * Mount `/login` when the row asks for it, and say plainly why it did not get mounted.
 * @param ctx - anything with a logger.
 * @param login - the resolved login row.
 * @param conn - carrier service, used **only** for `authenticatedUrl`.
 * @param webServer - the shared-port route registry.
 * @returns whether the route was registered.
 */
export function installLogin(
  ctx: { logger?: LoggerLike | undefined },
  login: ResolvedLoginConfig,
  conn: ConnLike | undefined,
  webServer: WebServerLike | undefined,
): boolean {
  if (login.enabled !== true) return false
  if (typeof conn?.authenticatedUrl !== 'function') {
    ctx.logger?.warn?.('[access-gate] login.enabled but this carrier exposes no authenticatedUrl(origin): /login not mounted')
    return false
  }
  if (typeof webServer?.register !== 'function') {
    ctx.logger?.warn?.('[access-gate] login.enabled but no webServer service: /login not mounted')
    return false
  }
  const limiter = new RateLimiter({ maxFailures: login.maxFailures, lockoutSeconds: login.lockoutSeconds })
  const deps = {
    authenticatedUrl: conn.authenticatedUrl.bind(conn),
    limiter,
    usersFile: login.usersFile,
    passwordless: login.passwordless,
    logger: ctx.logger,
  }
  const handler = (req: LoginRequestLike, res: LoginResponseLike): Promise<void> => handleLogin(req, res, deps, webServer.port)
  webServer.register({ kind: 'exact', path: LOGIN_PATH, handler: handler as (req: never, res: never) => void | Promise<void> })
  const scope = `users=${login.usersFile}, max=${String(login.maxFailures)}, lockout=${String(login.lockoutSeconds)}s`
  const line = login.passwordless
    ? `[access-gate] /login PASSWORDLESS — reachable equals owner (${scope})`
    : `[access-gate] /login for humans, session cookie minted by DSH (${scope})`
  ctx.logger?.warn?.(line)
  // Echoed for the same reason the admission line is: the carrier logger is not reliably journalled.
  try {
    process.stdout.write(line + '\n')
  } catch {
    /* host has no stdout (tests) */
  }
  return true
}

export function apply(ctx: GateContext, config: GateConfig = {}): void {
  const keys = resolveKeys(config)
  const allowLoopback = config.allowLoopback !== false
  const login = resolveLoginConfig(config.login)

  const install = (connCtx: unknown): void => {
    const conn = (connCtx as { connection?: ConnLike }).connection
    if (!conn) return
    if (keys.length === 0 && !allowLoopback) {
      ctx.logger?.warn?.('[access-gate] no key and allowLoopback=false: every caller needs a token cookie')
    }

    const rejection = conn.requestRejection.bind(conn)
    conn.requestRejection = (request: unknown): unknown =>
      admits(request as RequestLike, keys, allowLoopback) ? undefined : rejection(request)

    // The carrier's own admission points. `admit` decides a plain HTTP request
    // (the `/api` route calls it directly) and `admitConnection` claims a socket
    // (an API WebSocket upgrade); both answer a Peer. An admitted caller speaks
    // for the browser-session Peer, the same one a valid cookie resolves to.
    if (typeof conn.admit === 'function' && conn.browserPeer !== undefined) {
      const admit = conn.admit.bind(conn)
      conn.admit = (request: unknown): unknown =>
        admits(request as RequestLike, keys, allowLoopback)
          ? { peer: conn.browserPeer }
          : admit(request)
    }
    if (typeof conn.admitConnection === 'function' && conn.browserPeer !== undefined) {
      const admitConnection = conn.admitConnection.bind(conn)
      conn.admitConnection = (request: unknown): unknown =>
        admits(request as RequestLike, keys, allowLoopback)
          ? { peer: conn.browserPeer, release: () => Promise.resolve() }
          : admitConnection(request)
    }

    const authorize = conn.authorizeIndex.bind(conn)
    conn.authorizeIndex = (request: unknown, response: unknown): boolean => {
      if (admits(request as RequestLike, keys, allowLoopback)) return true
      // A person who is not signed in gets the sign-in page. The carrier's own answer is a line
      // of text telling them to reopen a URL printed on a terminal, which a browser cannot act on.
      if (login.enabled === true && isHumanNavigation(request as RequestLike)) {
        const writable = response as {
          writeHead?: (status: number, headers: Record<string, string>) => void
          end?: (body?: string) => void
        }
        writable.writeHead?.(302, { location: LOGIN_PATH, 'cache-control': 'no-store' })
        writable.end?.()
        return false
      }
      return authorize(request, response)
    }

    const scope = `keys=${String(keys.length)}, loopback=${allowLoopback ? 'admitted' : 'needs key'}`
    const line = `[access-gate] admission by socket address + bearer (${scope})`
    ctx.logger?.info?.(line)
    // The carrier's logger is not always wired into the host's journal; also write to stdout so the
    // resolved scope is visible at boot, which is what the README tells an operator to look for.
    try {
      process.stdout.write(line + '\n')
    } catch {
      /* host has no stdout (tests) */
    }

    // `/login` shares the already-listening port and never passes through the hooks above, so it
    // authorises itself. `connection` is used only to mint the token URL, `webServer.port` only as
    // the origin fallback for a socket that carries no local port.
    if (login.enabled === true) {
      ctx.inject?.(['webServer'], (webCtx: unknown): void => {
        installLogin(ctx, login, conn, (webCtx as { webServer?: WebServerLike }).webServer)
      })
    }
  }

  if (typeof ctx.inject === 'function') ctx.inject(['connection'], install)
  else install(ctx)
}
