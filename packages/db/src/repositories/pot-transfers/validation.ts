import { TransferStatusSchema } from "@atlas/contract";
import {
  assertBillingAmount,
  type BillingScope,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { assertPrintableKey, pageLimit } from "../shared/validation.js";
import type { ListPotTransfersInput, PotTransferTarget } from "./types.js";

export function normalizePotTransferTarget(input: PotTransferTarget): PotTransferTarget {
  return {
    ...billingScope(input),
    pot_transfer_id: billingUuid(input.pot_transfer_id),
  };
}

export function assertPotTransferAmount(value: bigint): void {
  assertBillingAmount(value, "Pot transfer amount");

  if (value === 0n) {
    throw new RangeError("Pot transfer amount must be positive");
  }
}

export function potTransferIdempotencyKey(scope: BillingScope, key: string): string {
  assertPrintableKey(key, "Pot transfer idempotency key");

  return `pot_transfer:${billingUuid(scope.merchant_id)}:${key}`;
}

export function normalizePotTransferListInput(input: ListPotTransfersInput) {
  const scope = billingScope(input);
  const status = input.status;

  if (status !== undefined && !TransferStatusSchema.safeParse(status).success) {
    throw new RangeError("Unknown pot transfer status");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Pot transfers"),
    ...(status === undefined ? {} : { status }),
    ...(input.account_id === undefined ? {} : { account_id: billingUuid(input.account_id) }),
    ...(input.after_pot_transfer_id === undefined
      ? {}
      : {
          after_pot_transfer_id: billingUuid(input.after_pot_transfer_id),
        }),
  };
}
