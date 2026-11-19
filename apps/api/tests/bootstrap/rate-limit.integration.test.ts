import { randomUUID } from "node:crypto";
import { getConfig } from "@atlas/config";
import { afterEach, describe, expect, it } from "vitest";
import {
  createConfiguredApiKeyRateLimiter,
  createConfiguredMerchantRateLimiter,
} from "../../src/bootstrap/rate-limit.js";

const redisUrl = process.env.API_RATE_LIMIT_TEST_REDIS_URL;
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
  ...(redisUrl ? { REDIS_URL: redisUrl } : {}),
});

type ManagedLimiter = Awaited<ReturnType<typeof createConfiguredMerchantRateLimiter>>;

describe.skipIf(!redisUrl)("configured identity limiters with Redis", () => {
  const handles: ManagedLimiter[] = [];
  afterEach(async () => {
    await Promise.all(handles.splice(0).map((handle) => handle.close()));
  });

  it.each([
    { name: "merchant", create: createConfiguredMerchantRateLimiter, capacity: 300 },
    { name: "API key", create: createConfiguredApiKeyRateLimiter, capacity: 60 },
  ])("shares the $name budget across separate configured clients", async ({ create, capacity }) => {
    const first = await create(config);
    handles.push(first);
    const second = await create(config);
    handles.push(second);
    const key = `quota-test:${randomUUID()}`;

    expect(await first.limiter.consume(key, capacity)).toMatchObject({ allowed: true });
    const denied = await second.limiter.consume(key, capacity);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterMs).toBeGreaterThan(0);
    expect(await second.limiter.consume(`${key}:other`, capacity)).toMatchObject({ allowed: true });
  });

  it("keeps merchant and API-key namespaces independent for the same bucket key", async () => {
    const merchant = await createConfiguredMerchantRateLimiter(config);
    handles.push(merchant);
    const apiKey = await createConfiguredApiKeyRateLimiter(config);
    handles.push(apiKey);
    const key = `quota-test:${randomUUID()}`;

    expect(await merchant.limiter.consume(key, 300)).toMatchObject({ allowed: true });
    expect(await apiKey.limiter.consume(key, 60)).toMatchObject({ allowed: true });
  });
});
