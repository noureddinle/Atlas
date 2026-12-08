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
  return `payout:${scope.merchant_id}:${key}`;
}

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
  if (input.release_earmarks !== undefined && typeof input.release_earmarks !== "boolean") {
    throw new RangeError("Payout earmark release flag must be a boolean");
  }
  const chatAction = input.chat_action;
  const intent = {
    ...scope,
    source_account_id: normalizeLedgerUuid(input.source_account_id),
    recipient_id: normalizeLedgerUuid(input.recipient_id),
    currency: input.currency,
    amount_minor: input.amount_minor,
    fee_minor: input.fee_minor,
    release_earmarks: input.release_earmarks === true,
    idempotency_key: payoutIdempotencyKey(scope, input.idempotency_key),
    actor: normalizeLedgerActor(input.actor),
    request_id: input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id),
    chat_action:
      chatAction === undefined
        ? undefined
        : {
            chat_run_id: normalizeLedgerUuid(chatAction.chat_run_id),
            action_index: chatAction.action_index,
          },
  };
  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        merchant_id: intent.merchant_id,
        wallet_id: intent.source_account_id,
        account_id: intent.recipient_id,
        currency: intent.currency,
        amount_minor: intent.amount_minor.toString(),
        fee_minor: intent.fee_minor.toString(),
        ...(intent.release_earmarks ? { release_earmarks: true } : {}),
        ...(intent.chat_action === undefined ? {} : { chat_action: intent.chat_action }),
      }),
    )
    .digest("hex");
  return { ...intent, request_hash: requestHash };
}
