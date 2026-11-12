import {
  deliverWebhooksJob,
  expireCheckoutSessionsJob,
  processPaymentCallbacksJob,
  publishOutboxJob,
} from "@software/infra";

export const recoveryJobs = [
  publishOutboxJob,
  deliverWebhooksJob,
  processPaymentCallbacksJob,
  expireCheckoutSessionsJob,
] as const;