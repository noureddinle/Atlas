import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { RefundReasonSchema } from "./schemas.js";

export const RefundParamsSchema = MerchantModeParamsSchema.extend({ refundId: UuidSchema });
export type RefundParams = z.infer<typeof RefundParamsSchema>;

export const RequestRefundBodySchema = z.strictObject({
  paymentId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  reason: RefundReasonSchema,
});
export type RequestRefundBody = z.infer<typeof RequestRefundBodySchema>;

export const ListRefundsQuerySchema = PaginationQuerySchema.extend({
  paymentId: UuidSchema.optional(),
});
export type ListRefundsQuery = z.infer<typeof ListRefundsQuerySchema>;
