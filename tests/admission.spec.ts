/**
 * Admission decisions, held to the two rules the design rests on: the peer is judged by its TCP
 * address, and a credential is read only from the Authorization header. Anything a caller can
 * write freely — Host, X-Forwarded-*, a forwarded-for chain — must not move the verdict, because
 * the day it does, a spoofed header is owner access.
 *
 * The proxy case is the one that matters operationally: a forwarder's connection arrives with the
 * forwarder's own address, so the caller behind it is *ordinary* and needs the key. Loopback
 * privilege is therefore only safe while nothing forwards into 127.0.0.1.
 */
import { describe, expect, it } from 'vitest'
import { admits } from '../src/index.js'

const KEY = 'fleet-key'
const KEYS = [KEY] as const
const LOOPBACK = ['127.0.0.1', '::1', '127.5.5.5']
const ORDINARY = ['10.30.60.11', '172.22.247.201', '172.22.1.9', '10.20.60.11']

const peer = (address: string, headers: Record<string, string> = {}) => ({ socket: { remoteAddress: address }, headers })

describe('a caller is judged by its socket address', () => {
  it.each(LOOPBACK)('admits %s while loopback privilege is on', (address) => {
    expect(admits(peer(address), KEYS, true)).toBe(true)
  })

  it.each(ORDINARY)('refuses %s without a credential', (address) => {
    expect(admits(peer(address), KEYS, true)).toBe(false)
  })

  it('refuses loopback too once the privilege is turned off', () => {
    expect(admits(peer('127.0.0.1'), KEYS, false)).toBe(false)
  })

  it('admits loopback with the key even when the privilege is off', () => {
    expect(admits(peer('127.0.0.1', { authorization: `Bearer ${KEY}` }), KEYS, false)).toBe(true)
  })
})

describe('the credential is the only thing a caller may supply', () => {
  it('admits an ordinary peer that presents the key', () => {
    expect(admits(peer('10.30.60.11', { authorization: `Bearer ${KEY}` }), KEYS)).toBe(true)
  })

  it('refuses a wrong key', () => {
    expect(admits(peer('10.30.60.11', { authorization: 'Bearer not-the-key' }), KEYS)).toBe(false)
  })

  it('refuses a key with the wrong scheme', () => {
    expect(admits(peer('10.30.60.11', { authorization: `Basic ${KEY}` }), KEYS)).toBe(false)
  })

  it('refuses an empty fleet key list', () => {
    expect(admits(peer('10.30.60.11', { authorization: 'Bearer ' }), [])).toBe(false)
  })
})

describe('nothing a caller writes in a header grants privilege', () => {
  it('ignores a spoofed Host naming loopback (the auth-exempt regression)', () => {
    expect(admits(peer('10.30.60.11', { host: '127.0.0.1' }), KEYS, true)).toBe(false)
  })

  it('ignores a spoofed X-Forwarded-For naming loopback', () => {
    expect(admits(peer('10.30.60.11', { 'x-forwarded-for': '127.0.0.1' }), KEYS, true)).toBe(false)
  })

  it('ignores X-Real-IP and Forwarded', () => {
    expect(admits(peer('172.22.247.201', { 'x-real-ip': '127.0.0.1', forwarded: 'for=127.0.0.1' }), KEYS, true)).toBe(false)
  })
})

describe('a forwarding listener is ordinary, not privileged', () => {
  // A stream proxy on the same host connects from the concrete bind address, so this is exactly
  // the address admission sees for every proxied caller.
  it('treats the proxy source as ordinary and demands the key', () => {
    expect(admits(peer('10.30.60.11'), KEYS, true)).toBe(false)
    expect(admits(peer('10.30.60.11', { authorization: `Bearer ${KEY}` }), KEYS, true)).toBe(true)
  })

  it('stays ordinary even when the proxied request claims a loopback Host', () => {
    const request = peer('10.30.60.11', { host: '127.0.0.1:9901', 'x-forwarded-for': '127.0.0.1' })
    expect(admits(request, KEYS, true)).toBe(false)
  })
})
