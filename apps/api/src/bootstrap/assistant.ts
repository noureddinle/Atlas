import type { Config } from "@software/config";
import type { DatabaseClient } from "@software/db";
import { createAssistantClient } from "../clients/assistant.js";
import { createAssistantAccess } from "../modules/assistant/access.js";
import { createAssistantGrants } from "../modules/assistant/grants.js";
import { createAssistantService } from "../modules/assistant/service.js";
import { createAssistantToolsService } from "../modules/assistant/tools.js";
import { createWalletsService } from "../modules/wallets/service.js";
import { createPaymentsReadService } from "../modules/payments/reads.js";
import { createPayoutsReadService } from "../modules/payouts/reads.js";
import { createSettlementsService } from "../modules/settlements/service.js";

export interface AssistantBootstrapOptions {
  db: DatabaseClient;
  config: Pick<
    Config,
    "AI_SERVICE_URL" | "AI_SERVICE_SECRET" | "ASSISTANT_TOOL_SIGNING_KEY"
  >;
}

export function createConfiguredAssistantService({
  db,
  config,
}: AssistantBootstrapOptions) {
  const client = createAssistantClient(config);
  const grants = createAssistantGrants(
    Buffer.from(config.ASSISTANT_TOOL_SIGNING_KEY, "hex"),
  );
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
