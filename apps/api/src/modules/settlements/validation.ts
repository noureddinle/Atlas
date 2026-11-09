import {
  type PaginationQuery,
  PaginationQuerySchema,
  SequenceIdSchema,
  UuidSchema,
} from "@software/contract";
import { AppError } from "@software/shared";

const MAX_INT64 = 9223372036854775807n;

export function parseSettlementUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

export function parseSettlementQuery(query: PaginationQuery) {
  const parsed = PaginationQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid settlement pagination.");
  return { limit: Number(parsed.data.limit ?? "50"), cursor: parsed.data.cursor };
}

export function parseSettlementLineCursor(value: string): bigint {
  const parsed = SequenceIdSchema.safeParse(value);
  if (!parsed.success || BigInt(parsed.data) > MAX_INT64) {
    throw new AppError("validation_error", "Invalid settlement line cursor.");
  }
  return BigInt(parsed.data);
}
