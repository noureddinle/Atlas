import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema } from "../common/money.js";

export const TransferStatusSchema = z.enum([
  "pending",
  "processing",
  "succeeded",
  "failed",
  "canceled",
]);
export type TransferStatus = z.infer<typeof TransferStatusSchema>;

export const TransferFailureCodeSchema = z.enum([
  "wallet_not_eligible",
  "pot_not_eligible",
  "limits_exceeded",
  "provider_rejected",
  "transfer_failed",
]);
export type TransferFailureCode = z.infer<typeof TransferFailureCodeSchema>;

const TransferBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  /** Main account of the wallet both accounts belong to. */
  mainAccountId: UuidSchema,
  sourceAccountId: UuidSchema,
  destinationAccountId: UuidSchema,
  amountMinor: BillingPositiveMinorAmountSchema,
  currency: CurrencySchema,
  failureCode: z.null(),
  startedAt: z.null(),
  completedAt: z.null(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

/** Money moved between a merchant's Main and pot accounts through the partner. */
export const TransferSchema = z.discriminatedUnion("status", [
  TransferBaseSchema.extend({ status: TransferStatusSchema.extract(["pending"]) }),
  TransferBaseSchema.extend({
    status: TransferStatusSchema.extract(["processing"]),
    startedAt: TimestampSchema,
  }),
  TransferBaseSchema.extend({
    status: TransferStatusSchema.extract(["succeeded"]),
    startedAt: TimestampSchema,
    completedAt: TimestampSchema,
  }),
  TransferBaseSchema.extend({
    status: TransferStatusSchema.extract(["failed"]),
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema,
    failureCode: TransferFailureCodeSchema,
  }),
  TransferBaseSchema.extend({
    status: TransferStatusSchema.extract(["canceled"]),
    completedAt: TimestampSchema,
  }),
]);
export type Transfer = z.infer<typeof TransferSchema>;
