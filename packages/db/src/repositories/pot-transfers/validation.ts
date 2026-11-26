import {
  PotTransferDirectionSchema,
  PotTransferStatusSchema,
} from "@atlas/contract";
import type { PotTarget } from "../pots/types.js";
import {
  assertBillingAmount,
  type BillingScope,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { assertPrintableKey, pageLimit } from "../shared/validation.js";
import type {
  ListPotTransfersInput,
  PotTransfer,
  PotTransferTarget,
} from "./types.js";

export function normalizePotTransferScope(input: PotTarget): PotTarget {
  return {
    ...billingScope(input),
    pot_id: billingUuid(input.pot_id),
  };
}

export function normalizePotTransferTarget(
  input: PotTransferTarget,
): PotTransferTarget {
  return {
    ...normalizePotTransferScope(input),
    pot_transfer_id: billingUuid(input.pot_transfer_id),
  };
}

export function assertPotTransferAmount(value: bigint): void {
  assertBillingAmount(value, "Pot transfer amount");

  if (value === 0n) {
    throw new RangeError("Pot transfer amount must be positive");
  }
}

export function normalizePotTransferDirection(
  value: PotTransfer["direction"],
): PotTransfer["direction"] {
  const parsed = PotTransferDirectionSchema.safeParse(value);

  if (!parsed.success) {
    throw new RangeError("Unknown pot transfer direction");
  }

  return parsed.data;
}

export function potTransferIdempotencyKey(
  scope: BillingScope,
  key: string,
): string {
  assertPrintableKey(key, "Pot transfer idempotency key");

  return `pot_transfer:${billingUuid(scope.merchant_id)}:${key}`;
}

export function normalizePotTransferListInput(input: ListPotTransfersInput) {
  const scope = normalizePotTransferScope(input);
  const status = input.status;

  if (
    status !== undefined &&
    !PotTransferStatusSchema.safeParse(status).success
  ) {
    throw new RangeError("Unknown pot transfer status");
  }

  const direction =
    input.direction === undefined
      ? undefined
      : normalizePotTransferDirection(input.direction);

  return {
    ...scope,
    limit: pageLimit(input.limit, "Pot transfers"),
    ...(status === undefined ? {} : { status }),
    ...(direction === undefined ? {} : { direction }),
    ...(input.after_pot_transfer_id === undefined
      ? {}
      : {
          after_pot_transfer_id: billingUuid(input.after_pot_transfer_id),
        }),
  };
}