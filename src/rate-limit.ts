/**
 * In-process failure limiting for the login surface.
 *
 * Keyed by the pair *socket peer address* + *username*, so one noisy script cannot lock the
 * operator out of an account from another host, and one attacker cannot lock a network. Nothing
 * is persisted: a restart clears the counters, which is correct for a throttling device and must
 * never be mistaken for a durable ban.
 *
 * The answer to a locked attempt is the same generic refusal as a wrong password — the limiter
 * exists to slow guessing down, not to tell the guesser where the threshold is.
 */

/** Limiter settings, already resolved from config. */
export interface RateLimitOptions {
  /** Failures tolerated before the lock engages. */
  readonly maxFailures: number
  /** How long the lock holds, in seconds. */
  readonly lockoutSeconds: number
  /** Injectable clock (milliseconds). */
  readonly now?: () => number
  /** Upper bound on tracked keys; over it, expired keys are swept and the oldest evicted. */
  readonly maxEntries?: number
}

interface Bucket {
  failures: number
  lastFailure: number
  lockedUntil: number
}

const DEFAULT_MAX_ENTRIES = 4096

function positiveInt(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback
}

/** A sliding-window failure counter with a lockout. */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>()
  readonly maxFailures: number
  readonly lockoutSeconds: number
  private readonly now: () => number
  private readonly maxEntries: number

  constructor(options: RateLimitOptions) {
    this.maxFailures = positiveInt(options.maxFailures, 10)
    this.lockoutSeconds = positiveInt(options.lockoutSeconds, 60)
    this.now = options.now ?? (() => Date.now())
    this.maxEntries = positiveInt(options.maxEntries ?? DEFAULT_MAX_ENTRIES, DEFAULT_MAX_ENTRIES)
  }

  /**
   * Whether the key is currently locked.
   * Expired locks are cleared on read, which is also what resets the failure count.
   */
  isLocked(key: string): boolean {
    const bucket = this.buckets.get(key)
    if (bucket === undefined) return false
    if (this.now() >= bucket.lockedUntil) {
      this.buckets.delete(key)
      return false
    }
    return true
  }

  /** Record one failed attempt; the lock engages at the threshold and slides with later failures. */
  recordFailure(key: string): void {
    const at = this.now()
    const existing = this.buckets.get(key)
    const failures = (existing?.failures ?? 0) + 1
    const locked = failures >= this.maxFailures
    this.buckets.set(key, {
      failures,
      lastFailure: at,
      lockedUntil: locked ? at + this.lockoutSeconds * 1000 : 0,
    })
    if (this.buckets.size > this.maxEntries) this.evict()
  }

  /** A successful authentication clears the key entirely. */
  recordSuccess(key: string): void {
    this.buckets.delete(key)
  }

  /** Failures left before the lock engages; zero while locked. */
  remaining(key: string): number {
    if (this.isLocked(key)) return 0
    const bucket = this.buckets.get(key)
    return Math.max(0, this.maxFailures - (bucket?.failures ?? 0))
  }

  /** Locked-until timestamp, or `undefined` when nothing is held against the key. */
  lockedUntil(key: string): number | undefined {
    const bucket = this.buckets.get(key)
    if (bucket === undefined || this.now() >= bucket.lockedUntil) return undefined
    return bucket.lockedUntil
  }

  /** Keys currently held (diagnostics and tests). */
  get size(): number {
    return this.buckets.size
  }

  /** Forget everything (diagnostics and tests). */
  clear(): void {
    this.buckets.clear()
  }

  /** Drop expired keys, then the oldest, until back under the cap. */
  private evict(): void {
    const at = this.now()
    for (const [key, bucket] of this.buckets) {
      if (this.buckets.size <= this.maxEntries) return
      const lockExpired = at >= bucket.lockedUntil && bucket.lockedUntil !== 0
      if (lockExpired || bucket.failures === 0) this.buckets.delete(key)
    }
    while (this.buckets.size > this.maxEntries) {
      const oldest = this.buckets.keys().next()
      if (oldest.done === true) return
      this.buckets.delete(oldest.value)
    }
  }
}
