import { EarmarkNameSchema } from "@atlas/contract";
import {
  assertBillingAmount,
  billingAuditContext,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type {
  CreateEarmarkInput,
  EarmarkScope,
  EarmarkTarget,
  EarmarkWalletTarget,
  ListEarmarksInput,
  UpdateEarmarkInput,
} from "./types.js";

export function normalizeEarmarkScope(input: EarmarkScope): EarmarkScope {
  return billingScope(input);
}

export function normalizeEarmarkTarget(input: EarmarkTarget): EarmarkTarget {
  return {
    ...normalizeEarmarkScope(input),
    earmark_id: billingUuid(input.earmark_id),
  };
}

export function normalizeEarmarkWalletTarget(
  input: EarmarkWalletTarget,
): EarmarkWalletTarget {
  return {
    ...normalizeEarmarkScope(input),
    wallet_id: billingUuid(input.wallet_id),
  };
}

function normalizeEarmarkName(value: string): string {
  const parsed = EarmarkNameSchema.safeParse(value);

  if (!parsed.success) {
    throw new RangeError(
      "Earmark name must contain 1-200 characters without controls",
    );
  }

  return parsed.data.trim();
}

function normalizeTargetAmount(value: bigint | null): bigint | null {
  if (value === null) return null;

  assertBillingAmount(value, "Earmark target");

  if (value === 0n) {
    throw new RangeError("Earmark target must be positive or null");
  }

  return value;
}

export function normalizeCreateEarmark(input: CreateEarmarkInput) {
  const target = normalizeEarmarkWalletTarget(input);
  billingAuditContext(input);
  assertBillingAmount(input.amount_minor, "Earmark amount");

  return {
    ...target,
    name: normalizeEarmarkName(input.name),
    amount_minor: input.amount_minor,
    target_amount_minor: normalizeTargetAmount(
      input.target_amount_minor ?? null,
    ),
  };
}

export function normalizeEarmarkChanges(
  input: UpdateEarmarkInput,
): Pick<UpdateEarmarkInput, "name" | "amount_minor" | "target_amount_minor"> {
  billingAuditContext(input);

  const changes: Pick<
    UpdateEarmarkInput,
    "name" | "amount_minor" | "target_amount_minor"
  > = {};

  if (input.name !== undefined) {
    changes.name = normalizeEarmarkName(input.name);
  }

  if (input.amount_minor !== undefined) {
    assertBillingAmount(input.amount_minor, "Earmark amount");
    changes.amount_minor = input.amount_minor;
  }

  if (input.target_amount_minor !== undefined) {
    changes.target_amount_minor = normalizeTargetAmount(
      input.target_amount_minor,
    );
  }

  if (Object.keys(changes).length === 0) {
    throw new RangeError("Provide at least one earmark field");
  }

  return changes;
}

export function normalizeEarmarkListInput(input: ListEarmarksInput) {
  const scope = normalizeEarmarkScope(input);

  if (input.archived !== undefined && typeof input.archived !== "boolean") {
    throw new RangeError("Earmark archived filter must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Earmarks"),
    ...(input.archived === undefined ? {} : { archived: input.archived }),
    ...(input.wallet_id === undefined
      ? {}
      : { wallet_id: billingUuid(input.wallet_id) }),
    ...(input.after_earmark_id === undefined
      ? {}
      : { after_earmark_id: billingUuid(input.after_earmark_id) }),
  };
}