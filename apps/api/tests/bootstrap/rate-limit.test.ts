import { getConfig } from "@atlas/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createConfiguredApiKeyRateLimiter,
  createConfiguredMerchantRateLimiter,
} from "../../src/bootstrap/rate-limit.js";

const config = getConfig({
  DATABASE_URL: "postgresql://synthetic@127.0.0.1:1/unused",
  AI_SERVICE_URL: "http://127.0.0.1:1",
  AI_SERVICE_SECRET: "synthetic-test-internal-secret-value",
  CHAT_TOOL_SIGNING_KEY: "c".repeat(64),
  BLIND_INDEX_KEY: "d".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
});

afterEach(() => vi.useRealTimers());

describe.each([
  { name: "merchant", create: createConfiguredMerchantRateLimiter, capacity: 300, refill: 20 },
  { name: "API key", create: createConfiguredApiKeyRateLimiter, capacity: 60, refill: 5 },
])("configured $name limiter", ({ create, capacity, refill }) => {
  it("enforces the configured burst and refill while isolating identities in development", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(0);
    const managed = await create(config);
    try {
      expect(await managed.limiter.consume("first", capacity)).toMatchObject({
        allowed: true,
        remaining: 0,
      });
      expect(await managed.limiter.consume("first")).toMatchObject({
        allowed: false,
        retryAfterMs: 1000 / refill,
      });
      expect(await managed.limiter.consume("other")).toMatchObject({ allowed: true });
      vi.setSystemTime(1000 / refill);
      expect(await managed.limiter.consume("first")).toMatchObject({ allowed: true, remaining: 0 });
    } finally {
      await managed.close();
    }
  });

  it("requires shared rate limiting in production", async () => {
    await expect(create({ ...config, NODE_ENV: "production" })).rejects.toThrow(
      /requires REDIS_URL/,
    );
  });
});
