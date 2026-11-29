import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PositiveMinorAmountSchema } from "../common/money.js";
import { HttpsUrlSchema } from "../common/text.js";
import { RefundReasonSchema } from "../refunds/schemas.js";

export const ChatCitationSchema = z.strictObject({
  title: z.string().min(1).max(300),
  url: HttpsUrlSchema,
});
export type ChatCitation = z.infer<typeof ChatCitationSchema>;

export const ChatActionCardSchema = z.discriminatedUnion("type", [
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
    sourceAccountId: UuidSchema,
    recipientId: UuidSchema,
    amountMinor: PositiveMinorAmountSchema,
  }),
]);
export type ChatActionCard = z.infer<typeof ChatActionCardSchema>;

export const ChatRunStatusSchema = z.enum(["queued", "running", "succeeded", "failed"]);
export type ChatRunStatus = z.infer<typeof ChatRunStatusSchema>;

export const ChatRunFailureCodeSchema = z.enum([
  "access_denied",
  "chat_unavailable",
  "internal_error",
]);
export type ChatRunFailureCode = z.infer<typeof ChatRunFailureCodeSchema>;
