import { createHash } from "node:crypto";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import type { PayoutScope, RequestPayoutInput } from "./types.js";

export function payoutIdempotencyKey(scope: PayoutScope, key: string): string {
  if (typeof key !== "string" || !/^[!-~]{1,255}$/.test(key)) {
    throw new RangeError(
      "Payout idempotency key must contain 1-255 printable non-space ASCII characters",
    );
  }
  return `payout:${scope.merchant_id}:${scope.mode}:${key}`;
}

// Fee is charged in addition to the amount received by the bank. Fee quoting,
// authorization and user confirmation happen in the business service.
export function preparePayoutIntent(input: RequestPayoutInput) {
  const scope = normalizeLedgerScope(input);
  if (input.currency !== "MAD") throw new RangeError("Payout requests currently support MAD only");
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    typeof input.fee_minor !== "bigint" ||
    input.fee_minor < 0n ||
    input.amount_minor + input.fee_minor > MAX_LEDGER_AMOUNT
  ) {
    throw new RangeError("Payout amount and fee must be valid BIGINT centimes");
  }
  const intent = {
    ...scope,
    wallet_id: normalizeLedgerUuid(input.wallet_id),
    account_id: normalizeLedgerUuid(input.account_id),
    currency: input.currency,
    amount_minor: input.amount_minor,
    fee_minor: input.fee_minor,
    idempotency_key: payoutIdempotencyKey(scope, input.idempotency_key),
    actor: normalizeLedgerActor(input.actor),
    request_id: input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id),
  };
  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        merchant_id: intent.merchant_id,
        mode: intent.mode,
        wallet_id: intent.wallet_id,
        // This serialized key is part of previously persisted request hashes.
        bank_account_id: intent.account_id,
        currency: intent.currency,
        amount_minor: intent.amount_minor.toString(),
        fee_minor: intent.fee_minor.toString(),
      }),
    )
    .digest("hex");
  return { ...intent, request_hash: requestHash };
}
