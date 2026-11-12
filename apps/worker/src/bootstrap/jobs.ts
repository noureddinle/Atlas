import {
  deliverWebhooksJob,
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  processSubscriptionsJob,
  publishOutboxJob,
} from "@software/infra";

export const recoveryJobs = [
  publishOutboxJob,
  deliverWebhooksJob,
  processPaymentCallbacksJob,
  expireCheckoutSessionsJob,
  processSubscriptionsJob,
] as const;