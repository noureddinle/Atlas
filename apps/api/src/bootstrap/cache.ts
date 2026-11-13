import {
  Cache,
  type CacheStore,
  closeRedis,
  connectRedis,
  type Logger,
  noopLogger,
  RedisCacheStore,
} from "@software/infra";
import { type ApiRedisConfig, createConfiguredRedisClient } from "../clients/index.js";

export interface ManagedCache {
  cache: Cache;
  close(): Promise<void>;
}

const disabledStore: CacheStore = {
  kind: "disabled",

  async get() {
    return null;
  },

  async set() {},

  async delete() {
    return 0;
  },
};

export async function createConfiguredCache(
  config: ApiRedisConfig,
  logger: Logger = noopLogger,
): Promise<ManagedCache> {
  const createCache = (store: CacheStore) =>
    new Cache({
      store,
      namespace: "api-data-v1",
      defaultTtlMs: 30_000,
      logger,
    });

  if (!config.REDIS_URL) {
    return {
      cache: createCache(disabledStore),
      async close() {},
    };
  }

  const client = await createConfiguredRedisClient(config, {
    connectionName: "api-data-cache",
    connectTimeoutMs: 500,
    commandTimeoutMs: 250,
    maxRetriesPerRequest: 0,
    logger,
  });

  const redis = new RedisCacheStore(client);

  let connecting: Promise<void> | undefined;
  let closing: Promise<void> | undefined;

  async function withConnection<T>(work: () => Promise<T>): Promise<T> {
    if (closing) {
      throw new Error("Application cache is closed");
    }

    connecting ??= connectRedis(client).catch((error: unknown) => {
      connecting = undefined;
      throw error;
    });

    await connecting;

    return work();
  }

  const store: CacheStore = {
    kind: "redis",

    get: (key) => withConnection(() => redis.get(key)),

    set: (key, value, ttlMs) => withConnection(() => redis.set(key, value, ttlMs)),

    delete: (keys) => withConnection(() => redis.delete(keys)),
  };

  return {
    cache: createCache(store),

    close() {
      closing ??= (async () => {
        await connecting?.catch(() => {});
        await closeRedis(client);
      })();

      return closing;
    },
  };
}
