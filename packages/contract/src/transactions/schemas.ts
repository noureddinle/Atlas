import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import {
  CurrencySchema,
  MinorAmountSchema,
  PositiveMinorAmountSchema,
} from "../common/money.js";
import { PaymentStatusSchema } from "../payments/schemas.js";
import { PayoutStatusSchema } from "../payouts/schemas.js";
import { RefundStatusSchema } from "../refunds/schemas.js";

export const TransactionKindSchema = z.enum([
  "payment",
  "refund",
  "payout",
]);
export type TransactionKind = z.infer<typeof TransactionKindSchema>;

const TransactionBaseSchema = z.strictObject({
  resourceId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  walletId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const TransactionSchema = z.discriminatedUnion("kind", [
  TransactionBaseSchema.extend({
    kind: z.literal("payment"),
    direction: z.literal("incoming"),
    status: PaymentStatusSchema,
    feeMinor: z.null(),
    relatedPaymentId: z.null(),
  }),

  TransactionBaseSchema.extend({
    kind: z.literal("refund"),
    direction: z.literal("outgoing"),
    status: RefundStatusSchema,
    feeMinor: z.null(),
    relatedPaymentId: UuidSchema,
  }),

  TransactionBaseSchema.extend({
    kind: z.literal("payout"),
    direction: z.literal("outgoing"),
    status: PayoutStatusSchema,
    feeMinor: MinorAmountSchema,
    relatedPaymentId: z.null(),
  }),
]);
export type Transaction = z.infer<typeof TransactionSchema>;