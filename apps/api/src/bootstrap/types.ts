import type { Config } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import type { CheckoutServiceOptions } from "../modules/checkout/index.js";
import type { ApiCrypto } from "../modules/crypto/index.js";
import type { PayoutsServiceOptions } from "../modules/payouts/index.js";
import type { VerificationsServiceOptions } from "../modules/verifications/index.js";
import type { CallbackGatewayResolverOptions } from "./callbacks.js";
import type { CheckoutBootstrapOptions } from "./checkout.js";

export interface ApiRuntime {
  config: Config;
  db: DatabaseClient;
  crypto: ApiCrypto;
}

/** Deployment-specific business/provider policies; implementations stay outside feature services. */
export interface ApiIntegrationOptions {
  payouts?: Pick<PayoutsServiceOptions, "quoteFee">;
  verifications?: Pick<VerificationsServiceOptions, "resolveProvider">;
  checkout?: Pick<CheckoutBootstrapOptions, "resolveProvider">;
  callbacks?: Pick<CallbackGatewayResolverOptions, "simulator">;
  paymentLinks?: {
    resolveReturnUrls: NonNullable<CheckoutServiceOptions["resolvePaymentLinkReturnUrls"]>;
  };
}
