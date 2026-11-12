const messages = {
  merchant_not_found: "Subscription merchant does not exist",
  merchant_not_eligible: "Merchant cannot create or advance subscriptions in this mode",
  customer_not_eligible: "Subscription customer is unavailable in this context",
  price_not_eligible:
    "Subscription requires an active recurring price, product and optional plan in this context",
  subscription_not_found: "Subscription does not exist in this context",
  invalid_transition: "Subscription cannot enter the requested status",
  period_conflict: "Subscription period has changed since it was read",
  cancellation_scheduled: "Subscription must be canceled at the end of its current period",
  canceled: "Canceled subscriptions cannot be resumed or rescheduled",
} as const;

export class SubscriptionError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "SubscriptionError";
  }
}
