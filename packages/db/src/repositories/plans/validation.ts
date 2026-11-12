import { assertJsonObject, pageLimit } from "../shared/validation.js";
import type { ListPlansInput, PlanScope, PlanWriteFields } from "./types.js";

const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const CONTROL_PATTERN = /\p{Cc}/u;
const MAX_METADATA_BYTES = 16 * 1024;

export function normalizePlanUuid(value: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new RangeError("Plan identifiers must be UUIDs");
  }

  return value.toLowerCase();
}

export function normalizePlanScope(input: PlanScope): PlanScope {
  if (input.mode !== "test" && input.mode !== "live") {
    throw new RangeError("Plan mode must be test or live");
  }

  return {
    merchant_id: normalizePlanUuid(input.merchant_id),
    product_id: normalizePlanUuid(input.product_id),
    mode: input.mode,
  };
}

export function normalizePlanName(value: string): string {
  if (typeof value !== "string" || CONTROL_PATTERN.test(value)) {
    throw new RangeError("Plan name must contain 1-200 characters without controls");
  }

  const name = value.trim();

  if (name.length === 0 || [...name].length > 200) {
    throw new RangeError("Plan name must contain 1-200 characters without controls");
  }

  return name;
}

export function normalizePlanWriteFields(input: PlanWriteFields): PlanWriteFields {
  const fields: PlanWriteFields = {};

  if (input.name !== undefined) {
    fields.name = normalizePlanName(input.name);
  }

  if (input.description !== undefined) {
    const value = input.description;

    if (
      value !== null &&
      (typeof value !== "string" ||
        value.length === 0 ||
        [...value].length > 4000 ||
        value.includes("\0"))
    ) {
      throw new RangeError("Plan description must contain 1-4000 characters without NUL");
    }

    fields.description = value;
  }

  if (input.metadata !== undefined) {
    assertJsonObject(input.metadata, "Plan metadata", MAX_METADATA_BYTES);
    fields.metadata = input.metadata;
  }

  return fields;
}

export function normalizePlanListInput(input: ListPlansInput) {
  const scope = normalizePlanScope(input);

  if (input.active !== undefined && typeof input.active !== "boolean") {
    throw new RangeError("Plan active filter must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Product plans"),
    ...(input.active === undefined ? {} : { active: input.active }),
    ...(input.after_plan_id === undefined
      ? {}
      : {
          after_plan_id: normalizePlanUuid(input.after_plan_id),
        }),
  };
}
