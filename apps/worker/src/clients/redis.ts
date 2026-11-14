import type { Config } from "@software/config";
import {
  createRedisClient,
  type RedisClientOptions,
} from "@software/infra";

export type WorkerRedisConfig = Pick<
  Config,
  "NODE_ENV" | "REDIS_URL" | "REDIS_TLS_CA" | "REDIS_TLS_SERVERNAME"
>;

type WorkerRedisClientOptions = Omit<
  RedisClientOptions,
  "url" | "tls" | "keyPrefix"
>;

export function createConfiguredRedisClient(
  config: WorkerRedisConfig,
  options: WorkerRedisClientOptions,
): ReturnType<typeof createRedisClient> {
  if (!config.REDIS_URL) {
    throw new Error("REDIS_URL must be configured");
  }

  const tls = config.REDIS_URL.startsWith("rediss://")
    ? {
        ...(config.REDIS_TLS_CA
          ? { ca: config.REDIS_TLS_CA }
          : {}),
        ...(config.REDIS_TLS_SERVERNAME
          ? { servername: config.REDIS_TLS_SERVERNAME }
          : {}),
      }
    : undefined;

  return createRedisClient({
    ...options,
    url: config.REDIS_URL,
    ...(tls ? { tls } : {}),
    keyPrefix: `software:${config.NODE_ENV}:`,
  });
}