import type { CheckoutConfig, Config, PaymentLinksConfig } from "@software/config";
import type { DatabaseClient } from "@software/db";
import type { RateLimiter } from "@software/infra";
import type { ApiIntegrationOptions, ApiRuntime } from "../bootstrap/index.js";

export interface AppOptions {
  config?: Config;
  checkoutConfig?: CheckoutConfig;
  paymentLinksConfig?: PaymentLinksConfig;
  configureIntegrations?(runtime: ApiRuntime): ApiIntegrationOptions;
  db?: DatabaseClient;
  logger?: boolean;
  authRateLimiter?: RateLimiter;
  callbackRateLimiter?: RateLimiter;
}
