import { type PaymentLinksConfig, paymentLinksEnvSchema } from "@software/config";
import type { DatabaseClient } from "@software/db";
import { AppError } from "@software/shared";
import type { CheckoutService, CheckoutServiceOptions } from "../modules/checkout/index.js";
import { createPaymentLinksService } from "../modules/payment-links/index.js";

export interface PaymentLinksBootstrapOptions {
  db: DatabaseClient;
  config: PaymentLinksConfig;
  checkout: Pick<CheckoutService, "openPaymentLink">;
}

export function createConfiguredPaymentLinkReturnUrls(
  config: PaymentLinksConfig,
): NonNullable<CheckoutServiceOptions["resolvePaymentLinkReturnUrls"]> {
  const runtime = paymentLinksEnvSchema.parse(config);
  return async () => {
    const successUrl = runtime.PAYMENT_LINK_SUCCESS_URL;
    const cancelUrl = runtime.PAYMENT_LINK_CANCEL_URL;
    if (successUrl === undefined || cancelUrl === undefined) {
      throw new AppError("service_unavailable", "Payment-link return URLs are not configured.");
    }
    return { successUrl, cancelUrl };
  };
}

export function createConfiguredPaymentLinksService({
  db,
  config,
  checkout,
}: PaymentLinksBootstrapOptions) {
  const runtime = paymentLinksEnvSchema.parse(config);
  return createPaymentLinksService({
    db,
    publicPaymentLinkBaseUrl: runtime.PAYMENT_LINK_PUBLIC_BASE_URL,
    openCheckout: checkout.openPaymentLink,
  });
}
