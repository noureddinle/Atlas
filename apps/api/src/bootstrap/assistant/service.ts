import type { Config } from "@software/config";
import type { DatabaseClient } from "@software/db";
import { createAssistantJobEncryption, type JobQueue, processAssistantJob } from "@software/infra";
import { AppError } from "@software/shared";
import { createAssistantClient } from "../../clients/index.js";
import {
  type AssistantServiceOptions,
  createAssistantAccess,
  createAssistantGrants,
  createAssistantService,
  createAssistantToolsService,
} from "../../modules/assistant/index.js";
import type { ApiCrypto } from "../../modules/crypto/index.js";
import { createPaymentsReadService } from "../../modules/payments/index.js";
import { createPayoutsReadService } from "../../modules/payouts/index.js";
import { createSettlementsService } from "../../modules/settlements/index.js";
import { createWalletsService } from "../../modules/wallets/index.js";

export interface AssistantBootstrapOptions
  extends Pick<AssistantServiceOptions, "progress" | "changes"> {
  db: DatabaseClient;
  crypto: ApiCrypto;
  queue: Pick<JobQueue, "send">;
  config: Pick<Config, "AI_SERVICE_URL" | "AI_SERVICE_SECRET" | "ASSISTANT_TOOL_SIGNING_KEY">;
}

export function createConfiguredAssistantService({
  db,
  config,
  crypto,
  queue,
  progress,
  changes,
}: AssistantBootstrapOptions) {
  const client = createAssistantClient(config);
  const grants = createAssistantGrants(Buffer.from(config.ASSISTANT_TOOL_SIGNING_KEY, "hex"));
  const access = createAssistantAccess({ db, grants });
  const tools = createAssistantToolsService({
    db,
    wallets: createWalletsService({ db }),
    payments: createPaymentsReadService({ db }),
    payouts: createPayoutsReadService({ db }),
    settlements: createSettlementsService({ db }),
  });

  return createAssistantService({
    db,
    client,
    access,
    tools,
    encryption: createAssistantJobEncryption(crypto.fieldEncryptor),
    ...(progress ? { progress } : {}),
    ...(changes ? { changes } : {}),
    enqueueProcessing: async (trx, payload) => {
      try {
        const id = await queue.send(processAssistantJob, payload, {
          transaction: trx,
          singletonKey: payload.assistantJobId,
        });
        if (id !== null) return;
      } catch {
        /* The enclosing transaction must also roll back the request row. */
      }
      throw new AppError("service_unavailable", "Assistant processing is unavailable.");
    },
  });
}
