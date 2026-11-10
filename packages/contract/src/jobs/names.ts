import { z } from "zod";

export const JOB_NAMES = {
  sendEmail: "emails.send",
  publishOutbox: "publish-outbox",
  deliverWebhooks: "deliver-webhook",
  processPaymentCallbacks: "process-payment-callbacks",
} as const;

export const JobNameSchema = z.enum(JOB_NAMES);

export type JobName = z.infer<typeof JobNameSchema>;