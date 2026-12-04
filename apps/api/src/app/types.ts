import type { CheckoutConfig, Config, PaymentLinksConfig } from "@atlas/config";
import type { DatabaseClient } from "@atlas/db";
import type { ConcurrencyLimiter, ObjectStorage, RateLimiter } from "@atlas/infra";
import type { ApiIntegrationOptions, ApiRuntime } from "../bootstrap/index.js";

export interface AppOptions {
  config?: Config;
  checkoutConfig?: CheckoutConfig;
  paymentLinksConfig?: PaymentLinksConfig;
  configureIntegrations?(runtime: ApiRuntime): ApiIntegrationOptions;
  db?: DatabaseClient;
  storage?: ObjectStorage;
  logger?: boolean;
  authRateLimiter?: RateLimiter;
  callbackRateLimiter?: RateLimiter;
  merchantRateLimiter?: RateLimiter;
  apiKeyRateLimiter?: RateLimiter;
  sseLimiter?: ConcurrencyLimiter;
}
