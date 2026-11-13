import {
  deliverWebhooksJob,
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  processSubscriptionsJob,
  publishOutboxJob,
  recoverAssistantJobsJob,
} from "@software/infra";

export const recoveryJobs = [
  recoverAssistantJobsJob,
  publishOutboxJob,
  deliverWebhooksJob,
  processPaymentCallbacksJob,
  expireCheckoutSessionsJob,
  processSubscriptionsJob,
] as const;
