import { z } from "zod";
import { TimestampSchema } from "./dates.js";
import { MinorAmountSchema, PositiveMinorAmountSchema } from "./money.js";

const MAX_AMOUNT = 9223372036854775807n;

function withinBigint(value: string): boolean {
  return /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= MAX_AMOUNT;
}

export const BillingMinorAmountSchema = MinorAmountSchema.max(19).refine(
  withinBigint,
  "Amount exceeds BIGINT bounds",
);
export const BillingPositiveMinorAmountSchema = PositiveMinorAmountSchema.max(19).refine(
  withinBigint,
  "Amount exceeds BIGINT bounds",
);
export const BillingQuantitySchema = z.number().int().min(1).max(2147483647);

export const BillingPeriodSchema = z
  .strictObject({ start: TimestampSchema, end: TimestampSchema })
  .refine((period) => Date.parse(period.end) > Date.parse(period.start), {
    message: "Billing period end must follow its start",
    path: ["end"],
  });
export type BillingPeriod = z.infer<typeof BillingPeriodSchema>;

export type BillingMinorAmount = z.infer<typeof BillingMinorAmountSchema>;
export type BillingPositiveMinorAmount = z.infer<typeof BillingPositiveMinorAmountSchema>;
export type BillingQuantity = z.infer<typeof BillingQuantitySchema>;
