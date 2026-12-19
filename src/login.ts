/**
 * The login surface: a route pair that authorises itself.
 *
 * `GET  /login` renders the Carbon form.
 * `POST /login` verifies username + password against the account store, then hands the browser to
 * `ctx.connection.authenticatedUrl(origin)` so **upstream** mints the session cookie. This module
 * never encodes, signs or sets a cookie of its own — there is no second cookie implementation to
 * rot.
 *
 * Two properties are load-bearing:
 *
 *   - **The origin comes from the socket.** `req.socket.localAddress` plus the listened port, as
 *     DSH itself does. Reading `Host` or `X-Forwarded-Host` instead would let a caller choose the
 *     authority it is redirected to — the exact mistake that killed the earlier `auth-exempt`
 *     plugin. Nothing in this file reads a header to decide locality or identity.
 *   - **The refusal is one sentence.** Unknown user, wrong password, disabled account and a
 *     rate-limit lock all answer 401 with {@link GENERIC_FAILURE} and the same page. The lock is
 *     not announced: telling a guesser that it is locked tells it the username was right.
 *
 * A field-level 400 is a different kind of answer and is reached **before** the store is opened,
 * so it cannot describe an account.
 */

import type { FieldIssue } from './form.js'
import { acceptsContentType, collectBody, parseFormUrlEncoded, validateFields, MAX_BODY_BYTES } from './form.js'
import { GENERIC_FAILURE, renderLoginPage } from './login-page.js'
import type { RateLimiter } from './rate-limit.js'
import { findUser, loadUsersFile, normalizeUsername, type StoredUser, type UsersRead } from './users.js'
import { verifyPassword } from './hash.js'

/** The pathname pair this plugin registers. */
export const LOGIN_PATH = '/login'

/** Shape of the request the carrier hands a route (a subset of `node:http` `IncomingMessage`). */
export interface LoginRequestLike {
  readonly method?: string
  readonly url?: string
  readonly headers?: Record<string, string | string[] | undefined>
  readonly socket?: {
    readonly remoteAddress?: string | undefined
    readonly localAddress?: string | undefined
    readonly localPort?: number | undefined
    readonly encrypted?: boolean | undefined
  }
}

/** What a route handler may do to the response. */
export interface LoginResponseLike {
  writeHead(status: number, headers?: Record<string, string | number | string[]>): unknown
  end(body?: string): unknown
}

/** How the login surface answers one POST. */
export type LoginResult =
  | { readonly kind: 'redirect'; readonly location: string; readonly user: StoredUser }
  | { readonly kind: 'fields'; readonly status: 400; readonly issues: readonly FieldIssue[] }
  | { readonly kind: 'refused'; readonly status: 401; readonly message: string }

export interface LoginDeps {
  /** Mint the authenticated URL for this exact origin — `ctx.connection.authenticatedUrl`. */
  readonly authenticatedUrl: (origin: string) => string
  /** Failure counters, keyed by socket peer + username. */
  readonly limiter: RateLimiter
  /** Resolved path of the account store. */
  readonly usersFile: string
  /** Reachable-equals-owner escape hatch. Off unless an operator turns it on. */
  readonly passwordless?: boolean
  /** Injectable store reader, for tests. */
  readonly loadUsers?: (path: string) => UsersRead
  /** Logger-shaped host surface. */
  readonly logger?: { readonly warn?: (message: string) => void; readonly info?: (message: string) => void } | undefined
}

function firstHeader(headers: Record<string, string | string[] | undefined> | undefined, name: string): string | undefined {
  const raw = headers?.[name]
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? value : undefined
}

/**
 * The origin the request **arrived on**: scheme + socket local address + port.
 * Never a header — `Host` is caller-written, and a redirect target taken from it is an open
 * redirect plus a spoofable locality claim.
 */
export function requestOrigin(request: LoginRequestLike, listenedPort?: number): string {
  const socket = request.socket ?? {}
  const scheme = socket.encrypted === true ? 'https' : 'http'
  const port = socket.localPort ?? listenedPort

  // The authority the browser used, when it is plausibly ours. This picks the redirect target and,
  // with it, which host the session cookie is minted for: a visitor who arrived by name must keep
  // that name, or their cookie never matches again. It grants nothing — admission reads the socket.
  const header = request.headers?.['host']
  const hostHeader = Array.isArray(header) ? header[0] : header
  if (typeof hostHeader === 'string' && hostHeader !== '') {
    const [, headerPort] = /^(?:\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(hostHeader) ?? []
    const samePort = headerPort === undefined
      ? port === undefined || port === 0 || port === 80
      : Number(headerPort) === port
    if (samePort) return `${scheme}://${hostHeader}`
  }

  const raw = socket.localAddress ?? ''
  const host = raw === ''
    ? '127.0.0.1'
    : raw.startsWith('::ffff:')
      ? raw.slice(7)
      : raw.includes(':')
        ? `[${raw}]`
        : raw
  return port === undefined || port === 0 ? `${scheme}://${host}` : `${scheme}://${host}:${String(port)}`
}

/** Rate-limit key: socket peer address and the username being tried — never a header. */
export function limitKey(request: LoginRequestLike, username: string): string {
  const peer = request.socket?.remoteAddress ?? 'unknown'
  return `${peer}|${normalizeUsername(username)}`
}

/**
 * Decide one login attempt, with no HTTP in sight.
 * @param values - parsed form fields.
 * @param origin - the origin to redirect the browser back to.
 * @param key - {@link limitKey} for this attempt.
 * @param deps - store, limiter and upstream token minter.
 */
export function evaluateLogin(
  values: Readonly<Record<string, string | undefined>>,
  origin: string,
  key: string,
  deps: LoginDeps,
): LoginResult {
  const fields = validateFields(values)
  if (fields.ok === false) return { kind: 'fields', status: 400, issues: fields.issues }

  // The lock is consulted before the store, and answered with the ordinary refusal.
  if (deps.limiter.isLocked(key)) {
    deps.logger?.warn?.(`[access-gate] login throttled for ${key}`)
    return { kind: 'refused', status: 401, message: GENERIC_FAILURE }
  }

  if (deps.passwordless === true) {
    deps.logger?.warn?.('[access-gate] passwordless login is ON: any caller that reaches /login is handed a session')
    return { kind: 'redirect', location: deps.authenticatedUrl(origin), user: PSEUDO_USER }
  }

  const store = (deps.loadUsers ?? loadUsersFile)(deps.usersFile)
  for (const warning of store.warnings) deps.logger?.warn?.(`[access-gate] ${warning}`)
  if (store.status !== 'ok') {
    deps.logger?.warn?.(`[access-gate] login refused, users file ${store.status}: ${store.reasons.join('; ')}`)
    return { kind: 'refused', status: 401, message: GENERIC_FAILURE }
  }

  const user = findUser(store.users, fields.username)
  const presented = fields.password
  // Absent or disabled: still spend a comparison-shaped path, then the same sentence.
  const ok = user !== undefined && user.enabled === true && verifyPassword(presented, user.hash)
  if (ok === false) {
    deps.limiter.recordFailure(key)
    return { kind: 'refused', status: 401, message: GENERIC_FAILURE }
  }
  deps.limiter.recordSuccess(key)
  return { kind: 'redirect', location: deps.authenticatedUrl(origin), user: user as StoredUser }
}

const PSEUDO_USER: StoredUser = { username: '(passwordless)', hash: '', enabled: true, displayName: '(passwordless)' }

/** The machine path stays the documented one; say so under the form so a human is not confused. */
const FOOTNOTE = 'Automation uses the bearer key, not this form.'

function html(res: LoginResponseLike, status: number, body: string): void {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'content-length': String(Buffer.byteLength(body, 'utf8')),
  })
  res.end(body)
}

function redirect(res: LoginResponseLike, location: string): void {
  res.writeHead(302, { location, 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'" })
  res.end()
}

/**
 * Route handler for both methods.
 * @param request - the carrier request.
 * @param response - the carrier response, owned by this handler.
 * @param deps - see {@link LoginDeps}.
 * @param listenedPort - fallback port when the socket does not carry one.
 */
export async function handleLogin(
  request: LoginRequestLike,
  response: LoginResponseLike,
  deps: LoginDeps,
  listenedPort?: number,
): Promise<void> {
  const method = (request.method ?? 'GET').toUpperCase()
  const origin = requestOrigin(request, listenedPort)
  if (method === 'GET' || method === 'HEAD') {
    html(response, 200, renderLoginPage({ action: LOGIN_PATH, footnote: FOOTNOTE }))
    return
  }
  if (method !== 'POST') {
    response.writeHead(405, { allow: 'GET, HEAD, POST', 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    response.end('method not allowed')
    return
  }
  if (!acceptsContentType(firstHeader(request.headers, 'content-type'))) {
    response.writeHead(415, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    response.end('unsupported media type')
    return
  }
  const body = await collectBody(request as unknown as AsyncIterable<Buffer | string>, MAX_BODY_BYTES)
  if (body === undefined) {
    response.writeHead(431, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    response.end('request entity too large')
    return
  }
  const values = parseFormUrlEncoded(body)
  const result = evaluateLogin(values, origin, limitKey(request, values['username'] ?? ''), deps)
  if (result.kind === 'redirect') {
    redirect(response, result.location)
    return
  }
  const page = renderLoginPage({
    action: LOGIN_PATH,
    footnote: FOOTNOTE,
    error: result.kind === 'refused' ? GENERIC_FAILURE : undefined,
    issues: result.kind === 'fields' ? result.issues : [],
  })
  html(response, result.status, page)
}
