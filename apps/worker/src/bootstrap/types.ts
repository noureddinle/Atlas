import type { Config } from "@atlas/config";
import type { KybPolicy } from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import type { DatabaseClient } from "@atlas/db";
import type { VerificationProvider } from "@atlas/gateways";
import type { ChatProgressStore, EventPublisher, Logger, ObjectStorage } from "@atlas/infra";
import type {
  AccountApplicationsServiceOptions,
  BusinessAccountOpeningsServiceOptions,
} from "../modules/business-accounts/index.js";
import type { PaymentsServiceOptions } from "../modules/payments/index.js";
import type {
  PayoutReturnsServiceOptions,
  PayoutsServiceOptions,
} from "../modules/payouts/index.js";
import type {
  PotClosuresServiceOptions,
  PotOpeningsServiceOptions,
  PotTransfersServiceOptions,
} from "../modules/pots/index.js";
import type {
  AccountReconciliationServiceOptions,
  ReconciliationServiceOptions,
} from "../modules/reconciliation/index.js";
import type { RefundsServiceOptions } from "../modules/refunds/index.js";
import type { SettlementsServiceOptions } from "../modules/settlements/index.js";
import type { VerificationsServiceOptions } from "../modules/verifications/index.js";

export interface WorkerRuntime {
  config: Config;
  logger: Logger;
  db: DatabaseClient;
  encryption: FieldEncryptor;
  chatProgress?: ChatProgressStore;
  storage?: ObjectStorage;
  eventPublisher?: EventPublisher;
}

export interface WorkerProcessingOptions {
  hostedVerifications?: VerificationProvider;
  kybPolicy?: KybPolicy;
  payments?: Omit<PaymentsServiceOptions, "db">;
  payouts?: Omit<PayoutsServiceOptions, "db">;
  refunds?: Omit<RefundsServiceOptions, "db">;
  verifications?: Omit<VerificationsServiceOptions, "db">;
  settlements?: Omit<SettlementsServiceOptions, "db">;
  reconciliation?: Omit<ReconciliationServiceOptions, "db">;
  potOpenings?: Omit<PotOpeningsServiceOptions, "db">;
  potTransfers?: Omit<PotTransfersServiceOptions, "db">;
  potClosures?: Omit<PotClosuresServiceOptions, "db">;
  accountApplications?: Omit<AccountApplicationsServiceOptions, "db">;
  businessAccountOpenings?: Omit<BusinessAccountOpeningsServiceOptions, "db">;
  accountReconciliation?: Omit<AccountReconciliationServiceOptions, "db">;
  payoutReturns?: Omit<PayoutReturnsServiceOptions, "db">;
}
