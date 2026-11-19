import type { MerchantModeParams } from "@atlas/contract";
import type { AccountVerificationTarget, DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { AccountVerificationGateway } from "@atlas/gateways";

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
