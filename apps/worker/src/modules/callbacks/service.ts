import { createPaymentCallbacksWorkflow } from "./workflow.js";
export type PaymentCallbacksServiceOptions = Parameters<typeof createPaymentCallbacksWorkflow>[0];

export function createPaymentCallbacksService(options: PaymentCallbacksServiceOptions) {
  return createPaymentCallbacksWorkflow(options);
}

export type PaymentCallbacksService = ReturnType<typeof createPaymentCallbacksService>;
