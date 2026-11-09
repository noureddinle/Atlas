import { WebhookError } from "@software/db";
import { AppError } from "@software/shared";

export function throwWebhookError(error: unknown): never {
  if (error instanceof WebhookError) {
    switch (error.code) {
      case "merchant_not_found":
      case "endpoint_not_found":
        throw new AppError("not_found", "Webhook endpoint not found.");
      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot configure webhooks in this mode.");
      case "endpoint_limit":
        throw new AppError("conflict", "Maximum active webhook endpoint count reached.");
      case "endpoint_inactive":
        throw new AppError("conflict", "Webhook endpoint is disabled.");
      case "stale_secret":
        throw new AppError(
          "conflict",
          "Webhook secret changed. Retry with a new request after refreshing.",
        );
      case "delivery_not_retryable":
        throw new AppError(
          "conflict",
          "Only failed or abandoned deliveries of active endpoints can be retried.",
        );
    }
  }
  throw error;
}
