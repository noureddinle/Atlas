import { AppError } from "@atlas/shared";
import { createCmiTestGateway } from "../adapters/cmi/gateway.js";
import type { CmiTestOptions } from "../adapters/cmi/types.js";
import type { PaymentGateway } from "../payments/types.js";

export function getPaymentGateway(code: string, options: CmiTestOptions = {}): PaymentGateway {
  if (code === "cmi-test" || code === "cmi_test") return createCmiTestGateway(options);
  throw new AppError("gateway_error", "Unsupported payment provider");
}
