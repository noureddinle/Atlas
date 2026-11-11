import type { ReconcileProviderPayload } from "@software/contract";
import type {
  DatabaseClient,
  ReconciliationTransactionOptions,
  RecordReconciliationInput,
} from "@software/db";

export type ProviderReconciliationStatement = Omit<
  RecordReconciliationInput,
  "actor" | "request_id" | "run_key"
>;
export interface ReconciliationServiceOptions {
  db: DatabaseClient;
  transaction?: ReconciliationTransactionOptions;
  /** Authenticate a stable provider statement identified by the queued reference. */
  fetchStatement(
    payload: ReconcileProviderPayload,
    signal?: AbortSignal,
  ): Promise<ProviderReconciliationStatement>;
}
