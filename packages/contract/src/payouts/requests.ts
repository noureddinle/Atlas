import { z } from "zod";
import { ChatActionRefSchema } from "../chat/schemas.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";
import { MerchantParamsSchema } from "../common/params.js";

export const PayoutParamsSchema = MerchantParamsSchema.extend({ payoutId: UuidSchema });
export type PayoutParams = z.infer<typeof PayoutParamsSchema>;

export const PayoutQuoteQuerySchema = z.strictObject({
  sourceAccountId: UuidSchema,
  recipientId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
});
export type PayoutQuoteQuery = z.infer<typeof PayoutQuoteQuerySchema>;

export const RequestPayoutBodySchema = PayoutQuoteQuerySchema.extend({
  expectedFeeMinor: MinorAmountSchema.optional(),
  /** Reduce Main account earmarks by the shortfall; never draws on another account. */
  releaseEarmarks: z.boolean().optional(),
});
export type RequestPayoutBody = z.infer<typeof RequestPayoutBodySchema>;

export const RequestPayoutHttpBodySchema = RequestPayoutBodySchema.extend({
  chatAction: ChatActionRefSchema.optional(),
});

export type RequestPayoutHttpBody = z.infer<typeof RequestPayoutHttpBodySchema>;
