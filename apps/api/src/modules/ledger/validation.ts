import {
  type PaginationQuery,
  PaginationQuerySchema,
  SequenceIdSchema,
  UuidSchema,
} from "@software/contract";
import { AppError } from "@software/shared";

const MAX_ENTRY_ID = 9223372036854775807n;

export function parseUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

export function parsePagination(query: PaginationQuery): PaginationQuery {
  const parsed = PaginationQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pagination parameters.");
  }

  return parsed.data;
}

export function parseEntryCursor(value: string): bigint {
  const parsed = SequenceIdSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid ledger entry cursor.");
  }

  const id = BigInt(parsed.data);

  if (id > MAX_ENTRY_ID) {
    throw new AppError("validation_error", "Invalid ledger entry cursor.");
  }

  return id;
}
