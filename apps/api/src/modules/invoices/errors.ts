import { InvoiceError } from "@software/db";
import { AppError } from "@software/shared";

export function throwInvoiceError(error: unknown): never {
  if (error instanceof InvoiceError) {
    switch (error.code) {
      case "merchant_not_found":
        throw new AppError("not_found", "Merchant not found.");

      case "invoice_not_found":
        throw new AppError("not_found", "Invoice not found.");

      case "merchant_not_eligible":
        throw new AppError(
          "forbidden",
          "Merchant cannot create or issue invoices in this mode.",
        );

      case "invalid_due_date":
      case "invalid_totals":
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
        throw new AppError("conflict", error.message);
    }
  }

  throw error;
} 