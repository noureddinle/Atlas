import type { Config } from "@software/config";
import {
  type Logger,
  noopLogger,
  RedisResourceChangeListener,
  ResourceChangeHub,
  type ResourceChangeSource,
} from "@software/infra";
import type { Redis } from "ioredis";
import {
  type ApiRedisConfig,
  createApiResourceChangeListener,
  createConfiguredRedisClient,
} from "../clients/index.js";

export interface ManagedResourceChanges {
  readonly source: ResourceChangeSource;
  start(): void;
  close(): Promise<void>;
}

export async function createConfiguredResourceChanges(
  config: Pick<Config, "DATABASE_URL"> & ApiRedisConfig,
  logger: Logger = noopLogger,
): Promise<ManagedResourceChanges> {
  const hub = new ResourceChangeHub();
  const listener = createApiResourceChangeListener(config, {
    hub,
    logger,
  });
  let redisClient: Redis | undefined;
  let redisListener: RedisResourceChangeListener | undefined;
  try {
    if (config.REDIS_URL) {
      redisClient = await createConfiguredRedisClient(config, {
        connectionName: "api-resource-notifications",
        connectTimeoutMs: 500,
        commandTimeoutMs: 1_000,
        maxRetriesPerRequest: 0,
        logger,
      });
      redisListener = new RedisResourceChangeListener({ client: redisClient, hub, logger });
    }
  } catch (error) {
    hub.close();
    await Promise.allSettled([
      Promise.resolve().then(() => redisClient?.disconnect()),
      Promise.resolve().then(() => listener.close()),
    ]);
    throw error;
  }

  let closing: Promise<void> | undefined;

  return {
    source: hub,

    start() {
      listener.start();
      redisListener?.start();
    },

    close() {
      closing ??= (async () => {
        hub.close();
        const results = await Promise.allSettled(
          [listener, redisListener].map((resource) =>
            Promise.resolve().then(() => resource?.close()),
          ),
        );
        const failures = results.filter(
          (result): result is PromiseRejectedResult => result.status === "rejected",
        );
        if (failures.length === 1) throw failures[0]?.reason;
        if (failures.length > 1)
          throw new AggregateError(
            failures.map((failure) => failure.reason),
            "Resource notification cleanup failed.",
          );
      })();

      return closing;
    },
  };
}
