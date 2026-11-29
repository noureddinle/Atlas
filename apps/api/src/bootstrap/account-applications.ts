import type { BusinessAccountsConfig } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import { type JobQueue, processAccountApplicationJob, publishOutboxJob } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { createAccountApplicationsService } from "../modules/account-applications/index.js";

export function createConfiguredAccountApplicationsService({
  db,
  queue,
  config,
}: {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
  config: BusinessAccountsConfig;
}) {
  return createAccountApplicationsService({
    db,
    // Without a configured partner, creating or submitting applications is unavailable.
    ...(config.BUSINESS_ACCOUNT_PROVIDER_CODE === undefined
      ? {}
      : { partnerProviderCode: config.BUSINESS_ACCOUNT_PROVIDER_CODE }),

    async enqueueProcessing(trx, target) {
      const id = await queue.send(
        processAccountApplicationJob,
        { version: 1, merchantId: target.merchant_id, applicationId: target.application_id },
        { transaction: trx },
      );

      if (id === null) {
        throw new AppError("service_unavailable", "Application processing is unavailable.");
      }
    },

    async enqueuePublication(trx) {
      const id = await queue.send(publishOutboxJob, { version: 1 }, { transaction: trx });

      if (id === null) {
        throw new AppError("service_unavailable", "Application event publication is unavailable.");
      }
    },
  });
}
