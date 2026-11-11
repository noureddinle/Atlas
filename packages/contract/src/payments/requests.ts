import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, PositiveMinorAmountSchema } from "../common/money.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const PaymentParamsSchema = MerchantModeParamsSchema.extend({ paymentId: UuidSchema });
export type PaymentParams = z.infer<typeof PaymentParamsSchema>;

export const CreatePaymentBodySchema = z.strictObject({
  walletId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
  currency: CurrencySchema,
  paymentLinkId: UuidSchema.optional(),
  customerId: UuidSchema.optional(),
});
export type CreatePaymentBody = z.infer<typeof CreatePaymentBodySchema>;
