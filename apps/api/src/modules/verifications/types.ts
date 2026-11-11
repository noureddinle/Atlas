import type { MerchantModeParams } from "@software/contract";
import type { BankVerificationTarget, DatabaseClient, DatabaseTransaction } from "@software/db";
import type { BankVerificationGateway } from "@software/gateways";

export interface VerificationsServiceOptions {
  db: DatabaseClient;

  resolveProvider(
    trx: DatabaseTransaction,
    scope: MerchantModeParams,
  ): Promise<
    Pick<BankVerificationGateway, "paymentProviderCode" | "mode" | "supportedMethods"> | undefined
  >;

  enqueueDispatch(trx: DatabaseTransaction, target: BankVerificationTarget): Promise<void>;
}
