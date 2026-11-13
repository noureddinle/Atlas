import type { CreateSubscriptionBody, UpdateSubscriptionBody } from "@software/contract";
import type { UpdateSubscriptionInput } from "@software/db";
import { AppError } from "@software/shared";

export function assertSubscriptionTaxAvailable(
  input: Pick<CreateSubscriptionBody, "taxCalculation" | "defaultTaxRateId">,
): void {
  if (input.taxCalculation === "rates" || input.defaultTaxRateId !== undefined) {
    throw new AppError("service_unavailable", "Subscription tax settings are not available yet.");
  }
}

export function toSubscriptionUpdateFields(
  input: UpdateSubscriptionBody,
): Pick<UpdateSubscriptionInput, "metadata"> {
  assertSubscriptionTaxAvailable(input);
  if (input.metadata === undefined) {
    throw new AppError("validation_error", "Provide subscription metadata.");
  }
  // Omission must never be converted to {}, which would erase stored metadata.
  return { metadata: input.metadata };
}
