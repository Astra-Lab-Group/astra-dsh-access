/**
 * Password hashing for the login surface — `node:crypto` only, no runtime dependency.
 *
 * The stored record is a self-describing scrypt hash, `$`-separated:
 *
 *     scrypt$N$r$p$salt_b64$hash_b64
 *
 *   `N`    cost parameter (CPU/memory), a power of two > 1
 *   `r`    block size
 *   `p`    parallelism
 *   `salt_b64` standard base64 of the 16-byte random salt
 *   `hash_b64` standard base64 of the derived key
 *
 * Every parameter is recorded next to the digest, so raising them later costs one re-entry per
 * account instead of invalidating the file. Verification never throws: a record that cannot be
 * parsed, is not scrypt, or decodes to a digest of the wrong length is simply `false`.
 */

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

/** Algorithm label of the record format. */
export const HASH_ALGORITHM = 'scrypt'

/** One scrypt parameter set. */
export interface ScryptParams {
  readonly cost: number
  readonly blockSize: number
  readonly parallelism: number
  readonly keyLength: number
}

/**
 * Default parameters: 16 MiB and roughly 60–120 ms per derivation on this class of host — far
 * above what a browser form is expected to cost, far below what an offline attacker can grind.
 */
export const DEFAULT_SCRYPT_PARAMS: ScryptParams = {
  cost: 16384,
  blockSize: 8,
  parallelism: 1,
  keyLength: 32,
}

const SALT_BYTES = 16
const FIELD_COUNT = 6
/** Records asking for more than this are refused rather than honoured: a corrupted file must not freeze the host. */
const MAX_COST = 1 << 17
const MAX_MEMORY_FACTOR = 1 << 20

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/

/** A parsed {@link DEFAULT_SCRYPT_PARAMS} record. */
export interface ParsedHash {
  readonly params: ScryptParams
  readonly salt: Buffer
  readonly digest: Buffer
}

function positiveInteger(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
}

/** Whether a parameter set is one this module is willing to compute (and how much memory it needs). */
function usableParams(params: ScryptParams): boolean {
  const { cost, blockSize, parallelism, keyLength } = params
  if (cost < 2 || cost > MAX_COST || (cost & (cost - 1)) !== 0) return false
  if (blockSize < 1 || parallelism < 1 || keyLength < 16) return false
  if (cost * blockSize * parallelism > MAX_MEMORY_FACTOR) return false
  return true
}

/** scrypt's own `maxmem`, with headroom, for a parameter set. */
function maxMemFor(params: ScryptParams): number {
  return 128 * params.cost * params.blockSize * params.parallelism * 2
}

/**
 * Derive and format a password record.
 * @param password - plaintext, held only for the duration of this call.
 * @param params - parameter set; defaults to {@link DEFAULT_SCRYPT_PARAMS}.
 * @param random - injectable salt source, for tests.
 * @returns the `scrypt$N$r$p$salt$hash` line to store.
 */
export function hashPassword(
  password: string,
  params: ScryptParams = DEFAULT_SCRYPT_PARAMS,
  random: (size: number) => Buffer = randomBytes,
): string {
  if (typeof password !== 'string' || password === '') throw new Error('hashPassword: empty password')
  if (!usableParams(params)) throw new Error('hashPassword: rejected scrypt parameters')
  const salt = random(SALT_BYTES)
  const digest = scryptSync(password, salt, params.keyLength, {
    N: params.cost,
    r: params.blockSize,
    p: params.parallelism,
    maxmem: maxMemFor(params),
  })
  return [
    HASH_ALGORITHM,
    String(params.cost),
    String(params.blockSize),
    String(params.parallelism),
    salt.toString('base64'),
    digest.toString('base64'),
  ].join('$')
}

/**
 * Parse a record without computing anything.
 * @param record - the stored `hash` field.
 * @returns the parsed record, or `undefined` when it is not a well-formed scrypt record.
 */
export function parseHash(record: string): ParsedHash | undefined {
  if (typeof record !== 'string') return undefined
  const fields = record.split('$')
  if (fields.length !== FIELD_COUNT) return undefined
  const [algorithm, cost, blockSize, parallelism, saltText, digestText] = fields as [
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  if (algorithm !== HASH_ALGORITHM) return undefined
  if (!BASE64_PATTERN.test(saltText) || !BASE64_PATTERN.test(digestText)) return undefined
  const parsedCost = positiveInteger(cost)
  const parsedBlock = positiveInteger(blockSize)
  const parsedParallel = positiveInteger(parallelism)
  if (parsedCost === undefined || parsedBlock === undefined || parsedParallel === undefined) return undefined
  const salt = Buffer.from(saltText, 'base64')
  const digest = Buffer.from(digestText, 'base64')
  if (salt.length < SALT_BYTES || digest.length < 16) return undefined
  if (Buffer.from(salt.toString('base64'), 'base64').length !== salt.length) return undefined
  // A record's key length is the length of its own digest, and `usableParams` reads that
  // field — so it has to be filled in before the guard runs, never after it.
  const params: ScryptParams = {
    cost: parsedCost,
    blockSize: parsedBlock,
    parallelism: parsedParallel,
    keyLength: digest.length,
  }
  if (!usableParams(params)) return undefined
  return { params, salt, digest }
}

/**
 * Compare a password against a stored record in constant time for equal-length digests.
 * @param password - candidate plaintext.
 * @param record - stored `hash` field; any malformed value is a mismatch, never a throw.
 * @returns true only when the derived digest equals the stored one.
 */
export function verifyPassword(password: string, record: string): boolean {
  const parsed = parseHash(record)
  if (parsed === undefined) return false
  if (typeof password !== 'string' || password === '') return false
  try {
    const derived = scryptSync(password, parsed.salt, parsed.params.keyLength, {
      N: parsed.params.cost,
      r: parsed.params.blockSize,
      p: parsed.params.parallelism,
      maxmem: maxMemFor(parsed.params),
    })
    // timingSafeEqual throws on unequal lengths; a truncated digest is a plain mismatch.
    return derived.length === parsed.digest.length && timingSafeEqual(derived, parsed.digest)
  } catch {
    return false
  }
}
