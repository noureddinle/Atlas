import type { Config } from "@software/config";
import {
  closeRedis,
  connectRedis,
  createRedisClient,
  MemoryRateLimiter,
  type RateLimitResult,
  RedisRateLimiter,
} from "@software/infra";

export async function createConfiguredAuthRateLimiter(config: Config) {
  const rule = { capacity: 10, refillPerSecond: 1 / 30 };
  if (!config.REDIS_URL) {
    if (config.NODE_ENV === "production")
      throw new Error("Production auth requires REDIS_URL or an injected shared rate limiter.");
    return { limiter: new MemoryRateLimiter({ rule }), async close(): Promise<void> {} };
  }
  const client = await createRedisClient({
    url: config.REDIS_URL,
    keyPrefix: `software:${config.NODE_ENV}:`,
    connectionName: "api-auth",
  });
  const shared = new RedisRateLimiter({ client, rule, name: "auth", whenUnavailable: "deny" });
  let connecting: Promise<void> | undefined;
  return {
    limiter: {
      async consume(key: string, cost?: number): Promise<RateLimitResult> {
        connecting ??= connectRedis(client).catch((error: unknown) => {
          connecting = undefined;
          throw error;
        });
        await connecting;
        return shared.consume(key, cost);
      },
    },
    async close(): Promise<void> {
      await connecting?.catch(() => {});
      await closeRedis(client);
    },
  };
}
