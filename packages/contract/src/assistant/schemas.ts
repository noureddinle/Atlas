import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PositiveMinorAmountSchema } from "../common/money.js";
import { HttpsUrlSchema } from "../common/text.js";
import { RefundReasonSchema } from "../refunds/schemas.js";

export const AssistantCitationSchema = z.strictObject({
  title: z.string().min(1).max(300),
  url: HttpsUrlSchema,
});
export type AssistantCitation = z.infer<typeof AssistantCitationSchema>;

export const AssistantActionCardSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("refund_proposal"),
    requiresConfirmation: z.literal(true),
    paymentId: UuidSchema,
    amountMinor: PositiveMinorAmountSchema,
    reason: RefundReasonSchema,
  }),
  z.strictObject({
    type: z.literal("payout_proposal"),
    requiresConfirmation: z.literal(true),
    walletId: UuidSchema,
    bankAccountId: UuidSchema,
    amountMinor: PositiveMinorAmountSchema,
  }),
]);
export type AssistantActionCard = z.infer<typeof AssistantActionCardSchema>;

export const AssistantJobStatusSchema = z.enum(["queued", "running", "succeeded", "failed"]);
export type AssistantJobStatus = z.infer<typeof AssistantJobStatusSchema>;

export const AssistantJobFailureCodeSchema = z.enum([
  "access_denied",
  "assistant_unavailable",
  "internal_error",
]);
export type AssistantJobFailureCode = z.infer<typeof AssistantJobFailureCodeSchema>;
