import type { DatabaseClient } from "@software/db";
import { type JobQueue, processBankVerificationJob } from "@software/infra";
import { AppError } from "@software/shared";
import {
  createVerificationsService,
  type VerificationsServiceOptions,
} from "../modules/verifications/index.js";

export interface VerificationsBootstrapOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
  resolveProvider?: VerificationsServiceOptions["resolveProvider"];
}

export function createConfiguredVerificationsService({
  db,
  queue,
  resolveProvider = async () => undefined,
}: VerificationsBootstrapOptions) {
  return createVerificationsService({
    db,
    resolveProvider,
    async enqueueDispatch(trx, target) {
      const id = await queue.send(
        processBankVerificationJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          mode: target.mode,
          bankAccountId: target.bank_account_id,
          paymentProviderId: target.payment_provider_id,
          verificationId: target.verification_id,
        },
        { transaction: trx },
      );
      if (id === null) {
        throw new AppError("service_unavailable", "Bank verification processing is unavailable.");
      }
    },
  });
}
