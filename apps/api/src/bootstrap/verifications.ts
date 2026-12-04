import type { DatabaseClient } from "@atlas/db";
import { type JobQueue, processAccountVerificationJob } from "@atlas/infra";
import {
  createVerificationsService,
  type VerificationsServiceOptions,
} from "../modules/verifications/index.js";
import { sendInTransaction } from "./jobs.js";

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
      await sendInTransaction(
        queue,
        trx,
        processAccountVerificationJob,
        {
          version: 1,
          merchantId: target.merchant_id,
          accountId: target.recipient_id,
          paymentProviderId: target.payment_provider_id,
          verificationId: target.verification_id,
        },
        "Bank verification processing is unavailable.",
      );
    },
  });
}
