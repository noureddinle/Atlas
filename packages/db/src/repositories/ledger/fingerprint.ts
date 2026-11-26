import { createHash } from "node:crypto";
import type { AuditActor } from "../audit-logs/types.js";
import { serializeAuditActor } from "../audit-logs/validation.js";
import type { LedgerEntryInput, LedgerScope, PostLedgerTransactionInput } from "./types.js";
import {
  assertLedgerReason,
  assertLedgerType,
  ledgerIdempotencyKey,
  normalizeLedgerActor,
  normalizeLedgerEntries,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "./validation.js";

export interface PreparedLedgerPosting extends LedgerScope {
  type: PostLedgerTransactionInput["type"];
  idempotency_key: string;
  actor: AuditActor;
  created_by: string;
  description: string;
  payment_id: string | null;
  payout_id: string | null;
  refund_id: string | null;
  pot_transfer_id: string | null;
  reversal_of: string | null;
  request_id: string | undefined;
  entries: LedgerEntryInput[];
  request_hash: string;
}

export function ledgerEntrySignature(entries: readonly LedgerEntryInput[]): string {
  return JSON.stringify(
    normalizeLedgerEntries(entries).map((entry) => [
      entry.account_id,
      entry.currency,
      entry.direction,
      entry.amount_minor.toString(),
    ]),
  );
}

export function prepareLedgerPosting(
  input: PostLedgerTransactionInput,
  reversalOf: string | null = null,
): PreparedLedgerPosting {
  const scope = normalizeLedgerScope(input);
  assertLedgerType(input.type);
  assertLedgerReason(input.reason);

  const actor = normalizeLedgerActor(input.actor);
  const posting = {
    ...scope,
    type: input.type,
    idempotency_key: ledgerIdempotencyKey(scope, input.idempotency_key),
    actor,
    created_by: serializeAuditActor(actor),
    description: input.reason,
    payment_id: input.payment_id == null ? null : normalizeLedgerUuid(input.payment_id),
    payout_id: input.payout_id == null ? null : normalizeLedgerUuid(input.payout_id),
    refund_id: input.refund_id == null ? null : normalizeLedgerUuid(input.refund_id),
    pot_transfer_id:
      input.pot_transfer_id == null ? null : normalizeLedgerUuid(input.pot_transfer_id),
    reversal_of: reversalOf === null ? null : normalizeLedgerUuid(reversalOf),
    request_id: input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id),
    entries: normalizeLedgerEntries(input.entries),
  };

  if (
    (posting.type === "payment_captured" || posting.type === "payment_settled") &&
    posting.payment_id === null
  ) {
    throw new RangeError("Payment ledger events require a payment reference");
  }

  if (posting.type === "refund" && posting.refund_id === null) {
    throw new RangeError("Refund ledger events require a refund reference");
  }

  if (posting.type.startsWith("payout_") && posting.payout_id === null) {
    throw new RangeError("Payout ledger events require a payout reference");
  }

  if (posting.type === "pot_transfer" && posting.pot_transfer_id === null) {
    throw new RangeError("Pot transfer ledger events require a transfer reference");
  }

  if (posting.pot_transfer_id !== null) {
    if (
      posting.type !== "hold" &&
      posting.type !== "pot_transfer" &&
      posting.type !== "adjustment"
    ) {
      throw new RangeError("Pot transfer references require a hold, transfer, or adjustment");
    }

    if (
      posting.payment_id !== null ||
      posting.payout_id !== null ||
      posting.refund_id !== null
    ) {
      throw new RangeError("Pot transfer postings cannot reference payments, payouts, or refunds");
    }
  }

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        merchant_id: posting.merchant_id,
        idempotency_key: posting.idempotency_key,
        type: posting.type,
        created_by: posting.created_by,
        description: posting.description,
        payment_id: posting.payment_id,
        payout_id: posting.payout_id,
        refund_id: posting.refund_id,
        ...(posting.pot_transfer_id === null ? {} : { pot_transfer_id: posting.pot_transfer_id }),
        reversal_of: posting.reversal_of,
        entries: posting.entries.map((entry) => [
          entry.account_id,
          entry.currency,
          entry.direction,
          entry.amount_minor.toString(),
        ]),
      }),
    )
    .digest("hex");

  return { ...posting, request_hash: requestHash };
}