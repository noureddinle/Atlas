import { AppError } from "@software/shared/errors";
import type { AcquirerGateway } from "../acquirer/types.js";
import { createCmiTestGateway } from "../adapters/cmi-test/gateway.js";
import type { CmiTestOptions } from "../adapters/cmi-test/types.js";

export function getGateway(code: string, options: CmiTestOptions = {}): AcquirerGateway {
  // SQL acquirers.code uses cmi_test; retain the requested cmi-test alias.
  if (code === "cmi-test" || code === "cmi_test") return createCmiTestGateway(options);
  throw new AppError("gateway_error", "Unsupported acquirer");
}
