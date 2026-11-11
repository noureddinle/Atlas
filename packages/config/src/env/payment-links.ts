import { z } from "zod";
import { publicHttpsUrl } from "./urls.js";

export const paymentLinksEnvSchema = z
  .object({
    PAYMENT_LINK_PUBLIC_BASE_URL: publicHttpsUrl,
    PAYMENT_LINK_SUCCESS_URL: publicHttpsUrl.optional(),
    PAYMENT_LINK_CANCEL_URL: publicHttpsUrl.optional(),
  })
  .refine(
    (value) =>
      (value.PAYMENT_LINK_SUCCESS_URL === undefined) ===
      (value.PAYMENT_LINK_CANCEL_URL === undefined),
    "Configure both PAYMENT_LINK_SUCCESS_URL and PAYMENT_LINK_CANCEL_URL, or neither",
  );

export type PaymentLinksConfig = z.infer<typeof paymentLinksEnvSchema>;
