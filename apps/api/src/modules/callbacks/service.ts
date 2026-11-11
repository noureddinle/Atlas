import type { DatabaseClient, DatabaseTransaction, Payment } from "@software/db";
import type { PaymentGateway } from "@software/gateways";
import { createPaymentCallbackReceipts } from "./receipts.js";

export interface PaymentCallbacksServiceOptions {
  db: DatabaseClient;
  resolveGateway(payment: Payment): Promise<PaymentGateway>;
  enqueueProcessing(trx: DatabaseTransaction): Promise<void>;
}

export function createPaymentCallbacksService({
  db,
  resolveGateway,
  enqueueProcessing,
}: PaymentCallbacksServiceOptions) {
  const receipts = createPaymentCallbackReceipts({
    db,
    resolveGateway,
    enqueueProcessing,
  });

  return {
    receive: receipts.receive,
  };
}

export type PaymentCallbacksService = ReturnType<typeof createPaymentCallbacksService>;
