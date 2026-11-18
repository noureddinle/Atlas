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
import { type ApiRedisConfig, createConfiguredRedisClient } from "../../clients/index.js";

export interface ManagedChatProgress {
  store: Pick<ChatProgressStore, "read"> | undefined;
  close(): Promise<void>;
}

export async function createConfiguredChatProgress(
  config: ApiRedisConfig,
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
    connectionName: "api-chat-progress",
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

  return {
    store: {
      async read(target) {
        if (closing) throw new Error("Chat progress is closed.");

        connecting ??= connectRedis(client).catch((error: unknown) => {
          connecting = undefined;
          throw error;
        });

        await connecting;

        if (closing) throw new Error("Chat progress is closed.");

        return progress.read(target);
      },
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
