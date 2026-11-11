import type { ReconcileProviderPayload } from "@software/contract";
import { recordReconciliationRun, withReconciliationTransaction } from "@software/db";
import { ReconciliationBindingError } from "./errors.js";
import type { ReconciliationServiceOptions } from "./types.js";

export function createReconciliationProcessor({
  db,
  fetchStatement,
  transaction,
}: ReconciliationServiceOptions) {
  if (typeof fetchStatement !== "function")
    throw new Error("Authenticated reconciliation retrieval must be configured.");
  async function process(payload: ReconcileProviderPayload, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const statement = await fetchStatement(payload, signal);
    signal?.throwIfAborted();
    if (
      !statement ||
      statement.payment_provider_id !== payload.paymentProviderId ||
      statement.mode !== payload.mode ||
      statement.currency !== payload.currency ||
      statement.statement_reference !== payload.statementReference
    )
      throw new ReconciliationBindingError();

    return withReconciliationTransaction(
      db,
      async (trx) => {
        signal?.throwIfAborted();
        const result = await recordReconciliationRun(trx, {
          ...statement,
          run_key: payload.runKey,
          actor: { kind: "system", name: "scheduler" },
        });
        signal?.throwIfAborted();
        return {
          runId: result.run.id,
          status: result.run.overall_status,
          replayed: result.replayed,
        };
      },
      transaction,
    );
  }
  return { process };
}
