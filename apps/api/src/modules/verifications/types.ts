import type { MerchantModeParams } from "@software/contract";
import type { AccountVerificationTarget, DatabaseClient, DatabaseTransaction } from "@software/db";
import type { AccountVerificationGateway } from "@software/gateways";

export interface VerificationsServiceOptions {
  db: DatabaseClient;

  resolveProvider(
    trx: DatabaseTransaction,
    scope: MerchantModeParams,
  ): Promise<
    | Pick<AccountVerificationGateway, "paymentProviderCode" | "mode" | "supportedMethods">
    | undefined
  >;

  enqueueDispatch(trx: DatabaseTransaction, target: AccountVerificationTarget): Promise<void>;
}
