import { CheckoutSessionError, PaymentError, PaymentIdempotencyConflictError } from "@software/db";
import { AppError } from "@software/shared";

export function throwCheckoutError(error: unknown): never {
  if (error instanceof PaymentIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another payment intent.",
    );
  }
  if (error instanceof CheckoutSessionError) {
    switch (error.code) {
      case "merchant_not_found":
      case "session_not_found":
        throw new AppError("not_found", "Checkout resource not found.");
      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot use checkout in this mode.");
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
      case "wallet_not_eligible":
      case "payment_provider_not_eligible":
      case "payment_link_not_eligible":
      case "wallet_balance_limit":
      case "monthly_incoming_limit":
      case "single_transaction_limit":
      case "payment_link_not_eligible":
      case "customer_not_eligible":
      case "wallet_balance_limit":
      case "not_processable":
        throw new AppError("conflict", "This checkout cannot accept a payment at present.");
      default:
        throw new AppError("service_unavailable", "Payment processing is unavailable.");
    }
  }
  throw error;
}
