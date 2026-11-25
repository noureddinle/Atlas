import { z } from "zod";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";
import { pageSchema } from "../common/pagination.js";
import { PayoutSchema } from "./schemas.js";

export const PayoutResponseSchema = z.strictObject({ payout: PayoutSchema });
export type PayoutResponse = z.infer<typeof PayoutResponseSchema>;

export const PayoutListResponseSchema = pageSchema(PayoutSchema);
export type PayoutListResponse = z.infer<typeof PayoutListResponseSchema>;

export const PayoutQuoteResponseSchema = z.strictObject({
  quote: z.strictObject({
    amountMinor: PositiveMinorAmountSchema,
    feeMinor: MinorAmountSchema,
    totalMinor: PositiveMinorAmountSchema,
    currency: CurrencySchema,
    earmarkedMinor: MinorAmountSchema,
    freeToPayOutMinor: MinorAmountSchema,
    earmarksOverallocated: z.boolean(),
  }),
});
export type PayoutQuoteResponse = z.infer<typeof PayoutQuoteResponseSchema>;
