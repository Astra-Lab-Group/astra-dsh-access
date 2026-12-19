/**
 * A person who is not signed in must land on the login page, and nothing else may be redirected.
 *
 * The carrier's own answer to an unauthenticated index request is one line of text telling the
 * reader to reopen a URL printed on a terminal. That is unusable from a browser and impossible
 * from a window with no address bar, so the gate answers with a redirect instead — but only for a
 * request that is a navigation, carries no credential, has no session cookie to honour, and does
 * not target an API path.
 */
import { describe, expect, it, vi } from 'vitest'
import { apply, isHumanNavigation } from '../src/index.js'

const html = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'

const navigation = (path = '/', headers: Record<string, string> = {}) => ({
  method: 'GET',
  url: `http://host:9901${path}`,
  headers: { accept: html, ...headers },
  socket: { remoteAddress: '10.30.60.11' },
})

describe('what counts as a person asking for a page', () => {
  it('accepts a top-level HTML GET from an ordinary address', () => {
    expect(isHumanNavigation(navigation())).toBe(true)
  })

  it('refuses a POST', () => {
    expect(isHumanNavigation({ ...navigation(), method: 'POST' })).toBe(false)
  })

  it('refuses a request that presents a bearer key', () => {
    expect(isHumanNavigation(navigation('/', { authorization: 'Bearer k' }))).toBe(false)
  })

  it('refuses a request carrying a session cookie (the carrier decides those)', () => {
    expect(isHumanNavigation(navigation('/', { cookie: 'dsh-auth-abc=token' }))).toBe(false)
  })

  it('refuses API paths, which keep honest 401 semantics', () => {
    expect(isHumanNavigation(navigation('/api/sessions'))).toBe(false)
    expect(isHumanNavigation(navigation('/a2a/rpc'))).toBe(false)
  })

  it('refuses the carrier token handshake (redirecting it breaks sign-in)', () => {
    expect(isHumanNavigation(navigation('/?token=abc123'))).toBe(false)
  })

  it('refuses the login page itself', () => {
    expect(isHumanNavigation(navigation('/login'))).toBe(false)
  })

  it('reads a Fetch Headers instance, not only a plain record', () => {
    // The static host hands `authorizeIndex` a Fetch Request, whose headers is a Headers object;
    // indexing it with ['accept'] yields undefined and the test would silently answer "not a person".
    const headers = { get: (name: string) => ({ accept: html } as Record<string, string>)[name] ?? null }
    expect(isHumanNavigation({ ...navigation(), headers })).toBe(true)
  })

  it('refuses a request that does not announce HTML', () => {
    expect(isHumanNavigation({ ...navigation(), headers: { accept: 'application/json' } })).toBe(false)
  })
})

describe('the gate answers a navigation with a redirect, and the carrier with its own refusal', () => {
  const harness = () => {
    const connection: Record<string, unknown> = {
      requestRejection: (request: unknown) => request,
      // The pristine carrier: refuses everything it is asked about.
      authorizeIndex: () => false,
      authenticatedUrl: (origin: string) => `${origin}/?token=x`,
    }
    const ctx = {
      inject: (_deps: string[], callback: (scope: unknown) => void) => callback({ connection }),
      logger: { info: vi.fn(), warn: vi.fn() },
    }
    return { connection, ctx }
  }

  it('writes 302 to /login and reports not admitted', () => {
    const { ctx, connection } = harness()
    apply(ctx as never, { keys: [], login: { enabled: true, usersFile: '/nonexistent' } } as never)

    const writes: { status?: number, headers?: Record<string, string>, ended?: boolean } = {}
    const res = {
      writeHead: (status: number, headers: Record<string, string>) => { writes.status = status, writes.headers = headers },
      end: () => { writes.ended = true },
    }
    const admitted = (connection.authorizeIndex as (r: unknown, s: unknown) => boolean)(navigation(), res)

    expect(admitted).toBe(false)
    expect(writes.status).toBe(302)
    expect(writes.headers?.location).toBe('/login')
    expect(writes.ended).toBe(true)
  })

  it('leaves a request with a session cookie to the carrier', () => {
    const { ctx, connection } = harness()
    apply(ctx as never, { keys: [], login: { enabled: true, usersFile: '/nonexistent' } } as never)

    const writes: { status?: number } = {}
    const res = { writeHead: (status: number) => { writes.status = status }, end: () => {} }
    ;(connection.authorizeIndex as (r: unknown, s: unknown) => boolean)(
      navigation('/', { cookie: 'dsh-auth-x=y' }), res)

    expect(writes.status).toBeUndefined()
  })
})
