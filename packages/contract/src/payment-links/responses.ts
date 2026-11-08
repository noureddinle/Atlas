import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { PaymentLinkSchema, PublicPaymentLinkSchema } from "./schemas.js";

export const PaymentLinkResponseSchema = z.strictObject({ paymentLink: PaymentLinkSchema });
export type PaymentLinkResponse = z.infer<typeof PaymentLinkResponseSchema>;

export const PaymentLinkListResponseSchema = pageSchema(PaymentLinkSchema);
export type PaymentLinkListResponse = z.infer<typeof PaymentLinkListResponseSchema>;

export const PublicPaymentLinkResponseSchema = z.strictObject({
  paymentLink: PublicPaymentLinkSchema,
});
export type PublicPaymentLinkResponse = z.infer<typeof PublicPaymentLinkResponseSchema>;

import { TimestampSchema } from "../common/dates.js";
import { HttpsUrlSchema } from "../common/text.js";

export const OpenPaymentLinkResponseSchema = z.strictObject({
  url: HttpsUrlSchema,
  expiresAt: TimestampSchema,
});
export type OpenPaymentLinkResponse = z.infer<typeof OpenPaymentLinkResponseSchema>;
