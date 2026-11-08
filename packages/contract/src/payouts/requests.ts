import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const PayoutParamsSchema = MerchantModeParamsSchema.extend({ payoutId: UuidSchema });
export type PayoutParams = z.infer<typeof PayoutParamsSchema>;

export const RequestPayoutBodySchema = z.strictObject({
  walletId: UuidSchema,
  bankAccountId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
});
export type RequestPayoutBody = z.infer<typeof RequestPayoutBodySchema>;
