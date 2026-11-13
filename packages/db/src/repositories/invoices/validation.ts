import type { Updateable } from "kysely";
import type { Database } from "../../client/types.js";
import {
  assertBillingAmount,
  assertBillingCiphertext,
  assertBillingMetadata,
  assertBillingPeriod,
  assertBillingQuantity,
  assertBillingText,
  billingUuid,
} from "../shared/billing.js";
import { assertValidDate } from "../shared/validation.js";
import type { InvoiceDraftFields, InvoiceItemInput, InvoiceStatus } from "./types.js";

export const MAX_INVOICE_ITEMS = 200;

export function assertInvoiceStatus(value: InvoiceStatus): void {
  if (!["draft", "open", "paid", "void", "uncollectible"].includes(value)) {
    throw new RangeError("Unknown invoice status");
  }
}

export function normalizeInvoiceDraftFields(
  input: InvoiceDraftFields,
): Updateable<Database["invoices"]> {
  const fields: Updateable<Database["invoices"]> = {};
  if (input.tax_calculation !== undefined) {
    if (input.tax_calculation !== "manual" && input.tax_calculation !== "rates") {
      throw new RangeError("Invoice tax calculation must be manual or rates");
    }
    fields.tax_calculation = input.tax_calculation;
  }
  if (input.default_tax_rate_id !== undefined) {
    fields.default_tax_rate_id =
      input.default_tax_rate_id === null ? null : billingUuid(input.default_tax_rate_id);
  }
  if (
    input.tax_minor !== undefined &&
    (input.tax_calculation === "rates" || input.default_tax_rate_id !== undefined)
  ) {
    throw new RangeError("Manual tax amounts cannot be combined with tax rate selections");
  }
  if (input.tax_calculation === "manual" && input.default_tax_rate_id !== undefined) {
    throw new RangeError("Tax rate selections require rate-based calculation");
  }
  if (input.number !== undefined) {
    if (input.number !== null) assertBillingText(input.number, "Invoice number", 64, true);
    fields.number = input.number;
  }
  if (input.billing_details_encrypted !== undefined) {
    if (input.billing_details_encrypted !== null)
      assertBillingCiphertext(input.billing_details_encrypted);
    fields.billing_details_encrypted = input.billing_details_encrypted;
  }
  for (const key of ["discount_minor", "tax_minor"] as const) {
    if (input[key] !== undefined) {
      assertBillingAmount(input[key], `Invoice ${key}`);
      fields[key] = input[key];
    }
  }
  if (input.period !== undefined) {
    if (input.period !== null) assertBillingPeriod(input.period.start, input.period.end);
    fields.period_start = input.period?.start ?? null;
    fields.period_end = input.period?.end ?? null;
  }
  if (input.due_at !== undefined) {
    if (input.due_at !== null) assertValidDate(input.due_at, "Invoice due date");
    fields.due_at = input.due_at;
  }
  if (input.metadata !== undefined) {
    assertBillingMetadata(input.metadata);
    fields.metadata = input.metadata;
  }
  return fields;
}

export function normalizeInvoiceItems(items: readonly InvoiceItemInput[]): InvoiceItemInput[] {
  if (!Array.isArray(items) || items.length > MAX_INVOICE_ITEMS)
    throw new RangeError(`Invoice supports up to ${MAX_INVOICE_ITEMS} line items`);
  return items.map((item) => {
    assertBillingText(item.description, "Invoice item description", 4000);
    assertBillingQuantity(item.quantity);
    const taxSelection =
      item.tax_rate_id === undefined
        ? {}
        : {
            tax_rate_id: item.tax_rate_id === null ? null : billingUuid(item.tax_rate_id),
          };
    if (item.price_id != null) {
      if (item.unit_amount_minor !== undefined)
        throw new RangeError("Priced invoice items derive their amount from the stored price");
      return {
        ...taxSelection,
        description: item.description,
        quantity: item.quantity,
        price_id: billingUuid(item.price_id),
      };
    }
    assertBillingAmount(item.unit_amount_minor, "Invoice unit amount");
    return {
      ...taxSelection,
      description: item.description,
      quantity: item.quantity,
      price_id: null,
      unit_amount_minor: item.unit_amount_minor,
    };
  });
}
