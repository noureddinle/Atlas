import { createHash } from "node:crypto";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import type { CancelRefundInput, RefundScope, RequestRefundInput } from "./types.js";
export function refundIdempotencyKey(scope: RefundScope, key: string): string {
  if (typeof key !== "string" || !/^[!-~]{1,255}$/.test(key))
    throw new RangeError(
      "Refund idempotency key must contain 1-255 printable non-space ASCII characters",
    );
  return `refund:${scope.merchant_id}:${key}`;
}
export function prepareRefundCancellation(input: CancelRefundInput) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  return {
    ...normalizeLedgerScope(input),
    refund_id: normalizeLedgerUuid(input.refund_id),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}
export function prepareRefundIntent(input: RequestRefundInput) {
  const scope = normalizeLedgerScope(input);
  if (input.currency !== "MAD") throw new RangeError("Refund requests currently support MAD only");
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Refund principal must be positive BIGINT centimes");
  if (!["requested_by_customer", "duplicate", "fraudulent"].includes(input.reason_code))
    throw new RangeError("Unknown normalized refund reason code");
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  const chatAction = input.chat_action;
  const intent = {
    ...scope,
    payment_id: normalizeLedgerUuid(input.payment_id),
    amount_minor: input.amount_minor,
    currency: input.currency,
    reason_code: input.reason_code,
    idempotency_key: refundIdempotencyKey(scope, input.idempotency_key),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
    ...(chatAction === undefined
      ? {}
      : {
          chat_action: {
            chat_run_id: normalizeLedgerUuid(chatAction.chat_run_id),
            action_index: chatAction.action_index,
          },
        }),
  };
  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        merchant_id: scope.merchant_id,
        payment_id: intent.payment_id,
        amount_minor: intent.amount_minor.toString(),
        currency: intent.currency,
        reason_code: intent.reason_code,
        ...(intent.chat_action === undefined ? {} : { chat_action: intent.chat_action }),
      }),
    )
    .digest("hex");
  return { ...intent, request_hash: requestHash };
}
