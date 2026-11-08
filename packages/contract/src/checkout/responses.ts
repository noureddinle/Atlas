import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { HttpsUrlSchema } from "../common/text.js";
import {
  CheckoutSessionSchema,
  HostedPaymentRedirectSchema,
  PublicCheckoutSessionSchema,
} from "./schemas.js";

export const CheckoutSessionResponseSchema = z.strictObject({
  checkoutSession: CheckoutSessionSchema,
});
export type CheckoutSessionResponse = z.infer<typeof CheckoutSessionResponseSchema>;

export const CheckoutSessionListResponseSchema = pageSchema(CheckoutSessionSchema);
export type CheckoutSessionListResponse = z.infer<typeof CheckoutSessionListResponseSchema>;

export const CreateCheckoutSessionResponseSchema = z.strictObject({
  checkoutSession: CheckoutSessionSchema,
  url: HttpsUrlSchema,
});
export type CreateCheckoutSessionResponse = z.infer<typeof CreateCheckoutSessionResponseSchema>;

export const PublicCheckoutSessionResponseSchema = z.strictObject({
  checkoutSession: PublicCheckoutSessionSchema,
});
export type PublicCheckoutSessionResponse = z.infer<typeof PublicCheckoutSessionResponseSchema>;

export const PayCheckoutResponseSchema = z.strictObject({ redirect: HostedPaymentRedirectSchema });
export type PayCheckoutResponse = z.infer<typeof PayCheckoutResponseSchema>;
