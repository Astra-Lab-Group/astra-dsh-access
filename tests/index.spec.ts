import { describe, expect, it, vi } from 'vitest'
import { admits, apply, isHumanNavigation, isLoopback, resolveKeys } from '../src/index.ts'

const LOOPBACK = { headers: {}, socket: { remoteAddress: '127.0.0.1' } }
const REMOTE = { headers: {}, socket: { remoteAddress: '203.0.113.5' } }
const KEY = 'fleet-key'

interface StubConnection {
  requestRejection: (request: unknown) => unknown
  authorizeIndex: (request: unknown, response: unknown) => boolean
  admit: (request: unknown) => unknown
  admitConnection: (request: unknown) => unknown
  authenticatedUrl: (base: string) => string
  browserPeer: { readonly id: string }
}

function stub(): StubConnection {
  return {
    requestRejection: vi.fn(() => 401),
    authorizeIndex: vi.fn(() => false),
    admit: vi.fn(() => ({ rejection: 401 })),
    admitConnection: vi.fn(() => ({ rejection: 401 })),
    authenticatedUrl: (base: string) => `${base}?token=t`,
    browserPeer: { id: 'browser-peer' },
  }
}

function mount(config: Record<string, unknown> = {}, connection = stub()) {
  const ctx = {
    inject: (names: string[], fn: (scope: unknown) => void) => {
      if (names.includes('connection')) fn({ connection })
    },
    logger: { info: vi.fn(), warn: vi.fn() },
  }
  apply(ctx as never, config)
  return connection
}

describe('admits', () => {
  it('admits loopback without a key', () => {
    expect(admits(LOOPBACK, [], true)).toBe(true)
  })

  it('does not admit loopback when allowLoopback is false', () => {
    expect(admits(LOOPBACK, [], false)).toBe(false)
  })

  it('admits a remote caller presenting a configured key', () => {
    const request = { headers: { authorization: `Bearer ${KEY}` }, socket: { remoteAddress: '203.0.113.5' } }
    expect(admits(request, [KEY], true)).toBe(true)
    expect(admits(request, ['another'], true)).toBe(false)
  })

  it('treats a malformed header as no key', () => {
    const request = { headers: { authorization: 'garbage' }, socket: { remoteAddress: '203.0.113.5' } }
    expect(admits(request, [KEY], true)).toBe(false)
  })

  it('reads locality from the socket peer, never the Host header', () => {
    const forged = { headers: { host: '127.0.0.1' }, socket: { remoteAddress: '203.0.113.5' } }
    expect(isLoopback(forged)).toBe(false)
    expect(admits(forged, [], true)).toBe(false)
  })
})

describe('isHumanNavigation', () => {
  it('recognises a browser HTML navigation', () => {
    const request = { method: 'GET', headers: { accept: 'text/html,application/xhtml+xml' } }
    expect(isHumanNavigation(request)).toBe(true)
  })

  it('excludes API calls and keyed callers', () => {
    expect(isHumanNavigation({ method: 'POST', headers: { accept: 'text/html' } })).toBe(false)
    expect(isHumanNavigation({ method: 'GET', headers: { accept: 'application/json' } })).toBe(false)
    expect(isHumanNavigation({ method: 'GET', headers: { accept: 'text/html', authorization: 'Bearer x' } })).toBe(false)
  })
})

describe('mount', () => {
  it('admits a loopback caller through every admission point', () => {
    const conn = mount({ keys: [KEY], allowLoopback: true })
    expect(conn.requestRejection(LOOPBACK)).toBeUndefined()
    expect(conn.authorizeIndex(LOOPBACK, {})).toBe(true)
    expect(conn.admit(LOOPBACK)).toEqual({ peer: conn.browserPeer })
    const admission = conn.admitConnection(LOOPBACK) as { peer: unknown; release: () => Promise<void> }
    expect(admission.peer).toBe(conn.browserPeer)
    expect(typeof admission.release).toBe('function')
  })

  it('admits a remote caller with the bearer key', () => {
    const conn = mount({ keys: [KEY], allowLoopback: true })
    const request = { headers: { authorization: `Bearer ${KEY}` }, socket: { remoteAddress: '203.0.113.5' } }
    expect(conn.requestRejection(request)).toBeUndefined()
    expect(conn.admit(request)).toEqual({ peer: conn.browserPeer })
  })

  it('leaves an unknown remote caller to the native gate', () => {
    const conn = mount({ keys: [KEY], allowLoopback: true })
    expect(conn.requestRejection(REMOTE)).toBe(401)
    expect(conn.admit(REMOTE)).toEqual({ rejection: 401 })
    expect(conn.admitConnection(REMOTE)).toEqual({ rejection: 401 })
    expect(conn.authorizeIndex(REMOTE, {})).toBe(false)
  })

  it('redirects a human navigation to /login when login is enabled', () => {
    const conn = mount({ keys: [KEY], allowLoopback: true, login: { enabled: true } })
    const end = vi.fn()
    const writeHead = vi.fn()
    const request = { method: 'GET', url: '/', headers: { accept: 'text/html' }, socket: { remoteAddress: '203.0.113.5' } }
    expect(conn.authorizeIndex(request, { writeHead, end })).toBe(false)
    expect(writeHead).toHaveBeenCalledWith(302, { location: '/login', 'cache-control': 'no-store' })
    expect(end).toHaveBeenCalled()
  })

  it('is inert without a connection service', () => {
    const ctx = { inject: (_names: string[], _fn: unknown) => {}, logger: { info: vi.fn(), warn: vi.fn() } }
    expect(() => apply(ctx as never, { keys: [KEY] })).not.toThrow()
  })

  it('resolves keys from the named environment variable', () => {
    expect(resolveKeys({ keyEnv: 'ACCESS_GATE_KEY' }, { ACCESS_GATE_KEY: ` ${KEY} ` } as NodeJS.ProcessEnv)).toEqual([KEY])
  })
})
