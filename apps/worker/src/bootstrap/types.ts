import type { Config } from "@software/config";
import type { KybPolicy } from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import type { DatabaseClient } from "@software/db";
import type { VerificationProvider } from "@software/gateways";
import type { AssistantProgressStore, Logger } from "@software/infra";
import type { PaymentsServiceOptions } from "../modules/payments/index.js";
import type { PayoutsServiceOptions } from "../modules/payouts/index.js";
import type { ReconciliationServiceOptions } from "../modules/reconciliation/index.js";
import type { RefundsServiceOptions } from "../modules/refunds/index.js";
import type { SettlementsServiceOptions } from "../modules/settlements/index.js";
import type { VerificationsServiceOptions } from "../modules/verifications/index.js";

export interface WorkerRuntime {
  config: Config;
  logger: Logger;
  db: DatabaseClient;
  encryption: FieldEncryptor;
  assistantProgress?: AssistantProgressStore;
}

/** Provider workflows are registered only when their authenticated adapters exist. */
export interface WorkerProcessingOptions {
  hostedVerifications?: VerificationProvider;
  kybPolicy?: KybPolicy;
  payments?: Omit<PaymentsServiceOptions, "db">;
  payouts?: Omit<PayoutsServiceOptions, "db">;
  refunds?: Omit<RefundsServiceOptions, "db">;
  verifications?: Omit<VerificationsServiceOptions, "db">;
  settlements?: Omit<SettlementsServiceOptions, "db">;
  reconciliation?: Omit<ReconciliationServiceOptions, "db">;
}
