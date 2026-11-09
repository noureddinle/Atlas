import { AppError } from "@software/shared";
import { createCmiTestGateway } from "../adapters/cmi-test/gateway.js";
import type { CmiTestOptions } from "../adapters/cmi-test/types.js";
import type { PaymentGateway } from "../payments/types.js";

export function getPaymentGateway(code: string, options: CmiTestOptions = {}): PaymentGateway {
  // SQL payment_providers.code uses cmi_test; retain the requested cmi-test alias.
  if (code === "cmi-test" || code === "cmi_test") return createCmiTestGateway(options);
  throw new AppError("gateway_error", "Unsupported payment provider");
}
