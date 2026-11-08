const messages = {
  merchant_not_found: "Webhook merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure webhooks in this mode",
  endpoint_limit: "Maximum number of active webhook endpoints reached",
  endpoint_not_found: "Webhook endpoint does not exist in this context",
  endpoint_inactive: "Webhook endpoint is disabled",
  stale_secret: "Webhook secret changed since it was read",
  delivery_not_retryable:
    "Only failed or abandoned deliveries of an active endpoint can be retried",
} as const;

export class WebhookError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "WebhookError";
  }
}
