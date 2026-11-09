import { createHash } from "node:crypto";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { ReconciliationScope, RecordReconciliationInput } from "./types.js";
export function normalizeReconciliationScope(input: ReconciliationScope): ReconciliationScope {
  assertPaymentProviderId(input.payment_provider_id);
  if (input.mode !== "test" && input.mode !== "live")
    throw new RangeError("Unknown reconciliation mode");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Reconciliation currency must contain three uppercase letters");
  return {
    payment_provider_id: input.payment_provider_id,
    mode: input.mode,
    currency: input.currency,
  };
}
export function normalizeReconciliationReference(value: string): string {
  if (typeof value !== "string" || !/^[!-~]{1,255}$/.test(value))
    throw new RangeError(
      "Reconciliation references must contain 1-255 printable non-space ASCII characters",
    );
  return value;
}
export function prepareReconciliation(input: RecordReconciliationInput) {
  const scope = normalizeReconciliationScope(input);
  if (!(input.statement_as_of instanceof Date) || !Number.isFinite(input.statement_as_of.getTime()))
    throw new RangeError("Statement cutoff must be a valid Date");
  if (
    typeof input.provider_reported_minor !== "bigint" ||
    input.provider_reported_minor < 0n ||
    input.provider_reported_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Payment provider balance must be nonnegative BIGINT minor units");
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const intent = {
    ...scope,
    run_key: normalizeReconciliationReference(input.run_key),
    statement_reference: normalizeReconciliationReference(input.statement_reference),
    statement_as_of: new Date(input.statement_as_of.getTime()),
    provider_reported_minor: input.provider_reported_minor,
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        // Version 1 fingerprints keep their original field names and order.
        partner_id: scope.payment_provider_id,
        mode: scope.mode,
        currency: scope.currency,
        statement_reference: intent.statement_reference,
        statement_as_of: intent.statement_as_of.toISOString(),
        partner_reported_minor: intent.provider_reported_minor.toString(),
      }),
    )
    .digest("hex");
  return { ...intent, request_hash: hash };
}
