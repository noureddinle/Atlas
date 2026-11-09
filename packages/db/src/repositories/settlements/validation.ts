import { createHash } from "node:crypto";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { RecordConfirmedSettlementInput, SettlementProviderReference } from "./types.js";

function reference(value: string): string {
  if (typeof value !== "string" || !/^[!-~]{1,255}$/.test(value))
    throw new RangeError(
      "Settlement references must contain 1-255 printable non-space ASCII characters",
    );
  return value;
}
function dateOnly(value: string): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000") ||
    !Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  )
    throw new RangeError("Settlement period must contain valid YYYY-MM-DD dates");
  return value;
}
export function prepareSettlementReference(input: SettlementProviderReference) {
  assertPaymentProviderId(input.payment_provider_id);
  return {
    ...normalizeLedgerScope(input),
    payment_provider_id: input.payment_provider_id,
    provider_reference: reference(input.provider_reference),
  };
}
export function prepareConfirmedSettlement(input: RecordConfirmedSettlementInput) {
  const scope = prepareSettlementReference(input);
  if (input.currency !== "MAD")
    throw new RangeError("Confirmed settlements currently support MAD only");
  if (!(input.settled_at instanceof Date) || !Number.isFinite(input.settled_at.getTime()))
    throw new RangeError("Settlement confirmation must include a valid paymentProvider timestamp");
  if (
    input.confirmation_source !== "provider_report" &&
    input.confirmation_source !== "reconciliation"
  )
    throw new RangeError("Settlement must come from a normalized confirmed paymentProvider source");
  const start = dateOnly(input.period_start);
  const end = dateOnly(input.period_end);
  if (start > end) throw new RangeError("Settlement period end precedes its start");
  if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 50)
    throw new RangeError("Settlement requires 1-50 full payment lines");
  const lines = input.lines
    .map((line) => {
      if (
        typeof line.amount_minor !== "bigint" ||
        line.amount_minor <= 0n ||
        line.amount_minor > MAX_LEDGER_AMOUNT ||
        typeof line.fee_minor !== "bigint" ||
        line.fee_minor < 0n ||
        line.fee_minor >= line.amount_minor
      )
        throw new RangeError(
          "Settlement line must have positive BIGINT gross/net and a nonnegative fee",
        );
      return {
        payment_id: normalizeLedgerUuid(line.payment_id),
        provider_transaction_reference: reference(line.provider_transaction_reference),
        amount_minor: line.amount_minor,
        fee_minor: line.fee_minor,
      };
    })
    .sort((a, b) => (a.payment_id < b.payment_id ? -1 : a.payment_id > b.payment_id ? 1 : 0));
  if (new Set(lines.map((line) => line.payment_id)).size !== lines.length)
    throw new RangeError("Settlement payment lines must be unique");
  const gross = lines.reduce((sum, line) => sum + line.amount_minor, 0n);
  const fees = lines.reduce((sum, line) => sum + line.fee_minor, 0n);
  if (
    gross > MAX_LEDGER_AMOUNT ||
    typeof input.gross_minor !== "bigint" ||
    typeof input.fees_minor !== "bigint" ||
    typeof input.net_minor !== "bigint" ||
    input.gross_minor !== gross ||
    input.fees_minor !== fees ||
    input.net_minor !== gross - fees
  )
    throw new RangeError(
      "PaymentProvider settlement totals must exactly match its full payment lines within BIGINT",
    );
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const intent = {
    ...scope,
    period_start: start,
    period_end: end,
    settled_at: new Date(input.settled_at.getTime()),
    confirmation_source: input.confirmation_source,
    currency: input.currency,
    gross_minor: gross,
    fees_minor: fees,
    net_minor: gross - fees,
    lines,
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        // Version 1 fingerprints keep their original field names and order.
        merchant_id: scope.merchant_id,
        mode: scope.mode,
        acquirer_id: scope.payment_provider_id,
        provider_reference: scope.provider_reference,
        period_start: start,
        period_end: end,
        settled_at: intent.settled_at.toISOString(),
        currency: intent.currency,
        gross_minor: gross.toString(),
        fees_minor: fees.toString(),
        net_minor: intent.net_minor.toString(),
        lines: lines.map((line) => [
          line.payment_id,
          line.provider_transaction_reference,
          line.amount_minor.toString(),
          line.fee_minor.toString(),
        ]),
      }),
    )
    .digest("hex");
  return { ...intent, request_hash: requestHash };
}
