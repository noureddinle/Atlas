import { AppError } from "../errors/index.js";

type BillingInterval = "day" | "week" | "month" | "year";

export interface SubscriptionPeriodInput {
  billingAnchorAt: Date;
  billingInterval: BillingInterval;
  intervalCount: number;
  periodIndex?: number;
}

export interface SubscriptionPeriod {
  start: Date;
  end: Date;
}

function assertBillingDate(value: Date): void {
  if (
    !Number.isFinite(value.getTime()) ||
    value.getUTCFullYear() < 1 ||
    value.getUTCFullYear() > 9999
  ) {
    throw new AppError(
      "validation_error",
      "Subscription billing date is outside the supported range.",
    );
  }
}

function calculateBoundary(
  anchor: Date,
  interval: BillingInterval,
  offset: number,
): Date {
  const boundary = new Date(anchor.getTime());

  switch (interval) {
    case "day":
      boundary.setUTCDate(anchor.getUTCDate() + offset);
      return boundary;

    case "week":
      boundary.setUTCDate(anchor.getUTCDate() + offset * 7);
      return boundary;

    case "month":
      boundary.setUTCDate(1);
      boundary.setUTCMonth(anchor.getUTCMonth() + offset);
      break;

    case "year":
      boundary.setUTCDate(1);
      boundary.setUTCFullYear(anchor.getUTCFullYear() + offset);
      break;

    default:
      throw new AppError(
        "validation_error",
        "Unsupported subscription billing interval.",
      );
  }

  const monthEnd = new Date(boundary.getTime());
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);

  boundary.setUTCDate(
    Math.min(anchor.getUTCDate(), monthEnd.getUTCDate()),
  );

  return boundary;
}

export function calculateSubscriptionPeriod({
  billingAnchorAt,
  billingInterval,
  intervalCount,
  periodIndex = 0,
}: SubscriptionPeriodInput): SubscriptionPeriod {
  assertBillingDate(billingAnchorAt);

  if (
    !Number.isInteger(intervalCount) ||
    intervalCount < 1 ||
    intervalCount > 365
  ) {
    throw new AppError(
      "validation_error",
      "Invalid subscription billing interval count.",
    );
  }

  if (
    !Number.isSafeInteger(periodIndex) ||
    periodIndex < 0 ||
    !Number.isSafeInteger((periodIndex + 1) * intervalCount)
  ) {
    throw new AppError(
      "validation_error",
      "Invalid subscription billing period index.",
    );
  }

  const start = calculateBoundary(
    billingAnchorAt,
    billingInterval,
    periodIndex * intervalCount,
  );

  const end = calculateBoundary(
    billingAnchorAt,
    billingInterval,
    (periodIndex + 1) * intervalCount,
  );

  assertBillingDate(start);
  assertBillingDate(end);

  return { start, end };
}