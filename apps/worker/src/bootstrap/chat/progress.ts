import type { FieldEncryptor } from "@software/crypto";
import {
  type ChatProgressStore,
  closeRedis,
  connectRedis,
  createChatProgressEncryption,
  createChatProgressStore,
  type Logger,
  noopLogger,
} from "@software/infra";
import { createConfiguredRedisClient, type WorkerRedisConfig } from "../../clients/redis.js";

export interface ManagedChatProgress {
  store: ChatProgressStore | undefined;
  close(): Promise<void>;
}

export async function createConfiguredChatProgress(
  config: WorkerRedisConfig,
  encryption: Pick<FieldEncryptor, "encrypt" | "decrypt">,
  logger: Logger = noopLogger,
): Promise<ManagedChatProgress> {
  if (!config.REDIS_URL) {
    return {
      store: undefined,
      async close() {},
    };
  }

  const client = await createConfiguredRedisClient(config, {
    connectionName: "worker-chat-progress",
    connectTimeoutMs: 500,
    commandTimeoutMs: 250,
    maxRetriesPerRequest: 0,
    logger,
  });

  const progress = createChatProgressStore({
    client,
    encryption: createChatProgressEncryption(encryption),
  });

  let connecting: Promise<void> | undefined;
  let closing: Promise<void> | undefined;

  async function withConnection<T>(work: () => Promise<T>): Promise<T> {
    if (closing) {
      throw new Error("Chat progress is closed.");
    }

    connecting ??= connectRedis(client).catch((error: unknown) => {
      connecting = undefined;
      throw error;
    });

    await connecting;

    if (closing) {
      throw new Error("Chat progress is closed.");
    }

    return work();
  }

  return {
    store: {
      write: (target, event) => withConnection(() => progress.write(target, event)),

      read: (target) => withConnection(() => progress.read(target)),

      remove: (target) => withConnection(() => progress.remove(target)),
    },

    close() {
      closing ??= (async () => {
        await connecting?.catch(() => {});

        if (client.status === "wait") {
          client.disconnect();
        } else {
          await closeRedis(client);
        }
      })();

      return closing;
    },
  };
}
