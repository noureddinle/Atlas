import { PotNameSchema, PotStatusSchema } from "@atlas/contract";
import {
  assertBillingAmount,
  billingAuditContext,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type {
  CreatePotInput,
  ListPotsInput,
  PotScope,
  PotTarget,
  PotWalletTarget,
  UpdatePotInput,
} from "./types.js";

export function normalizePotScope(input: PotScope): PotScope {
  return billingScope(input);
}

export function normalizePotTarget(input: PotTarget): PotTarget {
  return {
    ...normalizePotScope(input),
    pot_id: billingUuid(input.pot_id),
  };
}

export function normalizePotWalletTarget(
  input: PotWalletTarget,
): PotWalletTarget {
  return {
    ...normalizePotScope(input),
    wallet_id: billingUuid(input.wallet_id),
  };
}

function normalizePotName(value: string): string {
  const parsed = PotNameSchema.safeParse(value);

  if (!parsed.success) {
    throw new RangeError(
      "Pot name must contain 1-200 characters without controls",
    );
  }

  return parsed.data.trim();
}

function normalizeTargetAmount(value: bigint | null): bigint | null {
  if (value === null) return null;

  assertBillingAmount(value, "Pot target");

  if (value === 0n) {
    throw new RangeError("Pot target must be positive or null");
  }

  return value;
}

export function normalizeCreatePot(input: CreatePotInput) {
  const target = normalizePotWalletTarget(input);
  billingAuditContext(input);

  return {
    ...target,
    name: normalizePotName(input.name),
    target_amount_minor: normalizeTargetAmount(
      input.target_amount_minor ?? null,
    ),
  };
}

export function normalizePotChanges(
  input: UpdatePotInput,
): Pick<UpdatePotInput, "name" | "target_amount_minor"> {
  billingAuditContext(input);

  const changes: Pick<
    UpdatePotInput,
    "name" | "target_amount_minor"
  > = {};

  if (input.name !== undefined) {
    changes.name = normalizePotName(input.name);
  }

  if (input.target_amount_minor !== undefined) {
    changes.target_amount_minor = normalizeTargetAmount(
      input.target_amount_minor,
    );
  }

  if (Object.keys(changes).length === 0) {
    throw new RangeError("Provide at least one pot field");
  }

  return changes;
}

export function normalizePotListInput(input: ListPotsInput) {
  const scope = normalizePotScope(input);

  if (
    input.status !== undefined &&
    !PotStatusSchema.safeParse(input.status).success
  ) {
    throw new RangeError("Unknown pot status");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Pots"),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.wallet_id === undefined
      ? {}
      : { wallet_id: billingUuid(input.wallet_id) }),
    ...(input.after_pot_id === undefined
      ? {}
      : { after_pot_id: billingUuid(input.after_pot_id) }),
  };
}