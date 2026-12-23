/** Buckets kept before the ones that have filled up again are dropped. */
const MAX_BUCKETS = 1_000

/** A token bucket per key: `burst` messages at once, then one every `refillMs`. */
export class RateLimiter {
  #buckets = new Map<string, { tokens: number, at: number }>()

  constructor(readonly burst: number, readonly refillMs: number) {}

  /** Spend a token for `key`, or return false if it has none left. */
  take(key: string, now = Date.now()) {
    if (this.#buckets.size >= MAX_BUCKETS) this.#dropFull(now)
    const bucket = this.#buckets.get(key) ?? { tokens: this.burst, at: now }
    const tokens = Math.min(this.burst, bucket.tokens + (now - bucket.at) / this.refillMs)
    const allowed = tokens >= 1
    this.#buckets.set(key, {
      tokens: allowed
        ? tokens - 1
        : tokens,
      at: now,
    })
    return allowed
  }

  #dropFull(now: number) {
    for (const [key, { tokens, at }] of this.#buckets)
      if (tokens + (now - at) / this.refillMs >= this.burst) this.#buckets.delete(key)
  }

  forget(key: string) {
    this.#buckets.delete(key)
  }
}
