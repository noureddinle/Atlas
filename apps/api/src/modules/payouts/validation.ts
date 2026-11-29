import {
  type PaginationQuery,
  PaginationQuerySchema,
  type PayoutQuoteQuery,
  PayoutQuoteQuerySchema,
  type RequestPayoutBody,
  RequestPayoutBodySchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

const MAX_INT64 = 9223372036854775807n;

export function parsePayoutUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

function assertAmount(value: string): void {
  if (value.length > 19 || BigInt(value) > MAX_INT64) {
    throw new AppError("validation_error", "Payout amount exceeds the supported range.");
  }
}

export function parsePayoutQuote(query: PayoutQuoteQuery): PayoutQuoteQuery {
  const parsed = PayoutQuoteQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid payout quote details.");
  assertAmount(parsed.data.amountMinor);
  return {
    ...parsed.data,
    sourceAccountId: parsed.data.sourceAccountId.toLowerCase(),
    recipientId: parsed.data.recipientId.toLowerCase(),
  };
}

export function parsePayoutRequest(body: RequestPayoutBody): RequestPayoutBody {
  const parsed = RequestPayoutBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid payout details.");
  assertAmount(parsed.data.amountMinor);
  if (parsed.data.expectedFeeMinor !== undefined) assertAmount(parsed.data.expectedFeeMinor);
  return {
    ...parsed.data,
    sourceAccountId: parsed.data.sourceAccountId.toLowerCase(),
    recipientId: parsed.data.recipientId.toLowerCase(),
  };
}

export function assertPayoutFee(amount: bigint, fee: unknown): asserts fee is bigint {
  if (typeof fee !== "bigint" || fee < 0n || fee > MAX_INT64) {
    throw new AppError("service_unavailable", "Payout pricing is unavailable.");
  }
  if (amount + fee > MAX_INT64)
    throw new AppError("validation_error", "Payout total exceeds the supported range.");
}

export function parsePayoutQuery(query: PaginationQuery) {
  const parsed = PaginationQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid payout pagination.");
  return {
    limit: Number(parsed.data.limit ?? "50"),
    ...(parsed.data.cursor === undefined
      ? {}
      : { cursor: parsePayoutUuid(parsed.data.cursor, "Invalid payout cursor.") }),
  };
}
