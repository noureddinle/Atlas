import {
  type ListRefundsQuery,
  ListRefundsQuerySchema,
  type RequestRefundBody,
  RequestRefundBodySchema,
  UuidSchema,
} from "@software/contract";
import { AppError } from "@software/shared";

const MAX_INT64 = 9223372036854775807n;

export function parseRefundUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

export function parseRefundRequest(body: RequestRefundBody): RequestRefundBody {
  const parsed = RequestRefundBodySchema.safeParse(body);
  if (
    !parsed.success ||
    parsed.data.amountMinor.length > 19 ||
    BigInt(parsed.data.amountMinor) > MAX_INT64
  ) {
    throw new AppError("validation_error", "Invalid refund details or amount.");
  }
  return {
    ...parsed.data,
    paymentId: parsed.data.paymentId.toLowerCase(),
    amountMinor: BigInt(parsed.data.amountMinor).toString(),
  };
}

export function parseRefundQuery(query: ListRefundsQuery) {
  const parsed = ListRefundsQuerySchema.safeParse(query);
  if (!parsed.success)
    throw new AppError("validation_error", "Invalid refund filters or pagination.");
  const input = parsed.data;
  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined
      ? {}
      : { cursor: parseRefundUuid(input.cursor, "Invalid refund cursor.") }),
    ...(input.paymentId === undefined ? {} : { paymentId: input.paymentId.toLowerCase() }),
  };
}
