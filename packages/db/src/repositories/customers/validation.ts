import { pageLimit } from "../shared/validation.js";
import type { CustomerScope, ListCustomersInput } from "./types.js";

const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const INDEX_PATTERN = /^[a-z0-9]{1,8}_[A-Za-z0-9_-]{43}$/;

export function normalizeCustomerUuid(value: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new RangeError("Customer identifiers must be UUIDs");
  }

  return value.toLowerCase();
}

export function normalizeCustomerScope(
  input: CustomerScope,
): CustomerScope {
  if (input.mode !== "test" && input.mode !== "live") {
    throw new RangeError("Customer mode must be test or live");
  }

  return {
    merchant_id: normalizeCustomerUuid(input.merchant_id),
    mode: input.mode,
  };
}

export function assertCustomerIndex(value: string): void {
  if (typeof value !== "string" || !INDEX_PATTERN.test(value)) {
    throw new RangeError(
      "Customer lookup requires a versioned blind index",
    );
  }
}

export function normalizeCustomerListInput(input: ListCustomersInput) {
  const scope = normalizeCustomerScope(input);

  if (
    input.include_anonymized !== undefined &&
    typeof input.include_anonymized !== "boolean"
  ) {
    throw new RangeError("include_anonymized must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Customers"),
    include_anonymized: input.include_anonymized ?? false,
    ...(input.after_customer_id === undefined
      ? {}
      : {
          after_customer_id: normalizeCustomerUuid(
            input.after_customer_id,
          ),
        }),
  };
}