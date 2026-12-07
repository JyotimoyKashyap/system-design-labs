export type Tier = 'FREE' | 'PREMIUM' | 'ENTERPRISE';
export type RateLimitAlgorithm = 'token-bucket' | 'sliding-window' | 'leaky-bucket';

export interface Policy {
  capacity: number;
  limit: number;
  timeWindowSeconds: number;
}

export interface RequestContext {
  clientId: string;
  tier: Tier;
  endpoint?: string;
}

export interface RateLimitDecision {
  allowed: boolean;
  httpStatus: 200 | 429;
  clientId: string;
  tier: Tier;
  algorithm: RateLimitAlgorithm;
  remaining: number;
  capacity: number;
  retryAfterMs: number;
  nextRefillInMs: number;
}

export interface ClientBucketSnapshot {
  clientId: string;
  remaining: number;
  capacity: number;
  nextRefillInMs: number;
  windowTimestamps?: number[];
}

export const DEMO_CLIENTS = [
  { id: 'client-a', label: 'Client A (10.0.0.1)' },
  { id: 'client-b', label: 'Client B (10.0.0.2)' },
] as const;

export class DefaultPolicyResolver {
  private readonly policies: Record<Tier, Policy> = {
    FREE: { capacity: 4, limit: 4, timeWindowSeconds: 10 },
    PREMIUM: { capacity: 8, limit: 8, timeWindowSeconds: 10 },
    ENTERPRISE: { capacity: 12, limit: 12, timeWindowSeconds: 10 },
  };

  getPolicy(ctx: RequestContext): Policy {
    return { ...(this.policies[ctx.tier] ?? this.policies.FREE) };
  }
}

/**
 * Exact port of TokenBucket.java:
 * - Starts full (tokens = capacity) to permit legitimate initial bursts
 * - Lazy replenishment preserving unused fractional elapsed time
 */
export class TokenBucket {
  readonly capacity: number;
  readonly limit: number;
  readonly timeWindowSeconds: number;
  private tokens: number;
  private lastRefillTimestamp: number;

  constructor(capacity: number, limit: number, timeWindowSeconds: number, nowMs: number = Date.now()) {
    if (capacity <= 0 || limit <= 0 || timeWindowSeconds <= 0) {
      throw new Error('capacity, limit, and timeWindowSeconds must be > 0');
    }
    this.capacity = capacity;
    this.limit = limit;
    this.timeWindowSeconds = timeWindowSeconds;
    this.tokens = capacity;
    this.lastRefillTimestamp = nowMs;
  }

  tryConsume(tokensRequested: number = 1, nowMs: number = Date.now()): boolean {
    if (tokensRequested <= 0) {
      throw new Error('tokensRequested must be > 0');
    }

    this.refill(nowMs);

    if (this.tokens >= tokensRequested) {
      if (this.tokens === this.capacity) {
        this.lastRefillTimestamp = nowMs;
      }
      this.tokens -= tokensRequested;
      return true;
    }

    return false;
  }

  getTokens(nowMs: number = Date.now()): number {
    this.refill(nowMs);
    return this.tokens;
  }

  getNextRefillInMs(nowMs: number = Date.now()): number {
    this.refill(nowMs);
    if (this.tokens >= this.capacity) return 0;
    const timeWindowMs = this.timeWindowSeconds * 1000;
    const msPerToken = timeWindowMs / this.limit;
    const elapsed = Math.max(0, nowMs - this.lastRefillTimestamp);
    return Math.max(0, Math.ceil(msPerToken - elapsed));
  }

  private refill(nowMs: number): void {
    const elapsedMs = nowMs - this.lastRefillTimestamp;
    if (elapsedMs <= 0 || this.tokens >= this.capacity) {
      return;
    }

    const timeWindowMs = this.timeWindowSeconds * 1000;
    const tokensToAdd = Math.floor((elapsedMs * this.limit) / timeWindowMs);

    if (tokensToAdd > 0) {
      const newTokens = this.tokens + tokensToAdd;
      if (newTokens >= this.capacity) {
        const tokensNeeded = this.capacity - this.tokens;
        const timeToReachCapacityMs = Math.ceil((tokensNeeded * timeWindowMs) / this.limit);
        this.tokens = this.capacity;
        this.lastRefillTimestamp += timeToReachCapacityMs;
      } else {
        this.tokens = newTokens;
        const timeUsedMs = Math.floor((tokensToAdd * timeWindowMs) / this.limit);
        this.lastRefillTimestamp += timeUsedMs;
      }
    }
  }
}

/**
 * Sliding Window Log rate limiter:
 * - Tracks exact request timestamps within [now - windowMs, now]
 * - Immune to fixed-window boundary bursts
 */
class SlidingWindowLogBucket {
  private timestamps: number[] = [];
  readonly limit: number;
  readonly windowMs: number;

  constructor(limit: number, timeWindowSeconds: number) {
    this.limit = limit;
    this.windowMs = timeWindowSeconds * 1000;
  }

  tryConsume(nowMs: number): boolean {
    this.prune(nowMs);
    if (this.timestamps.length < this.limit) {
      this.timestamps.push(nowMs);
      return true;
    }
    return false;
  }

  getRemaining(nowMs: number): number {
    this.prune(nowMs);
    return Math.max(0, this.limit - this.timestamps.length);
  }

  getNextSlotInMs(nowMs: number): number {
    this.prune(nowMs);
    if (this.timestamps.length < this.limit) return 0;
    return Math.max(0, Math.ceil(this.timestamps[0] + this.windowMs - nowMs));
  }

  getTimestamps(nowMs: number): number[] {
    this.prune(nowMs);
    return [...this.timestamps];
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    while (this.timestamps.length > 0 && this.timestamps[0] <= cutoff) {
      this.timestamps.shift();
    }
  }
}

/**
 * Leaky Bucket rate limiter:
 * - Queues incoming requests up to `capacity`, draining at steady rate `limit / timeWindowSeconds`
 */
class LeakyBucket {
  readonly capacity: number;
  readonly limit: number;
  readonly windowMs: number;
  private queued = 0;
  private lastLeakTimestamp: number;

  constructor(capacity: number, limit: number, timeWindowSeconds: number, nowMs: number) {
    this.capacity = capacity;
    this.limit = limit;
    this.windowMs = timeWindowSeconds * 1000;
    this.lastLeakTimestamp = nowMs;
  }

  tryConsume(nowMs: number): boolean {
    this.leak(nowMs);
    if (this.queued < this.capacity) {
      if (this.queued === 0) {
        this.lastLeakTimestamp = nowMs;
      }
      this.queued += 1;
      return true;
    }
    return false;
  }

  getRemainingCapacity(nowMs: number): number {
    this.leak(nowMs);
    return Math.max(0, this.capacity - this.queued);
  }

  getNextLeakInMs(nowMs: number): number {
    this.leak(nowMs);
    if (this.queued === 0) return 0;
    const msPerLeak = this.windowMs / this.limit;
    const elapsed = Math.max(0, nowMs - this.lastLeakTimestamp);
    return Math.max(0, Math.ceil(msPerLeak - elapsed));
  }

  private leak(nowMs: number): void {
    const elapsed = nowMs - this.lastLeakTimestamp;
    if (elapsed <= 0 || this.queued === 0) return;

    const leaked = Math.floor((elapsed * this.limit) / this.windowMs);
    if (leaked > 0) {
      if (leaked >= this.queued) {
        this.queued = 0;
        this.lastLeakTimestamp = nowMs;
      } else {
        this.queued -= leaked;
        const timeUsedMs = Math.floor((leaked * this.windowMs) / this.limit);
        this.lastLeakTimestamp += timeUsedMs;
      }
    }
  }
}

export class ApiRateLimiterService {
  private readonly policyResolver = new DefaultPolicyResolver();
  private algorithm: RateLimitAlgorithm;
  private tokenBuckets = new Map<string, TokenBucket>();
  private slidingWindows = new Map<string, SlidingWindowLogBucket>();
  private leakyBuckets = new Map<string, LeakyBucket>();

  constructor(algorithm: RateLimitAlgorithm = 'token-bucket') {
    this.algorithm = algorithm;
  }

  getAlgorithm(): RateLimitAlgorithm {
    return this.algorithm;
  }

  setAlgorithm(algorithm: RateLimitAlgorithm): void {
    this.algorithm = algorithm;
  }

  reset(): void {
    this.tokenBuckets.clear();
    this.slidingWindows.clear();
    this.leakyBuckets.clear();
  }

  private bucketKey(ctx: RequestContext, policy: Policy): string {
    return `${ctx.clientId}:${ctx.tier}:${policy.capacity}:${policy.limit}:${policy.timeWindowSeconds}`;
  }

  allowRequest(ctx: RequestContext, nowMs: number = Date.now()): RateLimitDecision {
    const policy = this.policyResolver.getPolicy(ctx);
    const key = this.bucketKey(ctx, policy);

    if (this.algorithm === 'token-bucket') {
      let bucket = this.tokenBuckets.get(key);
      if (!bucket) {
        bucket = new TokenBucket(policy.capacity, policy.limit, policy.timeWindowSeconds, nowMs);
        this.tokenBuckets.set(key, bucket);
      }
      const allowed = bucket.tryConsume(1, nowMs);
      const remaining = bucket.getTokens(nowMs);
      const nextRefillInMs = bucket.getNextRefillInMs(nowMs);
      return {
        allowed,
        httpStatus: allowed ? 200 : 429,
        clientId: ctx.clientId,
        tier: ctx.tier,
        algorithm: this.algorithm,
        remaining,
        capacity: policy.capacity,
        retryAfterMs: allowed ? 0 : nextRefillInMs,
        nextRefillInMs,
      };
    }

    if (this.algorithm === 'sliding-window') {
      let win = this.slidingWindows.get(key);
      if (!win) {
        win = new SlidingWindowLogBucket(policy.limit, policy.timeWindowSeconds);
        this.slidingWindows.set(key, win);
      }
      const allowed = win.tryConsume(nowMs);
      const remaining = win.getRemaining(nowMs);
      const nextRefillInMs = win.getNextSlotInMs(nowMs);
      return {
        allowed,
        httpStatus: allowed ? 200 : 429,
        clientId: ctx.clientId,
        tier: ctx.tier,
        algorithm: this.algorithm,
        remaining,
        capacity: policy.limit,
        retryAfterMs: allowed ? 0 : nextRefillInMs,
        nextRefillInMs,
      };
    }

    let leaky = this.leakyBuckets.get(key);
    if (!leaky) {
      leaky = new LeakyBucket(policy.capacity, policy.limit, policy.timeWindowSeconds, nowMs);
      this.leakyBuckets.set(key, leaky);
    }
    const allowed = leaky.tryConsume(nowMs);
    const remaining = leaky.getRemainingCapacity(nowMs);
    const nextRefillInMs = leaky.getNextLeakInMs(nowMs);
    return {
      allowed,
      httpStatus: allowed ? 200 : 429,
      clientId: ctx.clientId,
      tier: ctx.tier,
      algorithm: this.algorithm,
      remaining,
      capacity: policy.capacity,
      retryAfterMs: allowed ? 0 : nextRefillInMs,
      nextRefillInMs,
    };
  }

  inspectClient(ctx: RequestContext, nowMs: number = Date.now()): ClientBucketSnapshot {
    const policy = this.policyResolver.getPolicy(ctx);
    const key = this.bucketKey(ctx, policy);

    if (this.algorithm === 'token-bucket') {
      const bucket = this.tokenBuckets.get(key);
      if (!bucket) {
        return {
          clientId: ctx.clientId,
          remaining: policy.capacity,
          capacity: policy.capacity,
          nextRefillInMs: 0,
        };
      }
      return {
        clientId: ctx.clientId,
        remaining: bucket.getTokens(nowMs),
        capacity: policy.capacity,
        nextRefillInMs: bucket.getNextRefillInMs(nowMs),
      };
    }

    if (this.algorithm === 'sliding-window') {
      const win = this.slidingWindows.get(key);
      if (!win) {
        return {
          clientId: ctx.clientId,
          remaining: policy.limit,
          capacity: policy.limit,
          nextRefillInMs: 0,
          windowTimestamps: [],
        };
      }
      return {
        clientId: ctx.clientId,
        remaining: win.getRemaining(nowMs),
        capacity: policy.limit,
        nextRefillInMs: win.getNextSlotInMs(nowMs),
        windowTimestamps: win.getTimestamps(nowMs),
      };
    }

    const leaky = this.leakyBuckets.get(key);
    if (!leaky) {
      return {
        clientId: ctx.clientId,
        remaining: policy.capacity,
        capacity: policy.capacity,
        nextRefillInMs: 0,
      };
    }
    return {
      clientId: ctx.clientId,
      remaining: leaky.getRemainingCapacity(nowMs),
      capacity: policy.capacity,
      nextRefillInMs: leaky.getNextLeakInMs(nowMs),
    };
  }
}
