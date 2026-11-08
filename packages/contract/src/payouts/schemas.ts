import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";

export const PayoutStatusSchema = z.enum(["requested", "processing", "paid", "failed", "canceled"]);
export type PayoutStatus = z.infer<typeof PayoutStatusSchema>;

export const PayoutSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  walletId: UuidSchema,
  bankAccountId: UuidSchema,
  mode: EnvironmentModeSchema,
  status: PayoutStatusSchema,
  amountMinor: PositiveMinorAmountSchema,
  feeMinor: MinorAmountSchema,
  currency: CurrencySchema,
  requestedAt: TimestampSchema,
  paidAt: TimestampSchema.nullable(),
  updatedAt: TimestampSchema,
});
export type Payout = z.infer<typeof PayoutSchema>;
