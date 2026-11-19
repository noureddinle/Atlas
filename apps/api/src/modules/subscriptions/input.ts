import type { UpdateSubscriptionBody } from "@atlas/contract";
import type { UpdateSubscriptionInput } from "@atlas/db";
import { toTaxConfigurationInput } from "../tax-rates/index.js";

export function toSubscriptionUpdateFields(
  input: UpdateSubscriptionBody,
): Pick<UpdateSubscriptionInput, "metadata" | "tax_calculation" | "default_tax_rate_id"> {
  return {
    ...toTaxConfigurationInput(input),
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
  };
}
