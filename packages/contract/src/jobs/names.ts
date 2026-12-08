import { z } from "zod";

export const JOB_NAMES = {
  sendEmail: "emails.send",
  publishOutbox: "publish-outbox",
  relayOutbox: "relay-outbox",
  deliverWebhooks: "deliver-webhook",
  processPaymentCallbacks: "process-payment-callbacks",
  processSubscriptions: "process-subscriptions",
  expireCheckoutSessions: "expire-checkout-sessions",
  pruneIdempotencyKeys: "prune-idempotency-keys",
  processPayment: "process-payment",
  recoverPayments: "recover-payment",
  processPayout: "process-payout",
  recoverPayouts: "recover-payout",
  pollPayoutReturns: "poll-payout-returns",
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
  processPotOpening: "process-pot-opening",
  recoverPotOpenings: "recover-pot-openings",
  processPotTransfer: "process-pot-transfer",
  recoverPotTransfers: "recover-pot-transfers",
  processPotClosure: "process-pot-closure",
  recoverPotClosures: "recover-pot-closures",
  processAccountApplication: "process-account-application",
  recoverAccountApplications: "recover-account-applications",
  processMainAccountOpening: "process-main-account-opening",
  recoverMainAccountOpenings: "recover-main-account-openings",
  reconcileAccount: "reconcile-account",
  processMoneyRuleRun: "process-money-rule-run",
  dispatchMoneyRuleRuns: "dispatch-money-rule-runs",
} as const;

export const JobNameSchema = z.enum(JOB_NAMES);

export type JobName = z.infer<typeof JobNameSchema>;
