import {
  CheckoutSessionError,
  CustomerError,
  InvoiceError,
  PaymentError,
  PaymentIdempotencyConflictError,
  SubscriptionError,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { throwTaxRateError } from "../tax-rates/index.js";

export function throwCheckoutError(error: unknown): never {
  if (error instanceof SubscriptionError) {
    switch (error.code) {
      case "merchant_not_found":
        throw new AppError("not_found", "Merchant not found.");

      case "subscription_not_found":
        throw new AppError("not_found", "Subscription not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot create subscriptions.");

      case "customer_not_eligible":
        throw new AppError("conflict", "Customer is unavailable for this checkout.");

      case "price_not_eligible":
        throw new AppError("conflict", "Selected recurring price is unavailable.");

      case "invalid_transition":
      case "period_conflict":
      case "cancellation_scheduled":
      case "canceled":
        throw new AppError("conflict", error.message);
    }
  }

  if (error instanceof InvoiceError) {
    if (error.code === "invoice_not_found" || error.code === "merchant_not_found")
      throw new AppError("not_found", "Invoice not found.");
    if (error.code === "merchant_not_eligible")
      throw new AppError("forbidden", "Merchant cannot collect this invoice.");
    throw new AppError("conflict", error.message);
  }
  if (error instanceof PaymentIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another payment intent.",
    );
  }

  if (error instanceof CheckoutSessionError) {
    switch (error.code) {
      case "quote_amount_mismatch":
        throw new AppError("validation_error", error.message);
      case "merchant_not_found":
      case "session_not_found":
        throw new AppError("not_found", "Checkout resource not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot use checkout.");

      case "token_conflict":
        throw new AppError(
          "service_unavailable",
          "Could not create checkout. Retry with the same key.",
        );

      case "wallet_binding_missing":
        throw new AppError("service_unavailable", "Checkout payment routing is unavailable.");

      case "session_expired":
      case "session_not_open":
        throw new AppError("conflict", "Checkout session is no longer open.");

      case "customer_not_eligible":
        throw new AppError("conflict", "Customer is unavailable for this merchant.");

      case "customer_conflict":
        throw new AppError(
          "conflict",
          "Customer details cannot change while a payment is in progress.",
        );

      case "payment_in_progress":
        throw new AppError("conflict", "An attached payment prevents this checkout operation.");

      default:
        throw new AppError("conflict", "Checkout payment configuration is unavailable.");
    }
  }

  if (error instanceof PaymentError) {
    switch (error.code) {
      case "verification_required":
        throw new AppError("forbidden", "Merchant verification is required for this wallet.");

      case "customer_not_eligible":
        throw new AppError("conflict", "Customer is unavailable for this merchant.");

      case "wallet_not_eligible":
      case "payment_provider_not_eligible":
      case "payment_link_not_eligible":
      case "invoice_not_eligible":
      case "wallet_balance_limit":
      case "monthly_incoming_limit":
      case "single_transaction_limit":
      case "not_processable":
        throw new AppError("conflict", "This checkout cannot accept a payment at present.");

      default:
        throw new AppError("service_unavailable", "Payment processing is unavailable.");
    }
  }

  if (error instanceof CustomerError) {
    switch (error.code) {
      case "merchant_not_found":
      case "customer_not_found":
        throw new AppError("not_found", "Checkout resource not found.");

      case "customer_conflict":
      case "customer_anonymized":
        throw new AppError("conflict", "Checkout customer is unavailable.");
    }
  }

  throwTaxRateError(error);
}
