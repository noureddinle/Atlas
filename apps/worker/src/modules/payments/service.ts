import { createPaymentsProcessor } from "./processing.js";
import type { PaymentsServiceOptions } from "./types.js";

export type { PaymentProcessingResult, PaymentsServiceOptions } from "./types.js";

export function createPaymentsService(options: PaymentsServiceOptions) {
  return createPaymentsProcessor(options);
}
export type PaymentsService = ReturnType<typeof createPaymentsService>;
