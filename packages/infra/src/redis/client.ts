import type { Redis } from "ioredis";
import type { HealthCheck } from "../health/health.js";
import {
  assertArgument,
  assertNonNegativeInteger,
  assertPositiveInteger,
} from "../shared/errors.js";
import { childLogger, errorFields, type Logger, noopLogger } from "../shared/logger.js";
import { withTimeout } from "../shared/time.js";
import { createRedisTlsOptions, type RedisTlsOptions } from "./tls.js";

export interface RedisClientOptions {
  /** `redis://` or `rediss://` (TLS). Memorystore with in-transit encryption uses `rediss://`. */
  url: string;
  /** Optional CA trust and expected certificate name; requires a rediss:// URL. */
  tls?: RedisTlsOptions;
  /**
   * Prepended to every key, e.g. `pay:demo:`. Separates environments or apps
   * sharing one instance. Must end with `:`.
   */
  keyPrefix?: string;
  /** Shown in `CLIENT LIST`. */
  connectionName?: string;
  /** @default 5000 */
  connectTimeoutMs?: number;
  /** A command slower than this fails instead of holding up the request. @default 1000 */
  commandTimeoutMs?: number;
  /** Retries per command while reconnecting. Low on purpose: callers fail open or decide. @default 1 */
  maxRetriesPerRequest?: number;
  logger?: Logger;
}

/**
 * A Redis client tuned for the request path: lazy connect (connect through
 * connectRedis), short timeouts, no offline queue so commands fail
 * at once while Redis is unreachable instead of piling up, and reconnects
 * backing off up to 5 seconds.
 */
export async function createRedisClient(options: RedisClientOptions): Promise<Redis> {
  assertArgument(/^rediss?:\/\//.test(options.url), "url must start with redis:// or rediss://");
  if (options.keyPrefix !== undefined) {
    assertArgument(
      /^[A-Za-z0-9_.-]+(:[A-Za-z0-9_.-]+)*:$/.test(options.keyPrefix),
      "keyPrefix must look like `app:env:`",
    );
  }
  const connectTimeout = options.connectTimeoutMs ?? 5_000;
  const commandTimeout = options.commandTimeoutMs ?? 1_000;
  const maxRetriesPerRequest = options.maxRetriesPerRequest ?? 1;
  assertPositiveInteger(connectTimeout, "connectTimeoutMs");
  assertPositiveInteger(commandTimeout, "commandTimeoutMs");
  assertNonNegativeInteger(maxRetriesPerRequest, "maxRetriesPerRequest");
  const tls = createRedisTlsOptions(options.url, options.tls);
  const logger = childLogger(options.logger ?? noopLogger, { component: "redis" });

  // The optional driver is loaded only when a Redis client is requested.
  const { Redis: RedisClient } = await import("ioredis");
  const client = new RedisClient(options.url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout,
    commandTimeout,
    maxRetriesPerRequest,
    ...(tls ? { tls } : {}),
    retryStrategy: (times) => Math.min(times * 200, 5_000),
    ...(options.keyPrefix ? { keyPrefix: options.keyPrefix } : {}),
    ...(options.connectionName ? { connectionName: options.connectionName } : {}),
  });

  // ioredis emits `error` on every failed reconnect; log the first of a streak only.
  let failing = false;
  client.on("error", (error) => {
    if (!failing) {
      failing = true;
      logger.warn(errorFields(error), "redis connection error");
    }
  });
  client.on("ready", () => {
    if (failing) {
      logger.info({}, "redis connection restored");
    }
    failing = false;
  });
  return client;
}

/** Connect explicitly; a failed start must also stop background reconnects. */
export async function connectRedis(client: Redis): Promise<void> {
  if (client.status !== "wait" && client.status !== "end" && client.status !== "close") return;
  try {
    await client.connect();
  } catch (error) {
    client.disconnect();
    throw error;
  }
}

/** Close explicitly, disconnecting if QUIT fails or exceeds the shutdown timeout. */
export async function closeRedis(client: Redis, quitTimeoutMs = 2_000): Promise<void> {
  assertPositiveInteger(quitTimeoutMs, "quitTimeoutMs");
  if (client.status === "end") return;
  try {
    await withTimeout(client.quit(), quitTimeoutMs, "redis quit");
  } catch {
    client.disconnect();
  }
}

/**
 * PING check. Non-critical by default: the API runs without Redis (cache
 * misses, rate limiting per its `whenUnavailable` rule), so Redis being down
 * should mark the service degraded, not pull it from the load balancer.
 */
export function redisHealthCheck(
  client: Redis,
  options: { name?: string; critical?: boolean } = {},
): HealthCheck {
  return {
    name: options.name ?? "redis",
    critical: options.critical ?? false,
    timeoutMs: 1_000,
    check: async () => {
      await client.ping();
    },
  };
}
