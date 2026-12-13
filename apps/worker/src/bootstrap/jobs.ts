import {
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  processSubscriptionsJob,
  pruneIdempotencyKeysJob,
  recoverChatRunsJob,
  recoverVerificationCasesJob,
} from "@atlas/infra";

export const recoveryJobs = [
  recoverVerificationCasesJob,
  recoverChatRunsJob,
  processPaymentCallbacksJob,
  expireCheckoutSessionsJob,
  processSubscriptionsJob,
  pruneIdempotencyKeysJob,
] as const;
