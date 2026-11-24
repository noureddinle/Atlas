import { type CheckoutConfig, checkoutEnvSchema } from "@atlas/config";
import { paymentCallbacksContract } from "@atlas/contract";
import type { Payment } from "@atlas/db";
import { listActiveCheckoutOrigins } from "@atlas/db";
import {
  type CheckoutGatewayResolution,
  type CheckoutServiceOptions,
  createCheckoutService,
} from "../modules/checkout/index.js";

export interface CheckoutBootstrapOptions
  extends Pick<
    CheckoutServiceOptions,
    "db" | "crypto" | "changes" | "resolvePaymentLinkReturnUrls" | "enqueuePublication"
  > {
  config: CheckoutConfig;

  resolveProvider?(
    payment: Payment,
  ): Promise<Pick<CheckoutGatewayResolution, "gateway" | "allowedHostedOrigins">>;
}

export function createConfiguredCheckoutService({
  db,
  crypto,
  enqueuePublication,
  changes,
  config,
  resolveProvider,
  resolvePaymentLinkReturnUrls,
}: CheckoutBootstrapOptions) {
  const runtime = checkoutEnvSchema.parse(config);

  return createCheckoutService({
    db,
    crypto,
    enqueuePublication,
    ...(changes ? { changes } : {}),
    responseEncryption: crypto.fieldEncryptor,
    publicCheckoutBaseUrl: runtime.CHECKOUT_PUBLIC_BASE_URL,
    ...(resolvePaymentLinkReturnUrls === undefined ? {} : { resolvePaymentLinkReturnUrls }),

    getAllowedRedirectOrigins: (trx, scope) =>
      listActiveCheckoutOrigins(trx, { merchant_id: scope.merchantId }),

    ...(resolveProvider === undefined
      ? {}
      : {
          resolveGateway: async (payment: Payment) => {
            const provider = await resolveProvider(payment);

            const callbackPath = paymentCallbacksContract.receive.url.replace(
              ":paymentId",
              encodeURIComponent(payment.id),
            );

            return {
              gateway: provider.gateway,
              allowedHostedOrigins: provider.allowedHostedOrigins,
              callbackUrl: new URL(callbackPath, runtime.API_PUBLIC_ORIGIN).href,
            };
          },
        }),
  });
}
