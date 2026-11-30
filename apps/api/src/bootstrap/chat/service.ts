import type { Config } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import { createChatRunEncryption, type JobQueue, processChatRunJob } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { createChatClient } from "../../clients/index.js";
import {
  type ChatServiceOptions,
  createChatAccess,
  createChatGrants,
  createChatService,
  createChatToolsService,
} from "../../modules/chat/index.js";
import type { ApiCrypto } from "../../modules/crypto/index.js";
import { createPaymentsReadService } from "../../modules/payments/index.js";
import { createPayoutsReadService, type PayoutsService } from "../../modules/payouts/index.js";
import { createSettlementsService } from "../../modules/settlements/index.js";
import { createWalletsService } from "../../modules/wallets/index.js";
import { createAccountsReadService } from "../../modules/accounts/reads.js";
import { createRecipientsReadService } from "../../modules/recipients/reads.js";
import { createTransfersReadService } from "../../modules/transfers/reads.js";

export interface ChatBootstrapOptions extends Pick<ChatServiceOptions, "progress" | "changes"> {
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
    recipients: createRecipientsReadService({ db }),
    transfers: createTransfersReadService({ db }),
    payoutQuotes,
  });

  return createChatService({
    db,
    client,
    access,
    tools,
    encryption: createChatRunEncryption(crypto.fieldEncryptor),
    ...(progress ? { progress } : {}),
    ...(changes ? { changes } : {}),
    enqueueProcessing: async (trx, payload) => {
      try {
        const id = await queue.send(processChatRunJob, payload, {
          transaction: trx,
          singletonKey: payload.chatRunId,
        });
        if (id !== null) return;
      } catch {
      }
      throw new AppError("service_unavailable", "Chat processing is unavailable.");
    },
  });
}
