import type { Config } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import { createChatRunEncryption, type JobQueue, processChatRunJob } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { createChatClient } from "../../clients/index.js";
import { createAccountsReadService } from "../../modules/accounts/index.js";
import {
  type ChatServiceOptions,
  type ChatToolsOptions,
  createChatAccess,
  createChatGrants,
  createChatService,
  createChatToolsService,
  createChatWorkerService,
} from "../../modules/chat/index.js";
import type { ApiCrypto } from "../../modules/crypto/index.js";
import { createEarmarksReadService } from "../../modules/earmarks/index.js";
import { createPaymentsReadService } from "../../modules/payments/index.js";
import { createPayoutsReadService, type PayoutsService } from "../../modules/payouts/index.js";
import { createRecipientsReadService } from "../../modules/recipients/index.js";
import { createSettlementsService } from "../../modules/settlements/index.js";
import { createTransfersReadService } from "../../modules/transfers/index.js";
import { createWalletsService } from "../../modules/wallets/index.js";

export interface ChatBootstrapOptions
  extends Pick<ChatServiceOptions, "progress" | "changes">,
    Pick<ChatToolsOptions, "documentEmbeddings"> {
  db: DatabaseClient;
  crypto: ApiCrypto;
  queue: Pick<JobQueue, "send">;
  config: Pick<Config, "AI_SERVICE_URL" | "AI_SERVICE_SECRET" | "CHAT_TOOL_SIGNING_KEY">;
  payoutQuotes: Pick<PayoutsService, "quote">;
}

export function createConfiguredChatService({
  db,
  config,
  crypto,
  queue,
  progress,
  changes,
  payoutQuotes,
  documentEmbeddings,
}: ChatBootstrapOptions) {
  const client = createChatClient(config);
  const grants = createChatGrants(Buffer.from(config.CHAT_TOOL_SIGNING_KEY, "hex"));
  const access = createChatAccess({ db, grants });
  const tools = createChatToolsService({
    db,
    wallets: createWalletsService({ db }),
    payments: createPaymentsReadService({ db }),
    payouts: createPayoutsReadService({ db }),
    settlements: createSettlementsService({ db }),
    accounts: createAccountsReadService({ db }),
    earmarks: createEarmarksReadService({ db }),
    recipients: createRecipientsReadService({ db }),
    transfers: createTransfersReadService({ db }),
    payoutQuotes,
    ...(documentEmbeddings ? { documentEmbeddings } : {}),
  });

  const encryption = createChatRunEncryption(crypto.fieldEncryptor);
  const service = createChatService({
    db,
    client,
    access,
    tools,
    encryption,
    ...(progress ? { progress } : {}),
    ...(changes ? { changes } : {}),
    enqueueProcessing: async (trx, payload) => {
      try {
        const id = await queue.send(processChatRunJob, payload, {
          transaction: trx,
          singletonKey: payload.chatRunId,
        });
        if (id !== null) return;
      } catch {}
      throw new AppError("service_unavailable", "Chat processing is unavailable.");
    },
  });

  return {
    service,
    worker: {
      service: createChatWorkerService({ db, encryption, grants }),
      serviceSecret: config.AI_SERVICE_SECRET,
    },
  };
}
