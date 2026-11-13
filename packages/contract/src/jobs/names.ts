import { z } from "zod";

export const JOB_NAMES = {
  sendEmail: "emails.send",
  publishOutbox: "publish-outbox",
  deliverWebhooks: "deliver-webhook",
  processPaymentCallbacks: "process-payment-callbacks",
  processSubscriptions: "process-subscriptions",
  expireCheckoutSessions: "expire-checkout-sessions",
  processPayment: "process-payment",
  processPayout: "process-payout",
  processRefund: "process-refund",
  processBankVerification: "process-bank-verification",
  importSettlement: "import-settlement",
  reconcileProvider: "reconcile-provider",
  processAssistantJob: "process-assistant-job",
  recoverAssistantJobs: "recover-assistant-jobs",
} as const;

export const JobNameSchema = z.enum(JOB_NAMES);

export type JobName = z.infer<typeof JobNameSchema>;
