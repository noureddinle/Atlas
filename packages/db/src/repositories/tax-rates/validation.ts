import {
  TaxRateCountrySchema,
  TaxRateDescriptionSchema,
  TaxRateDisplayNameSchema,
  TaxRatePercentageSchema,
} from "@atlas/contract";
import { billingAuditContext, billingScope, billingUuid } from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type {
  CreateTaxRateInput,
  ListTaxRatesInput,
  TaxRateTarget,
  UpdateTaxRateInput,
} from "./types.js";

/** Structural view of a contract field schema; persistence validates values, not request bodies. */
interface FieldSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

function parseField<T>(schema: FieldSchema<T>, value: unknown, message: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new RangeError(message);
  return parsed.data;
}

export function normalizeTaxRateTarget(input: TaxRateTarget): TaxRateTarget {
  return {
    ...billingScope(input),
    tax_rate_id: billingUuid(input.tax_rate_id),
  };
}

export function normalizeCreateTaxRate(input: CreateTaxRateInput) {
  const scope = billingScope(input);
  billingAuditContext(input);

  const invalid = "Invalid tax rate definition";

  if (typeof input.inclusive !== "boolean") {
    throw new RangeError(invalid);
  }

  return {
    ...scope,
    display_name: parseField(TaxRateDisplayNameSchema, input.display_name, invalid).trim(),
    description:
      input.description === undefined || input.description === null
        ? null
        : parseField(TaxRateDescriptionSchema, input.description, invalid),
    percentage: parseField(TaxRatePercentageSchema, input.percentage, invalid),
    inclusive: input.inclusive,
    country:
      input.country === undefined ? "MA" : parseField(TaxRateCountrySchema, input.country, invalid),
  };
}

export function normalizeTaxRateChanges(
  input: UpdateTaxRateInput,
): Pick<UpdateTaxRateInput, "display_name" | "description" | "active"> {
  billingAuditContext(input);

  const invalid = "Provide a valid tax rate name, description or active status";
  const { display_name, description, active } = input;

  if (
    (display_name === undefined && description === undefined && active === undefined) ||
    (active !== undefined && typeof active !== "boolean")
  ) {
    throw new RangeError(invalid);
  }

  return {
    ...(display_name === undefined
      ? {}
      : { display_name: parseField(TaxRateDisplayNameSchema, display_name, invalid).trim() }),
    ...(description === undefined
      ? {}
      : {
          description:
            description === null
              ? null
              : parseField(TaxRateDescriptionSchema, description, invalid),
        }),
    ...(active === undefined ? {} : { active }),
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
