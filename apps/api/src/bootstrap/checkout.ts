import { type CheckoutConfig, checkoutEnvSchema } from "@software/config";
import { paymentCallbacksContract } from "@software/contract";
import { listActiveMerchantCheckoutOrigins } from "@software/db";
import type { Payment } from "@software/db";
import {
  type CheckoutGatewayResolution,
  type CheckoutServiceOptions,
  createCheckoutService,
} from "../modules/checkout/index.js";

export interface CheckoutBootstrapOptions
  extends Pick<CheckoutServiceOptions, "db" | "crypto"> {
  config: CheckoutConfig;

  resolveProvider(
    payment: Payment,
  ): Promise<Pick<CheckoutGatewayResolution, "gateway" | "allowedHostedOrigins">>;
}

export function createConfiguredCheckoutService({
  db,
  crypto,
  config,
  resolveProvider,
}: CheckoutBootstrapOptions) {
  const runtime = checkoutEnvSchema.parse(config);

  return createCheckoutService({
    db,
    crypto,
    responseEncryption: crypto.fieldEncryptor,
    publicCheckoutBaseUrl: runtime.CHECKOUT_PUBLIC_BASE_URL,

    getAllowedRedirectOrigins: (trx, scope) =>
      listActiveMerchantCheckoutOrigins(trx, {
        merchant_id: scope.merchantId,
        mode: scope.mode,
      }),

    resolveGateway: async (payment) => {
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
  });
}