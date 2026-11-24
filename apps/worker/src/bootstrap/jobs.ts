import {
  deliverWebhooksJob,
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  processSubscriptionsJob,
  pruneIdempotencyKeysJob,
  publishOutboxJob,
  recoverChatRunsJob,
  recoverVerificationCasesJob,
} from "@atlas/infra";

export const recoveryJobs = [
  recoverVerificationCasesJob,
  recoverChatRunsJob,
  publishOutboxJob,
  deliverWebhooksJob,
  processPaymentCallbacksJob,
  expireCheckoutSessionsJob,
  processSubscriptionsJob,
  pruneIdempotencyKeysJob,
] as const;
