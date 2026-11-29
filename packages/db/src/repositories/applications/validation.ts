import { assertBillingAmount, billingScope, billingUuid } from "../shared/billing.js";
import type { AccountApplicationDetails, AccountApplicationTarget } from "./types.js";

function assertText(value: string, label: string, max: number): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > max ||
    !/[^\s]/u.test(value) ||
    /\p{Cc}/u.test(value)
  ) {
    throw new RangeError(`${label} must contain 1-${max} characters without controls`);
  }
  return value;
}

export function normalizeApplicationTarget(
  input: AccountApplicationTarget,
): AccountApplicationTarget {
  return { ...billingScope(input), application_id: billingUuid(input.application_id) };
}

export function normalizeApplicationDetails(
  input: Partial<AccountApplicationDetails>,
): Partial<AccountApplicationDetails> {
  const details: Partial<AccountApplicationDetails> = {};

  if (input.activity !== undefined) details.activity = assertText(input.activity, "Activity", 200);
  if (input.address_line !== undefined)
    details.address_line = assertText(input.address_line, "Address", 300);
  if (input.city !== undefined) details.city = assertText(input.city, "City", 100);
  if (input.expected_monthly_volume_minor !== undefined) {
    assertBillingAmount(input.expected_monthly_volume_minor, "Expected monthly volume");
    if (input.expected_monthly_volume_minor === 0n) {
      throw new RangeError("Expected monthly volume must be positive");
    }
    details.expected_monthly_volume_minor = input.expected_monthly_volume_minor;
  }

  return details;
}

export function applicationProviderIdempotencyKey(applicationId: string): string {
  return `software:account-application:${applicationId}`;
}
