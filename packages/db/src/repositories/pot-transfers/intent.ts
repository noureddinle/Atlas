import { createHash } from "node:crypto";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { billingUuid } from "../shared/billing.js";
import type { RequestPotTransferInput } from "./types.js";
import {
  assertPotTransferAmount,
  normalizePotTransferDirection,
  normalizePotTransferScope,
  potTransferIdempotencyKey,
} from "./validation.js";

export function preparePotTransferIntent(input: RequestPotTransferInput) {
  const scope = normalizePotTransferScope(input);
  const amountMinor = input.amount_minor;
  assertPotTransferAmount(amountMinor);

  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);

  const intent = {
    ...scope,
    direction: normalizePotTransferDirection(input.direction),
    amount_minor: amountMinor,
    idempotency_key: potTransferIdempotencyKey(scope, input.idempotency_key),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        merchant_id: intent.merchant_id,
        pot_id: intent.pot_id,
        direction: intent.direction,
        amount_minor: intent.amount_minor.toString(),
      }),
    )
    .digest("hex");

  return { ...intent, request_hash: requestHash };
}