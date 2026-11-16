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
  // Durable queue name: changing it would strand previously queued jobs.
  processAccountVerification: "process-bank-verification",
  processVerificationCase: "process-verification-case",
  recoverVerificationCases: "recover-verification-cases",
  importSettlement: "import-settlement",
  reconcileProvider: "reconcile-provider",
  processAssistantJob: "process-assistant-job",
  recoverAssistantJobs: "recover-assistant-jobs",
} as const;

export const JobNameSchema = z.enum(JOB_NAMES);

export type JobName = z.infer<typeof JobNameSchema>;
