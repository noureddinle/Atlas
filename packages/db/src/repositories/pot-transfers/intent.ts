import { createHash } from "node:crypto";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import type { RequestPotTransferInput } from "./types.js";
import { assertPotTransferAmount, potTransferIdempotencyKey } from "./validation.js";

export function preparePotTransferIntent(input: RequestPotTransferInput) {
  const scope = billingScope(input);
  const amountMinor = input.amount_minor;
  assertPotTransferAmount(amountMinor);

  const sourceAccountId = billingUuid(input.source_account_id);
  const destinationAccountId = billingUuid(input.destination_account_id);

  if (sourceAccountId === destinationAccountId) {
    throw new RangeError("Transfer source and destination must differ");
  }

  const sourceEarmarkId =
    input.source_earmark_id == null ? null : billingUuid(input.source_earmark_id);

  const requestId = input.request_id === undefined ? undefined : billingUuid(input.request_id);

  const intent = {
    ...scope,
    source_account_id: sourceAccountId,
    destination_account_id: destinationAccountId,
    amount_minor: amountMinor,
    source_earmark_id: sourceEarmarkId,
    idempotency_key: potTransferIdempotencyKey(scope, input.idempotency_key),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        merchant_id: intent.merchant_id,
        source_account_id: intent.source_account_id,
        destination_account_id: intent.destination_account_id,
        amount_minor: intent.amount_minor.toString(),
        ...(intent.source_earmark_id === null
          ? {}
          : { source_earmark_id: intent.source_earmark_id }),
      }),
    )
    .digest("hex");

  return { ...intent, request_hash: requestHash };
}
