import { z } from "zod";
import { publicHttpsUrl } from "./urls.js";

export const checkoutEnvSchema = z.object({
  /** Hosted-checkout page prefix; the checkout token is appended. */
  CHECKOUT_PUBLIC_BASE_URL: publicHttpsUrl,

  /** Used to build the callback URL from the stored payment ID. */
  API_PUBLIC_ORIGIN: publicHttpsUrl.refine(
    (value) => URL.canParse(value) && new URL(value).origin === value,
    "Must be one exact origin without a path or trailing slash",
  ),
});

export type CheckoutConfig = z.infer<typeof checkoutEnvSchema>;
