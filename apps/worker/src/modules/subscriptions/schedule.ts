import {
  BillingIntervalCountSchema,
  BillingIntervalSchema,
} from "@software/contract";
import type { Price, Subscription } from "@software/db";
import {
  calculateSubscriptionPeriod,
  type SubscriptionPeriod,
} from "@software/shared";

const DAY_MS = 24 * 60 * 60 * 1_000;

export function calculateNextSubscriptionPeriod(
  subscription: Subscription,
  price: Price,
): SubscriptionPeriod {
  if (
    price.id !== subscription.price_id ||
    price.merchant_id !== subscription.merchant_id ||
    price.mode !== subscription.mode ||
    price.currency !== subscription.currency ||
    price.pricing_type !== "recurring"
  ) {
    throw new RangeError(
      "Subscription recurring price does not match its billing context",
    );
  }

  const interval = BillingIntervalSchema.safeParse(price.billing_interval);
  const count = BillingIntervalCountSchema.safeParse(price.interval_count);

  if (!interval.success || !count.success) {
    throw new RangeError(
      "Subscription recurring price has an invalid billing interval",
    );
  }

  const anchor = subscription.billing_anchor_at;
  const start = subscription.current_period_start;
  let offset: number;

  switch (interval.data) {
    case "day":
      offset = (start.getTime() - anchor.getTime()) / DAY_MS;
      break;

    case "week":
      offset = (start.getTime() - anchor.getTime()) / (DAY_MS * 7);
      break;

    case "month":
      offset =
        (start.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
        start.getUTCMonth() -
        anchor.getUTCMonth();
      break;

    case "year":
      offset = start.getUTCFullYear() - anchor.getUTCFullYear();
      break;
  }

  const periodIndex = offset / count.data;

  if (!Number.isSafeInteger(periodIndex) || periodIndex < 0) {
    throw new RangeError(
      "Subscription period is not aligned with its billing anchor",
    );
  }

  const schedule = {
    billingAnchorAt: anchor,
    billingInterval: interval.data,
    intervalCount: count.data,
  };

  const current = calculateSubscriptionPeriod({ ...schedule, periodIndex });

  if (
    current.start.getTime() !== start.getTime() ||
    current.end.getTime() !== subscription.current_period_end.getTime()
  ) {
    throw new RangeError(
      "Subscription period does not match its recurring schedule",
    );
  }

  return calculateSubscriptionPeriod({
    ...schedule,
    periodIndex: periodIndex + 1,
  });
}