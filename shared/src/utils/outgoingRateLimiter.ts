export interface IRateLimiterRedis {
  zremrangebyscore(key: string, min: number | string, max: number | string): Promise<number>;
  zcard(key: string): Promise<number>;
  zrange?(key: string, start: number, stop: number, withScores?: string): Promise<string[]>;
  zadd(key: string, score: number, member: string): Promise<number | string>;
  expire(key: string, seconds: number): Promise<number>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: any[]): Promise<any>;
  [key: string]: any;
}

export interface RateLimiterOptions {
  keyPrefix?: string;
  maxPerHour?: number;
  minIntervalMs?: number;
  windowMs?: number;
}

export class SharedOutgoingRateLimiter {
  readonly keyPrefix: string;
  readonly maxPerHour: number;
  readonly minIntervalMs: number;
  readonly windowMs: number;
  private defaultRedis?: any;

  private memLastRequestTime = 0;
  private readonly memRequestTimestamps: number[] = [];

  constructor(
    redisOrOptions?: any,
    options?: RateLimiterOptions
  ) {
    let opts: RateLimiterOptions = {};

    if (redisOrOptions && typeof redisOrOptions.zadd === 'function') {
      this.defaultRedis = redisOrOptions;
      opts = options || {};
    } else if (redisOrOptions) {
      opts = redisOrOptions as RateLimiterOptions;
    }

    this.keyPrefix = opts.keyPrefix || 'breachradar:ratelimit:xposedornot';
    this.maxPerHour = opts.maxPerHour || 60;
    this.minIntervalMs = opts.minIntervalMs || 1000;
    this.windowMs = opts.windowMs || 3600000;
  }

  async acquire(redis?: any): Promise<void> {
    const client = redis !== undefined ? redis : this.defaultRedis;
    if (client && typeof client.zadd === 'function') {
      try {
        await this.acquireRedis(client);
        return;
      } catch (err: any) {
        if (err.statusCode === 429 || (err.message && err.message.includes('rate limit'))) {
          throw err;
        }
        // Fall back to in-memory limiter on Redis error/disconnect
      }
    }
    await this.acquireMemory();
  }

  async getRemaining(redis?: any): Promise<number> {
    const client = redis || this.defaultRedis;
    if (client && typeof client.zcard === 'function') {
      try {
        const count = await client.zcard(`${this.keyPrefix}:window`);
        return Math.max(0, this.maxPerHour - count);
      } catch {
        // Fall back to memory
      }
    }
    return Math.max(0, this.maxPerHour - this.memRequestTimestamps.length);
  }

  private async acquireRedis(redis: any): Promise<void> {
    const now = Date.now();
    const zsetKey = `${this.keyPrefix}:window`;
    const lastKey = `${this.keyPrefix}:last_request`;

    // 1. Spacing check (at least minIntervalMs between any requests across processes)
    const lastReqStr = await redis.get(lastKey);
    if (lastReqStr) {
      const lastReqTime = Number(lastReqStr);
      const elapsed = now - lastReqTime;
      if (elapsed < this.minIntervalMs) {
        const delay = this.minIntervalMs - elapsed;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    const execTime = Date.now();
    const currentWindowStart = execTime - this.windowMs;

    // 2. Remove entries outside the sliding 1-hour rolling window
    await redis.zremrangebyscore(zsetKey, 0, currentWindowStart);

    // 3. Check count of requests within current window
    const count = await redis.zcard(zsetKey);
    if (count >= this.maxPerHour) {
      const oldestItems = typeof redis.zrange === 'function' ? await redis.zrange(zsetKey, 0, 0, 'WITHSCORES') : [];
      let oldestTimestamp = currentWindowStart;
      if (oldestItems && oldestItems.length >= 2) {
        oldestTimestamp = Number(oldestItems[1]) || currentWindowStart;
      }
      const waitSeconds = Math.max(1, Math.ceil((oldestTimestamp + this.windowMs - execTime) / 1000));
      const error: any = new Error(
        `Outgoing rate limit to XposedOrNot reached (${this.maxPerHour} req/hr). Please retry in ${waitSeconds} seconds.`
      );
      error.statusCode = 429;
      throw error;
    }

    // 4. Record new request in Redis
    const member = `${execTime}-${Math.random().toString(36).slice(2, 8)}`;
    await redis.zadd(zsetKey, execTime, member);
    await redis.expire(zsetKey, Math.ceil(this.windowMs / 1000) * 2);
    await redis.set(lastKey, String(execTime), 'PX', this.minIntervalMs * 5);
  }

  private async acquireMemory(): Promise<void> {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    while (this.memRequestTimestamps.length > 0 && this.memRequestTimestamps[0] < windowStart) {
      this.memRequestTimestamps.shift();
    }

    if (this.memRequestTimestamps.length >= this.maxPerHour) {
      const oldest = this.memRequestTimestamps[0];
      const waitSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      const error: any = new Error(
        `Outgoing rate limit to XposedOrNot reached (${this.maxPerHour} req/hr). Please retry in ${waitSeconds} seconds.`
      );
      error.statusCode = 429;
      throw error;
    }

    const elapsedSinceLast = now - this.memLastRequestTime;
    if (elapsedSinceLast < this.minIntervalMs) {
      const delay = this.minIntervalMs - elapsedSinceLast;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    const execTime = Date.now();
    this.memLastRequestTime = execTime;
    this.memRequestTimestamps.push(execTime);
  }

  // Clear in-memory state (useful in test teardown)
  resetMemory(): void {
    this.memLastRequestTime = 0;
    this.memRequestTimestamps.length = 0;
  }
}
