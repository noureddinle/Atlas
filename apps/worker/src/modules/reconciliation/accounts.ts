import type { ReconcileAccountPayload } from "@atlas/contract";
import {
  type DatabaseClient,
  type ReconciliationTransactionOptions,
  type RecordAccountReconciliationInput,
  recordAccountReconciliation,
  withReconciliationTransaction,
} from "@atlas/db";
import type { JobHandler } from "@atlas/infra";
import { PermanentJobError } from "@atlas/infra";
import { describeReconciliationFailure, ReconciliationBindingError } from "./errors.js";

/** An authenticated partner statement for exactly one Main or pot account. */
export type AccountStatement = Omit<
  RecordAccountReconciliationInput,
  "actor" | "request_id" | "run_key"
>;

export interface AccountReconciliationServiceOptions {
  db: DatabaseClient;
  transaction?: ReconciliationTransactionOptions;
  /** Fetch and authenticate the statement named by the queued reference. */
  fetchAccountStatement(
    payload: ReconcileAccountPayload,
    signal?: AbortSignal,
  ): Promise<AccountStatement>;
}

export function createAccountReconciliationService({
  db,
  transaction,
  fetchAccountStatement,
}: AccountReconciliationServiceOptions) {
  if (typeof fetchAccountStatement !== "function")
    throw new Error("Authenticated account statement retrieval must be configured.");

  async function process(payload: ReconcileAccountPayload, signal?: AbortSignal) {
    signal?.throwIfAborted();
    // Partner I/O happens before the ledger snapshot transaction.
    const statement = await fetchAccountStatement(payload, signal);
    signal?.throwIfAborted();

    if (
      !statement ||
      statement.merchant_id.toLowerCase() !== payload.merchantId.toLowerCase() ||
      statement.account_id.toLowerCase() !== payload.accountId.toLowerCase() ||
      statement.statement_reference !== payload.statementReference
    ) {
      throw new ReconciliationBindingError();
    }

    return withReconciliationTransaction(
      db,
      async (trx) => {
        const result = await recordAccountReconciliation(trx, {
          ...statement,
          run_key: payload.runKey,
          actor: { kind: "worker", name: "reconcile-account" },
        });
        signal?.throwIfAborted();
        return {
          reconciliationId: result.reconciliation.id,
          status: result.reconciliation.status,
          replayed: result.replayed,
        };
      },
      transaction,
    );
  }

  return { process };
}

export type AccountReconciliationService = ReturnType<typeof createAccountReconciliationService>;

export function createAccountReconciliationHandler({
  service,
}: {
  service: AccountReconciliationService;
}): JobHandler<ReconcileAccountPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();
    try {
      const result = await service.process(payload, context.signal);
      const fields = {
        merchantId: payload.merchantId,
        accountId: payload.accountId,
        reconciliationId: result.reconciliationId,
        status: result.status,
        replayed: result.replayed,
      };
      if (result.status === "reconciled") context.logger.info(fields, "Account reconciled");
      else context.logger.warn(fields, "Account reconciliation findings require review");
    } catch (error) {
      context.signal.throwIfAborted();
      const failure = describeReconciliationFailure(error);
      if (failure) {
        context.logger.warn(
          {
            merchantId: payload.merchantId,
            accountId: payload.accountId,
            code: failure.code,
            permanent: failure.permanent,
          },
          "Account reconciliation could not be recorded",
        );
        if (failure.permanent)
          throw new PermanentJobError("Account reconciliation requires review.", { cause: error });
      }
      throw error;
    }
  };
}
