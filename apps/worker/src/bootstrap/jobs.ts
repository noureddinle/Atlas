import {
  deliverWebhooksJob,
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  processSubscriptionsJob,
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
] as const;
