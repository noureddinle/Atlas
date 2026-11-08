import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { SequenceIdSchema, UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";

export const LedgerTransactionTypeSchema = z.enum([
  "payment_captured",
  "payment_settled",
  "fee",
  "refund",
  "payout_requested",
  "payout_paid",
  "payout_failed",
  "adjustment",
  "hold",
  "release",
]);
export type LedgerTransactionType = z.infer<typeof LedgerTransactionTypeSchema>;

export const LedgerTransactionSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  type: LedgerTransactionTypeSchema,
  paymentId: UuidSchema.nullable(),
  refundId: UuidSchema.nullable(),
  payoutId: UuidSchema.nullable(),
  reversalOf: UuidSchema.nullable(),
  postedAt: TimestampSchema,
});
export type LedgerTransaction = z.infer<typeof LedgerTransactionSchema>;

export const WalletLedgerEntrySchema = z.strictObject({
  id: SequenceIdSchema,
  transactionId: UuidSchema,
  walletId: UuidSchema,
  bucket: z.enum(["pending", "available", "reserved"]),
  direction: z.enum(["debit", "credit"]),
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  createdAt: TimestampSchema,
});
export type WalletLedgerEntry = z.infer<typeof WalletLedgerEntrySchema>;
