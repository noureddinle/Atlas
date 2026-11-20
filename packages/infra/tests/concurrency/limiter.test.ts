import { describe, expect, it } from "vitest";
import {
  type ConcurrencyLimitResult,
  MemoryConcurrencyLimiter,
} from "../../src/concurrency/limiter.js";

async function release(result: ConcurrencyLimitResult) {
  if (result.allowed) await result.lease.release();
}

describe("memory concurrency leases", () => {
  it("acquires all scopes together and rejects without holding another scope", async () => {
    const limiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 1000, clock: { now: () => 0 } });
    const first = await limiter.acquire([{ key: "merchant", capacity: 1 }]);
    expect(first.allowed).toBe(true);
    expect(
      await limiter.acquire([
        { key: "merchant", capacity: 1 },
        { key: "credential", capacity: 1 },
      ]),
    ).toEqual({ allowed: false, retryAfterMs: 1000 });
    const separate = await limiter.acquire([{ key: "credential", capacity: 1 }]);
    expect(separate.allowed).toBe(true);
    await release(first);
    await release(separate);
  });

  it("keeps credential and merchant limits effective during concurrent acquisition", async () => {
    const limiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 1000 });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        limiter.acquire([
          { key: "merchant", capacity: 2 },
          { key: `credential:${index}`, capacity: 1 },
        ]),
      ),
    );
    expect(results.filter((result) => result.allowed)).toHaveLength(2);
    await Promise.all(results.map(release));
    const next = await limiter.acquire([{ key: "merchant", capacity: 2 }]);
    expect(next.allowed).toBe(true);
    await release(next);
  });

  it("releases once and cannot release a replacement lease after expiry", async () => {
    let now = 0;
    const limiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 100, clock: { now: () => now } });
    const first = await limiter.acquire([{ key: "scope", capacity: 1 }]);
    now = 101;
    const replacement = await limiter.acquire([{ key: "scope", capacity: 1 }]);
    expect(replacement.allowed).toBe(true);
    await release(first);
    await release(first);
    expect((await limiter.acquire([{ key: "scope", capacity: 1 }])).allowed).toBe(false);
    await release(replacement);
    const next = await limiter.acquire([{ key: "scope", capacity: 1 }]);
    expect(next.allowed).toBe(true);
    await release(next);
  });

  it("keeps ownership keys stable if the caller mutates its original input", async () => {
    const limiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 1000 });
    const scope = { key: "original", capacity: 1 };
    const result = await limiter.acquire([scope]);
    scope.key = "different";
    await release(result);
    const next = await limiter.acquire([{ key: "original", capacity: 1 }]);
    expect(next.allowed).toBe(true);
    await release(next);
  });

  it("refuses storage exhaustion without evicting an active lease", async () => {
    const limiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 1000, maxKeys: 1 });
    const first = await limiter.acquire([{ key: "first", capacity: 1 }]);
    await expect(limiter.acquire([{ key: "second", capacity: 1 }])).rejects.toHaveProperty(
      "code",
      "backend_unavailable",
    );
    expect((await limiter.acquire([{ key: "first", capacity: 1 }])).allowed).toBe(false);
    await release(first);
    const second = await limiter.acquire([{ key: "second", capacity: 1 }]);
    expect(second.allowed).toBe(true);
    await release(second);
  });

  it("reclaims expired idle keys when the storage key budget is reached", async () => {
    let now = 0;
    const limiter = new MemoryConcurrencyLimiter({
      leaseTtlMs: 100,
      maxKeys: 1,
      clock: { now: () => now },
    });
    await limiter.acquire([{ key: "idle", capacity: 1 }]);
    now = 101;
    const result = await limiter.acquire([{ key: "new", capacity: 1 }]);
    expect(result.allowed).toBe(true);
    await release(result);
  });

  it.each([
    { limits: [] },
    {
      limits: [
        { key: "same", capacity: 1 },
        { key: "same", capacity: 2 },
      ],
    },
    { limits: [{ key: "bad key", capacity: 1 }] },
    { limits: [{ key: "scope", capacity: 0 }] },
    { limits: [{ key: "scope", capacity: 1.5 }] },
  ])("rejects invalid scope definitions $limits", async ({ limits }) => {
    const limiter = new MemoryConcurrencyLimiter({ leaseTtlMs: 1000 });
    await expect(limiter.acquire(limits)).rejects.toHaveProperty("code", "invalid_argument");
  });

  it.each([0, -1, 1.5, Number.POSITIVE_INFINITY, 86_400_001])(
    "rejects invalid lease TTL %s",
    (leaseTtlMs) => {
      expect(() => new MemoryConcurrencyLimiter({ leaseTtlMs })).toThrow();
    },
  );
});
