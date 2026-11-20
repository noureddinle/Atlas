import type { CheckoutExpiryServiceOptions } from "./processing.js";
import { createCheckoutExpiryProcessor } from "./processing.js";

export type { CheckoutExpiryServiceOptions } from "./processing.js";

export function createCheckoutExpiryService(options: CheckoutExpiryServiceOptions) {
  return createCheckoutExpiryProcessor(options);
}

export type CheckoutExpiryService = ReturnType<typeof createCheckoutExpiryService>;
