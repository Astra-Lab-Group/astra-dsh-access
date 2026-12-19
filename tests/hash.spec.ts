/**
 * scrypt record format: round-trip, malformed input, and the length guard that keeps
 * `timingSafeEqual` from throwing.
 */

import { describe, expect, it } from 'vitest'
import { DEFAULT_SCRYPT_PARAMS, hashPassword, parseHash, verifyPassword } from '../src/hash.js'

/** Parameters light enough for a test suite; the shape of the record is identical. */
const FAST = { cost: 1024, blockSize: 8, parallelism: 1, keyLength: 32 }

const fixedSalt = (bytes: number) => (): Buffer => Buffer.alloc(bytes, 7)

describe('scrypt record format', () => {
  it('documents the format it emits: scrypt$N$r$p$salt_b64$hash_b64', () => {
    const record = hashPassword('hunter2 hunter2', FAST, fixedSalt(16))
    const fields = record.split('$')
    expect(fields).toHaveLength(6)
    expect(fields[0]).toBe('scrypt')
    expect(fields[1]).toBe('1024')
    expect(fields[2]).toBe('8')
    expect(fields[3]).toBe('1')
    expect(fields[4]).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
    expect(fields[5]).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
    expect(record).not.toContain('hunter2')
  })

  it('round-trips: a password verified against its own record', () => {
    const record = hashPassword('a pass phrase worth stealing', FAST)
    expect(verifyPassword('a pass phrase worth stealing', record)).toBe(true)
    expect(verifyPassword('a pass Phrase worth stealing', record)).toBe(false)
  })

  it('uses the default parameters when none are given, and they are strong', () => {
    expect(DEFAULT_SCRYPT_PARAMS.cost).toBeGreaterThanOrEqual(16384)
    expect(DEFAULT_SCRYPT_PARAMS.keyLength).toBe(32)
    const record = hashPassword('default parameters', undefined, fixedSalt(16))
    expect(record.split('$')[1]).toBe(String(DEFAULT_SCRYPT_PARAMS.cost))
    expect(verifyPassword('default parameters', record)).toBe(true)
  })

  it('salts: two records of the same password are different but both verify', () => {
    const a = hashPassword('same secret', FAST)
    const b = hashPassword('same secret', FAST)
    expect(a).not.toBe(b)
    expect(verifyPassword('same secret', a)).toBe(true)
    expect(verifyPassword('same secret', b)).toBe(true)
  })
})

describe('rejecting a record that is not a record', () => {
  const cases: readonly [string, string][] = [
    ['plaintext password', 'hunter2'],
    ['another hash family', '$2b$12$abcdefghijklmnopqrstuv'],
    ['sha256 hex', '0'.repeat(64)],
    ['truncated fields', 'scrypt$1024$8$1'],
    ['too many fields', 'scrypt$1024$8$1$c2FsdA==$aGFzaA==$extra'],
    ['non-numeric cost', 'scrypt$NaN$8$1$c2FsdA==$aGFzaA=='],
    ['cost not a power of two', 'scrypt$1000$8$1$c2FsdA==$aGFzaA=='],
    ['cost beyond the accepted ceiling', `scrypt$${String(1 << 24)}$8$1$c2FsdA==$aGFzaA==`],
    ['empty salt', 'scrypt$1024$8$1$$aGFzaA=='],
    ['base64 with a stray space', 'scrypt$1024$8$1$c2 FsdA==$aGFzaA=='],
  ]

  it.each(cases)('parseHash refuses %s', (_label, record) => {
    expect(parseHash(record)).toBeUndefined()
    expect(verifyPassword('anything', record)).toBe(false)
  })

  it('refuses a digest of the wrong length instead of crashing on timingSafeEqual', () => {
    const record = hashPassword('right password', FAST, fixedSalt(16))
    const fields = record.split('$')
    const short = [fields[0], fields[1], fields[2], fields[3], fields[4], Buffer.alloc(12, 3).toString('base64')].join('$')
    const long = [fields[0], fields[1], fields[2], fields[3], fields[4], Buffer.alloc(64, 3).toString('base64')].join('$')
    expect(() => verifyPassword('right password', short)).not.toThrow()
    expect(() => verifyPassword('right password', long)).not.toThrow()
    expect(verifyPassword('right password', short)).toBe(false)
    expect(verifyPassword('right password', long)).toBe(false)
  })

  it('survives a salt of the wrong length and an empty password', () => {
    const record = hashPassword('right password', FAST, fixedSalt(16))
    const fields = record.split('$')
    const tinySalt = [fields[0], fields[1], fields[2], fields[3], Buffer.alloc(4, 1).toString('base64'), fields[5]].join('$')
    expect(verifyPassword('right password', tinySalt)).toBe(false)
    expect(verifyPassword('', record)).toBe(false)
  })

  it('never throws on a record that is not even a string', () => {
    for (const value of [undefined, null, 42, {}, '']) {
      expect(() => verifyPassword('x', value as unknown as string)).not.toThrow()
      expect(verifyPassword('x', value as unknown as string)).toBe(false)
    }
  })

  it('hashPassword refuses an empty password and absurd parameters', () => {
    expect(() => hashPassword('')).toThrow()
    expect(() => hashPassword('x', { cost: 1000000, blockSize: 8, parallelism: 1, keyLength: 32 })).toThrow()
  })
})
