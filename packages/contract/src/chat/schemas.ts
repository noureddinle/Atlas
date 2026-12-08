import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { UuidSchema } from "../common/identifiers.js";
import { PositiveMinorAmountSchema } from "../common/money.js";
import { HttpsUrlSchema } from "../common/text.js";
import { RefundReasonSchema } from "../refunds/schemas.js";
import { MoneyRuleDefinitionSchema } from "../rules/schemas.js";

export const ChatCitationSchema = z.strictObject({
  title: z.string().min(1).max(300),
  url: HttpsUrlSchema,
});
export type ChatCitation = z.infer<typeof ChatCitationSchema>;

export const ChatActionCardSchema = z
  .discriminatedUnion("type", [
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
    z.strictObject({
      type: z.literal("transfer_proposal"),
      requiresConfirmation: z.literal(true),
      sourceAccountId: UuidSchema,
      destinationAccountId: UuidSchema,
      amountMinor: BillingPositiveMinorAmountSchema,
    }),
    z.strictObject({
      type: z.literal("money_rule_proposal"),
      requiresConfirmation: z.literal(true),
      definition: MoneyRuleDefinitionSchema.refine(
        ({ trigger, action }) =>
          trigger.type === "payment.succeeded" && action.type === "set_earmark",
        { message: "Chat can propose earmark rules for successful payments." },
      ),
    }),
  ])
  .refine(
    (card) =>
      card.type !== "transfer_proposal" ||
      card.sourceAccountId.toLowerCase() !== card.destinationAccountId.toLowerCase(),
    { path: ["destinationAccountId"], message: "Source and destination accounts must differ" },
  );
export type ChatActionCard = z.infer<typeof ChatActionCardSchema>;

export const ChatActionRefSchema = z.strictObject({
  chatRunId: UuidSchema,
  actionIndex: z.int().nonnegative(),
});

export type ChatActionRef = z.infer<typeof ChatActionRefSchema>;

export const ChatRunStatusSchema = z.enum(["queued", "running", "succeeded", "failed"]);
export type ChatRunStatus = z.infer<typeof ChatRunStatusSchema>;

export const ChatRunFailureCodeSchema = z.enum([
  "access_denied",
  "chat_unavailable",
  "internal_error",
]);
export type ChatRunFailureCode = z.infer<typeof ChatRunFailureCodeSchema>;
