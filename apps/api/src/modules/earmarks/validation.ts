import {
  type CreateEarmarkBody,
  CreateEarmarkBodySchema,
  type ListEarmarksQuery,
  ListEarmarksQuerySchema,
  type UpdateEarmarkBody,
  UpdateEarmarkBodySchema,
  UuidSchema,
  type ConvertEarmarkToPotBody,
  ConvertEarmarkToPotBodySchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

const MAX_INT64 = 9223372036854775807n;

export function parseEarmarkUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

function assertAmount(value: string): void {
  if (value.length > 19 || BigInt(value) > MAX_INT64) {
    throw new AppError("validation_error", "Earmark amount exceeds the supported range.");
  }
}

export function parseCreateEarmark(body: CreateEarmarkBody): CreateEarmarkBody {
  const parsed = CreateEarmarkBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid earmark details.");

  const input = parsed.data;
  assertAmount(input.amountMinor);
  if (input.targetAmountMinor !== undefined && input.targetAmountMinor !== null) {
    assertAmount(input.targetAmountMinor);
  }

  return {
    ...input,
    walletId: input.walletId.toLowerCase(),
    name: input.name.trim(),
  };
}

export function parseUpdateEarmark(body: UpdateEarmarkBody): UpdateEarmarkBody {
  const parsed = UpdateEarmarkBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid earmark changes.");

  const input = parsed.data;
  if (input.amountMinor !== undefined) assertAmount(input.amountMinor);
  if (input.targetAmountMinor !== undefined && input.targetAmountMinor !== null) {
    assertAmount(input.targetAmountMinor);
  }

  return {
    ...input,
    ...(input.name === undefined ? {} : { name: input.name.trim() }),
  };
}

export function parseEarmarkQuery(query: ListEarmarksQuery) {
  const parsed = ListEarmarksQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid earmark filters.");

  const input = parsed.data;
  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
    ...(input.walletId === undefined ? {} : { walletId: input.walletId.toLowerCase() }),
    ...(input.archived === undefined ? {} : { archived: input.archived === "true" }),
  };
}

export function parseConvertEarmarkToPot(
  body: ConvertEarmarkToPotBody,
): ConvertEarmarkToPotBody {
  const parsed = ConvertEarmarkToPotBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid earmark conversion details.",
    );
  }

  return {
    potId: parsed.data.potId.toLowerCase(),
  };
}