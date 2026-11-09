import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const PayoutParamsSchema = MerchantModeParamsSchema.extend({ payoutId: UuidSchema });
export type PayoutParams = z.infer<typeof PayoutParamsSchema>;

export const PayoutQuoteQuerySchema = z.strictObject({
  walletId: UuidSchema,
  bankAccountId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
});
export type PayoutQuoteQuery = z.infer<typeof PayoutQuoteQuerySchema>;

export const RequestPayoutBodySchema = PayoutQuoteQuerySchema.extend({
  /** An assertion checked against server pricing, never the source of the fee. Omitted means zero. */
  expectedFeeMinor: MinorAmountSchema.optional(),
});
export type RequestPayoutBody = z.infer<typeof RequestPayoutBodySchema>;
