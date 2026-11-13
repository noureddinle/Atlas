import {
  CreateTaxRateBodySchema,
  UpdateTaxRateBodySchema,
} from "@software/contract";
import {
  billingAuditContext,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type {
  CreateTaxRateInput,
  ListTaxRatesInput,
  TaxRateTarget,
  UpdateTaxRateInput,
} from "./types.js";

export function normalizeTaxRateTarget(
  input: TaxRateTarget,
): TaxRateTarget {
  return {
    ...billingScope(input),
    tax_rate_id: billingUuid(input.tax_rate_id),
  };
}

export function normalizeCreateTaxRate(input: CreateTaxRateInput) {
  const scope = billingScope(input);
  billingAuditContext(input);

  const parsed = CreateTaxRateBodySchema.safeParse({
    displayName: input.display_name,
    description: input.description,
    percentage: input.percentage,
    inclusive: input.inclusive,
    country: input.country,
  });

  if (!parsed.success) {
    throw new RangeError("Invalid tax rate definition");
  }

  const value = parsed.data;

  return {
    ...scope,
    display_name: value.displayName.trim(),
    description: value.description ?? null,
    percentage: value.percentage,
    inclusive: value.inclusive,
    country: value.country ?? "MA",
  };
}

export function normalizeTaxRateChanges(
  input: UpdateTaxRateInput,
): Pick<UpdateTaxRateInput, "display_name" | "description" | "active"> {
  billingAuditContext(input);

  const parsed = UpdateTaxRateBodySchema.safeParse({
    displayName: input.display_name,
    description: input.description,
    active: input.active,
  });

  if (!parsed.success) {
    throw new RangeError(
      "Provide a valid tax rate name, description or active status",
    );
  }

  const value = parsed.data;

  return {
    ...(value.displayName === undefined
      ? {}
      : { display_name: value.displayName.trim() }),
    ...(value.description === undefined
      ? {}
      : { description: value.description }),
    ...(value.active === undefined
      ? {}
      : { active: value.active }),
  };
}

export function normalizeTaxRateListInput(input: ListTaxRatesInput) {
  const scope = billingScope(input);

  if (input.active !== undefined && typeof input.active !== "boolean") {
    throw new RangeError("Tax rate active filter must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Tax rates"),
    ...(input.active === undefined ? {} : { active: input.active }),
    ...(input.after_tax_rate_id === undefined
      ? {}
      : { after_tax_rate_id: billingUuid(input.after_tax_rate_id) }),
  };
}