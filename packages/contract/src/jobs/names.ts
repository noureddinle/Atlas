import { z } from "zod";

export const JOB_NAMES = {
  sendEmail: "emails.send",
  publishOutbox: "publish-outbox",
  deliverWebhooks: "deliver-webhook",
  processPaymentCallbacks: "process-payment-callbacks",
  processSubscriptions: "process-subscriptions",
  expireCheckoutSessions: "expire-checkout-sessions",
  pruneIdempotencyKeys: "prune-idempotency-keys",
  processPayment: "process-payment",
  recoverPayments: "recover-payment",
  processPayout: "process-payout",
  recoverPayouts: "recover-payout",
  processRefund: "process-refund",
  recoverRefunds: "recover-refund",
  processAccountVerification: "process-bank-verification",
  processVerificationCase: "process-verification-case",
  recoverVerificationCases: "recover-verification-cases",
  importSettlement: "import-settlement",
  reconcileProvider: "reconcile-provider",
  processChatRun: "process-assistant-job",
  recoverChatRuns: "recover-assistant-jobs",
  deleteStorageObject: "delete-storage-object",
} as const;

export const JobNameSchema = z.enum(JOB_NAMES);

export type JobName = z.infer<typeof JobNameSchema>;
