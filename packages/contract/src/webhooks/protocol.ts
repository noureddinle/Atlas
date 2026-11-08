import { z } from "zod";

/** Matches the outgoing signer in packages/crypto; this validates format, not authenticity. */
export const MERCHANT_WEBHOOK_SIGNATURE_HEADER = "x-signature";
export const MerchantWebhookSignatureSchema = z
  .string()
  .max(4096)
  .regex(/^t=[1-9][0-9]{0,11}(?:,v1=[0-9a-f]{64}){1,5}$/);
export type MerchantWebhookSignature = z.infer<typeof MerchantWebhookSignatureSchema>;

export const MerchantWebhookHeadersSchema = z.looseObject({
  [MERCHANT_WEBHOOK_SIGNATURE_HEADER]: MerchantWebhookSignatureSchema,
  "content-type": z.literal("application/json"),
});
export type MerchantWebhookHeaders = z.infer<typeof MerchantWebhookHeadersSchema>;
