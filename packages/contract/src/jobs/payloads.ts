import type { z } from "zod";
import { ProcessPaymentCallbacksPayloadSchema } from "./callbacks/payload.js";
import { ProcessChatRunPayloadSchema, RecoverChatRunsPayloadSchema } from "./chat/payload.js";
import { ExpireCheckoutSessionsPayloadSchema } from "./checkout/payload.js";
import { EncryptedEmailJobSchema } from "./email/payload.js";
import { PruneIdempotencyKeysPayloadSchema } from "./idempotency/payload.js";
import { JOB_NAMES, type JobName } from "./names.js";
import { PublishOutboxPayloadSchema } from "./outbox/payload.js";
import { ProcessPaymentPayloadSchema, RecoverPaymentsPayloadSchema } from "./payments/payload.js";
import { ProcessPayoutPayloadSchema, RecoverPayoutsPayloadSchema } from "./payouts/payload.js";
import { ReconcileProviderPayloadSchema } from "./reconciliation/payload.js";
import { ProcessRefundPayloadSchema, RecoverRefundsPayloadSchema } from "./refunds/payload.js";
import { ImportSettlementPayloadSchema } from "./settlements/payload.js";
import { ProcessSubscriptionsPayloadSchema } from "./subscriptions/payload.js";
import {
  ProcessAccountVerificationPayloadSchema,
  ProcessVerificationCasePayloadSchema,
  RecoverVerificationCasesPayloadSchema,
} from "./verifications/payload.js";
import { DeliverWebhooksPayloadSchema } from "./webhooks/payload.js";
import { DeleteStorageObjectPayloadSchema } from "./storage/payload.js";
import {
  ProcessPotOpeningPayloadSchema,
  ProcessPotTransferPayloadSchema,
  RecoverPotOpeningsPayloadSchema,
  RecoverPotTransfersPayloadSchema,
} from "./pots/payload.js";

export const JobPayloadSchemas = {
  [JOB_NAMES.pruneIdempotencyKeys]: PruneIdempotencyKeysPayloadSchema,
  [JOB_NAMES.sendEmail]: EncryptedEmailJobSchema,
  [JOB_NAMES.publishOutbox]: PublishOutboxPayloadSchema,
  [JOB_NAMES.deliverWebhooks]: DeliverWebhooksPayloadSchema,
  [JOB_NAMES.processPaymentCallbacks]: ProcessPaymentCallbacksPayloadSchema,
  [JOB_NAMES.processSubscriptions]: ProcessSubscriptionsPayloadSchema,
  [JOB_NAMES.expireCheckoutSessions]: ExpireCheckoutSessionsPayloadSchema,
  [JOB_NAMES.processPayment]: ProcessPaymentPayloadSchema,
  [JOB_NAMES.recoverPayments]: RecoverPaymentsPayloadSchema,
  [JOB_NAMES.processPayout]: ProcessPayoutPayloadSchema,
  [JOB_NAMES.recoverPayouts]: RecoverPayoutsPayloadSchema,
  [JOB_NAMES.processRefund]: ProcessRefundPayloadSchema,
  [JOB_NAMES.recoverRefunds]: RecoverRefundsPayloadSchema,
  [JOB_NAMES.processAccountVerification]: ProcessAccountVerificationPayloadSchema,
  [JOB_NAMES.processVerificationCase]: ProcessVerificationCasePayloadSchema,
  [JOB_NAMES.recoverVerificationCases]: RecoverVerificationCasesPayloadSchema,
  [JOB_NAMES.importSettlement]: ImportSettlementPayloadSchema,
  [JOB_NAMES.reconcileProvider]: ReconcileProviderPayloadSchema,
  [JOB_NAMES.processChatRun]: ProcessChatRunPayloadSchema,
  [JOB_NAMES.recoverChatRuns]: RecoverChatRunsPayloadSchema,
  [JOB_NAMES.deleteStorageObject]: DeleteStorageObjectPayloadSchema,
  [JOB_NAMES.processPotOpening]: ProcessPotOpeningPayloadSchema,
  [JOB_NAMES.recoverPotOpenings]: RecoverPotOpeningsPayloadSchema,
  [JOB_NAMES.processPotTransfer]: ProcessPotTransferPayloadSchema,
  [JOB_NAMES.recoverPotTransfers]: RecoverPotTransfersPayloadSchema,
} as const satisfies Record<JobName, z.ZodType<object>>;

export type JobPayloadByName = {
  [Name in JobName]: z.infer<(typeof JobPayloadSchemas)[Name]>;
};

export type JobPayload<Name extends JobName> = JobPayloadByName[Name];
