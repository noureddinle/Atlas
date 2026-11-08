import { z } from "zod";
import { CalendarDateSchema, TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { SequenceIdSchema, UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";

export const SettlementSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  walletId: UuidSchema,
  mode: EnvironmentModeSchema,
  currency: CurrencySchema,
  periodStart: CalendarDateSchema,
  periodEnd: CalendarDateSchema,
  grossMinor: MinorAmountSchema,
  feesMinor: MinorAmountSchema,
  netMinor: MinorAmountSchema,
  settledAt: TimestampSchema,
  createdAt: TimestampSchema,
});
export type Settlement = z.infer<typeof SettlementSchema>;

export const SettlementLineSchema = z.strictObject({
  id: SequenceIdSchema,
  settlementId: UuidSchema,
  paymentId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  feeMinor: MinorAmountSchema,
});
export type SettlementLine = z.infer<typeof SettlementLineSchema>;
