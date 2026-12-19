/**
 * Fixed-window counters kept in memory. Valid because the API runs as a single container;
 * if it is ever scaled out, move these to MongoDB or Redis.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Counts one attempt. Returns seconds to wait, or 0 if allowed. */
  hit(key: string): number {
    const t = this.now();
    if (this.hits.size > 50_000) this.sweep(t);
    const cur = this.hits.get(key);
    if (!cur || cur.resetAt <= t) {
      this.hits.set(key, { count: 1, resetAt: t + this.windowMs });
      return 0;
    }
    cur.count++;
    return cur.count > this.limit ? Math.ceil((cur.resetAt - t) / 1000) : 0;
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  private sweep(t: number): void {
    for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
  }
}

const MIN = 60_000;

/** One set of limiters per app instance (tests get fresh ones). */
export function createLimiters() {
  return {
    loginIp: new RateLimiter(30, 15 * MIN),
    loginEmail: new RateLimiter(10, 15 * MIN),
    registerIp: new RateLimiter(10, 60 * MIN),
    refreshIp: new RateLimiter(300, 15 * MIN),
    emailIp: new RateLimiter(10, 60 * MIN),
    emailAddress: new RateLimiter(3, 60 * MIN),
    tokenIp: new RateLimiter(30, 15 * MIN),
    passwordAccount: new RateLimiter(10, 15 * MIN),
  };
}
export type Limiters = ReturnType<typeof createLimiters>;
