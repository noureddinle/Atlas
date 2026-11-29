import type { MerchantParams } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, RecipientVerificationTarget } from "@atlas/db";
import type { AccountVerificationGateway } from "@atlas/gateways";

export interface VerificationsServiceOptions {
  db: DatabaseClient;

  resolveProvider(
    trx: DatabaseTransaction,
    scope: MerchantParams,
  ): Promise<
    Pick<AccountVerificationGateway, "paymentProviderCode" | "supportedMethods"> | undefined
  >;

  enqueueDispatch(trx: DatabaseTransaction, target: RecipientVerificationTarget): Promise<void>;
}
