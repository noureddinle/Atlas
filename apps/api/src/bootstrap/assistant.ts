import type { Config } from "@software/config";
import type { DatabaseClient } from "@software/db";
import { createAssistantClient } from "../clients/index.js";
import {
  createAssistantAccess,
  createAssistantGrants,
  createAssistantService,
  createAssistantToolsService,
} from "../modules/assistant/index.js";
import { createPaymentsReadService } from "../modules/payments/index.js";
import { createPayoutsReadService } from "../modules/payouts/index.js";
import { createSettlementsService } from "../modules/settlements/index.js";
import { createWalletsService } from "../modules/wallets/index.js";

export interface AssistantBootstrapOptions {
  db: DatabaseClient;
  config: Pick<Config, "AI_SERVICE_URL" | "AI_SERVICE_SECRET" | "ASSISTANT_TOOL_SIGNING_KEY">;
}

export function createConfiguredAssistantService({ db, config }: AssistantBootstrapOptions) {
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

  return createAssistantService({ client, access, tools });
}
