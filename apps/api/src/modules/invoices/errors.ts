import { InvoiceError } from "@software/db";
import { AppError } from "@software/shared";

export function throwInvoiceError(error: unknown): never {
  if (error instanceof RangeError) {
    throw new AppError("validation_error", error.message);
  }
  if (error instanceof InvoiceError) {
    switch (error.code) {
      case "merchant_not_found":
        throw new AppError("not_found", "Merchant not found.");

      case "invoice_not_found":
        throw new AppError("not_found", "Invoice not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot create or issue invoices in this mode.");

      case "invalid_due_date":
      case "invalid_totals":
      case "invalid_tax_configuration":
        throw new AppError("validation_error", error.message);

      case "customer_not_eligible":
      case "price_not_eligible":
      case "invoice_conflict":
      case "invoice_not_draft":
      case "invoice_not_issuable":
      case "invoice_not_voidable":
      case "invoice_not_collectible":
      case "subscription_not_billable":
      case "subscription_terms_mismatch":
      case "payment_not_eligible":
      case "payment_conflict":
      case "collection_balance_changed":
      case "invoice_not_payable":
      case "payment_in_progress":
      case "tax_rate_not_eligible":
      case "vat_status_unknown":
      case "vat_not_registered":
      case "billing_snapshot_mismatch":
        throw new AppError("conflict", error.message);
    }
  }

  throw error;
}
