import type { Config } from "@software/config";
import {
  closeRedis,
  connectRedis,
  createRedisClient,
  MemoryRateLimiter,
  type RateLimiter,
  RedisRateLimiter,
  type TokenBucketRule,
} from "@software/infra";

interface ManagedRateLimiter {
  limiter: RateLimiter;
  close(): Promise<void>;
}

interface RateLimiterOptions {
  name: "auth" | "callbacks";
  rule: TokenBucketRule;
}

async function createConfiguredRateLimiter(
  config: Config,
  { name, rule }: RateLimiterOptions,
): Promise<ManagedRateLimiter> {
  if (!config.REDIS_URL) {
    if (config.NODE_ENV === "production") {
      throw new Error(`Production ${name} requires REDIS_URL or an injected shared rate limiter.`);
    }

    return {
      limiter: new MemoryRateLimiter({ rule }),
      async close(): Promise<void> {},
    };
  }

  const tls = config.REDIS_URL.startsWith("rediss://")
    ? {
        ...(config.REDIS_TLS_CA ? { ca: config.REDIS_TLS_CA } : {}),
        ...(config.REDIS_TLS_SERVERNAME ? { servername: config.REDIS_TLS_SERVERNAME } : {}),
      }
    : undefined;

  const client = await createRedisClient({
    url: config.REDIS_URL,
    ...(tls ? { tls } : {}),
    keyPrefix: `software:${config.NODE_ENV}:`,
    connectionName: `api-${name}`,
  });

  const shared = new RedisRateLimiter({
    client,
    rule,
    name,
    whenUnavailable: "deny",
  });

  let connecting: Promise<void> | undefined;

  const limiter: RateLimiter = {
    async consume(key, cost) {
      connecting ??= connectRedis(client).catch((error: unknown) => {
        connecting = undefined;
        throw error;
      });

      await connecting;
      return shared.consume(key, cost);
    },
  };

  return {
    limiter,

    async close(): Promise<void> {
      await connecting?.catch(() => {});
      await closeRedis(client);
    },
  };
}

export function createConfiguredAuthRateLimiter(config: Config): Promise<ManagedRateLimiter> {
  return createConfiguredRateLimiter(config, {
    name: "auth",
    rule: {
      capacity: 10,
      refillPerSecond: 1 / 30,
    },
  });
}

export function createConfiguredCallbackRateLimiter(config: Config): Promise<ManagedRateLimiter> {
  return createConfiguredRateLimiter(config, {
    name: "callbacks",
    rule: {
      capacity: 120,
      refillPerSecond: 20,
    },
  });
}
