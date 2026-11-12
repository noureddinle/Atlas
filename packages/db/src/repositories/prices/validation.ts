import {
  assertBillingAmount,
  assertBillingMetadata,
  billingAuditContext,
  billingCurrency,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type { CreatePriceInput, ListPricesInput, PriceScope, PricingType } from "./types.js";

export function normalizePriceScope(input: PriceScope): PriceScope {
  return { ...billingScope(input), product_id: billingUuid(input.product_id) };
}

function assertPricingType(value: PricingType): void {
  if (value !== "one_time" && value !== "recurring") {
    throw new RangeError("Price type must be one_time or recurring");
  }
}

export function normalizeCreatePrice(input: CreatePriceInput) {
  const scope = normalizePriceScope(input);
  billingAuditContext(input);
  assertBillingAmount(input.unit_amount_minor, "Price unit amount");
  if (input.unit_amount_minor === 0n) throw new RangeError("Price unit amount must be positive");
  assertPricingType(input.pricing_type);

  if (input.pricing_type === "recurring") {
    if (!["day", "week", "month", "year"].includes(input.billing_interval)) {
      throw new RangeError("Recurring price requires a supported billing interval");
    }
    if (
      !Number.isInteger(input.interval_count) ||
      input.interval_count < 1 ||
      input.interval_count > 365
    ) {
      throw new RangeError("Recurring price interval count must be between 1 and 365");
    }
  } else if (input.billing_interval !== undefined || input.interval_count !== undefined) {
    throw new RangeError("One-time prices cannot contain recurring billing terms");
  }

  if (input.metadata !== undefined) assertBillingMetadata(input.metadata);

  return {
    ...scope,
    currency: billingCurrency(input.currency),
    unit_amount_minor: input.unit_amount_minor,
    plan_id: input.plan_id == null ? null : billingUuid(input.plan_id),
    pricing_type: input.pricing_type,
    billing_interval: input.pricing_type === "recurring" ? input.billing_interval : null,
    interval_count: input.pricing_type === "recurring" ? input.interval_count : null,
    metadata: input.metadata ?? {},
  };
}

export function normalizePriceListInput(input: ListPricesInput) {
  const scope = normalizePriceScope(input);
  if (input.active !== undefined && typeof input.active !== "boolean") {
    throw new RangeError("Price active filter must be a boolean");
  }
  if (input.pricing_type !== undefined) assertPricingType(input.pricing_type);

  return {
    ...scope,
    limit: pageLimit(input.limit, "Prices"),
    ...(input.active === undefined ? {} : { active: input.active }),
    ...(input.plan_id === undefined ? {} : { plan_id: billingUuid(input.plan_id) }),
    ...(input.pricing_type === undefined ? {} : { pricing_type: input.pricing_type }),
    ...(input.after_price_id === undefined
      ? {}
      : { after_price_id: billingUuid(input.after_price_id) }),
  };
}
