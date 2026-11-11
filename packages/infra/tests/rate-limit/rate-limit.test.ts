import { describe, expect, it } from "vitest";
import { MemoryRateLimiter, takeTokens } from "../../src/rate-limit/rate-limit.js";
import { FakeClock } from "../support/helpers.js";

describe("token bucket", () => {
  it("allows a burst up to capacity, then refills at the configured rate", async () => {
    const clock = new FakeClock();
    const limiter = new MemoryRateLimiter({ rule: { capacity: 3, refillPerSecond: 1 }, clock });
    const burst = await Promise.all([1, 2, 3, 4].map(() => limiter.consume("ip:1")));
    expect(burst.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(burst[3]).toMatchObject({ remaining: 0, retryAfterMs: 1_000 });

    clock.advance(999);
    expect((await limiter.consume("ip:1")).allowed).toBe(false);
    clock.advance(1);
    expect((await limiter.consume("ip:1")).allowed).toBe(true);
  });

  it("keeps buckets per key", async () => {
    const limiter = new MemoryRateLimiter({
      rule: { capacity: 1, refillPerSecond: 1 },
      clock: new FakeClock(),
    });
    expect((await limiter.consume("a")).allowed).toBe(true);
    expect((await limiter.consume("b")).allowed).toBe(true);
    expect((await limiter.consume("a")).allowed).toBe(false);
  });

  it("supports weighted costs and rejects costs above capacity", async () => {
    const limiter = new MemoryRateLimiter({
      rule: { capacity: 10, refillPerSecond: 5 },
      clock: new FakeClock(),
    });
    expect(await limiter.consume("k", 8)).toMatchObject({ allowed: true, remaining: 2 });
    expect(await limiter.consume("k", 3)).toMatchObject({ allowed: false, retryAfterMs: 200 });
    await expect(limiter.consume("k", 11)).rejects.toThrow(/exceeds bucket capacity/);
  });

  it("reports time until the bucket is full", () => {
    const { result } = takeTokens(undefined, { capacity: 10, refillPerSecond: 2 }, 4, 0);
    expect(result).toMatchObject({ allowed: true, remaining: 6, resetAfterMs: 2_000 });
  });

  it("validates keys and rules", async () => {
    expect(() => new MemoryRateLimiter({ rule: { capacity: 0, refillPerSecond: 1 } })).toThrow(
      /capacity/,
    );
    const limiter = new MemoryRateLimiter({ rule: { capacity: 1, refillPerSecond: 1 } });
    await expect(limiter.consume("contains spaces")).rejects.toThrow(/Invalid rate-limit key/);
  });
});
