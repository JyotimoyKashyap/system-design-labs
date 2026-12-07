import test from "node:test";
import assert from "node:assert/strict";
import {
  ApiRateLimiterService,
  DefaultPolicyResolver,
  TokenBucket,
} from "../apps/web/src/lld-demos/api-rate-limiter/engine.ts";

test("TokenBucket: Starts full, throttles at 0, and preserves fractional refill time", () => {
  const t0 = 1_000_000;
  // capacity=4, limit=4, window=10s -> 1 token every 2500ms
  const bucket = new TokenBucket(4, 4, 10, t0);

  assert.equal(bucket.tryConsume(1, t0), true);
  assert.equal(bucket.tryConsume(1, t0), true);
  assert.equal(bucket.tryConsume(1, t0), true);
  assert.equal(bucket.tryConsume(1, t0), true);
  assert.equal(bucket.tryConsume(1, t0), false);
  assert.equal(bucket.getTokens(t0), 0);

  // At +2000ms (< 2500ms), 0 whole tokens earned
  assert.equal(bucket.getTokens(t0 + 2000), 0);
  // At +2500ms, 1 token earned
  assert.equal(bucket.tryConsume(1, t0 + 2500), true);
  assert.equal(bucket.tryConsume(1, t0 + 2500), false);
});

test("ApiRateLimiterService: Isolates quota per clientId and enforces 429 Retry-After", () => {
  const t0 = 2_000_000;
  const service = new ApiRateLimiterService("token-bucket");

  // Exhaust Client A on FREE tier (4/10s)
  for (let i = 0; i < 4; i++) {
    const ok = service.allowRequest({ clientId: "client-a", tier: "FREE" }, t0);
    assert.equal(ok.httpStatus, 200);
  }
  const blocked = service.allowRequest({ clientId: "client-a", tier: "FREE" }, t0 + 500);
  assert.equal(blocked.httpStatus, 429);
  assert.ok(blocked.retryAfterMs > 0);

  // Client B remains completely unaffected
  const clientBOk = service.allowRequest({ clientId: "client-b", tier: "FREE" }, t0 + 500);
  assert.equal(clientBOk.httpStatus, 200);
  assert.equal(clientBOk.remaining, 3);
});

test("ApiRateLimiterService: Sliding Window and Leaky Bucket enforce limits and recover over time", () => {
  const t0 = 3_000_000;
  const policy = new DefaultPolicyResolver().getPolicy({ clientId: "x", tier: "FREE" });
  assert.equal(policy.limit, 4);

  const sliding = new ApiRateLimiterService("sliding-window");
  for (let i = 0; i < 4; i++) {
    assert.equal(sliding.allowRequest({ clientId: "c1", tier: "FREE" }, t0 + i * 100).allowed, true);
  }
  assert.equal(sliding.allowRequest({ clientId: "c1", tier: "FREE" }, t0 + 500).allowed, false);
  // After 10s window passes the oldest timestamp (t0), slot opens
  assert.equal(sliding.allowRequest({ clientId: "c1", tier: "FREE" }, t0 + 10_001).allowed, true);

  const leaky = new ApiRateLimiterService("leaky-bucket");
  for (let i = 0; i < 4; i++) {
    assert.equal(leaky.allowRequest({ clientId: "c2", tier: "FREE" }, t0).allowed, true);
  }
  assert.equal(leaky.allowRequest({ clientId: "c2", tier: "FREE" }, t0 + 100).allowed, false);
  // After 2.5s, 1 request leaks out
  assert.equal(leaky.allowRequest({ clientId: "c2", tier: "FREE" }, t0 + 2500).allowed, true);
});
