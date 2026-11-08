import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";

export const RefundStatusSchema = z.enum([
  "requested",
  "processing",
  "pending",
  "succeeded",
  "failed",
  "canceled",
]);
export type RefundStatus = z.infer<typeof RefundStatusSchema>;

export const RefundReasonSchema = z.enum(["requested_by_customer", "duplicate", "fraudulent"]);
export type RefundReason = z.infer<typeof RefundReasonSchema>;

export const RefundSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  paymentId: UuidSchema,
  mode: EnvironmentModeSchema,
  status: RefundStatusSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Refund = z.infer<typeof RefundSchema>;
