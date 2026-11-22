import {
  type ListTransactionsQuery,
  ListTransactionsQuerySchema,
  TransactionKindSchema,
  UuidSchema,
} from "@atlas/contract";
import type {
  ListMerchantTransactionsInput,
  TransactionCursor,
} from "@atlas/db";
import { AppError } from "@atlas/shared";

const CURSOR_VERSION = "v1";

export function parseTransactionIdentity(
  kind: unknown,
  resourceId: unknown,
  message = "Invalid transaction identifier.",
): TransactionCursor {
  const parsedKind = TransactionKindSchema.safeParse(kind);
  const parsedId = UuidSchema.safeParse(resourceId);

  if (!parsedKind.success || !parsedId.success) {
    throw new AppError("validation_error", message);
  }

  return {
    kind: parsedKind.data,
    resource_id: parsedId.data.toLowerCase(),
  };
}

function decodeTransactionCursor(value: string): TransactionCursor {
  const parts = value.split("_");

  if (parts.length !== 3 || parts[0] !== CURSOR_VERSION) {
    throw new AppError("validation_error", "Invalid transaction cursor.");
  }

  return parseTransactionIdentity(
    parts[1],
    parts[2],
    "Invalid transaction cursor.",
  );
}

export function encodeTransactionCursor(
  cursor: TransactionCursor | null,
): string | null {
  if (cursor === null) return null;

  return `${CURSOR_VERSION}_${cursor.kind}_${cursor.resource_id}`;
}

function parseDate(value: string | undefined): Date | undefined {
  if (value === undefined) return undefined;

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new AppError(
      "validation_error",
      "Invalid transaction date filter.",
    );
  }

  return date;
}

export function parseTransactionQuery(
  query: ListTransactionsQuery,
): Omit<ListMerchantTransactionsInput, "merchant_id" | "mode"> {
  const parsed = ListTransactionsQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid transaction filters or pagination.",
    );
  }

  const input = parsed.data;
  const createdFrom = parseDate(input.createdFrom);
  const createdBefore = parseDate(input.createdBefore);

  return {
    limit: Number(input.limit ?? "50"),
    ...(input.kind === undefined ? {} : { kind: input.kind }),
    ...(input.walletId === undefined
      ? {}
      : { wallet_id: input.walletId.toLowerCase() }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(createdFrom === undefined
      ? {}
      : { created_from: createdFrom }),
    ...(createdBefore === undefined
      ? {}
      : { created_before: createdBefore }),
    ...(input.cursor === undefined
      ? {}
      : { after: decodeTransactionCursor(input.cursor) }),
  };
}