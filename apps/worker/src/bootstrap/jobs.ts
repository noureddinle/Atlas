import {
  deliverWebhooksJob,
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  processSubscriptionsJob,
  publishOutboxJob,
  recoverAssistantJobsJob,
  recoverVerificationCasesJob,
} from "@software/infra";

export const recoveryJobs = [
  recoverVerificationCasesJob,
  recoverAssistantJobsJob,
  publishOutboxJob,
  deliverWebhooksJob,
  processPaymentCallbacksJob,
  expireCheckoutSessionsJob,
  processSubscriptionsJob,
] as const;
