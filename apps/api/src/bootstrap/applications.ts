import type { AccountOnboardingConfig } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import { type JobQueue, processAccountApplicationJob, relayOutboxJob } from "@atlas/infra";
import { createAccountApplicationsService } from "../modules/applications/index.js";
import { sendInTransaction } from "./jobs.js";

export function createConfiguredAccountApplicationsService({
  db,
  queue,
  config,
}: {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
  config: AccountOnboardingConfig;
}) {
  return createAccountApplicationsService({
    db,
    // Without a configured partner, creating or submitting applications is unavailable.
    ...(config.ACCOUNT_ONBOARDING_PROVIDER_CODE === undefined
      ? {}
      : { partnerProviderCode: config.ACCOUNT_ONBOARDING_PROVIDER_CODE }),

    async enqueueProcessing(trx, target) {
      await sendInTransaction(
        queue,
        trx,
        processAccountApplicationJob,
        { version: 1, merchantId: target.merchant_id, applicationId: target.application_id },
        "Application processing is unavailable.",
      );
    },

    async enqueuePublication(trx) {
      await sendInTransaction(
        queue,
        trx,
        relayOutboxJob,
        { version: 1 },
        "Application event publication is unavailable.",
      );
    },
  });
}
