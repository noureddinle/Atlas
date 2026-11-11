import { deliverWebhooksJob, processPaymentCallbacksJob, publishOutboxJob } from "@software/infra";

/** Batch wakeups have reference-free payloads and are safe to recover periodically. */
export const recoveryJobs = [
  publishOutboxJob,
  deliverWebhooksJob,
  processPaymentCallbacksJob,
] as const;
