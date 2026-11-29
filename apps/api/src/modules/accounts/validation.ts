import {
  type CreatePotAccountBody,
  CreatePotAccountBodySchema,
  type ListAccountsQuery,
  ListAccountsQuerySchema,
  type UpdatePotAccountBody,
  UpdatePotAccountBodySchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseAccountUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

export function parseCreatePotAccount(body: CreatePotAccountBody): CreatePotAccountBody {
  const parsed = CreatePotAccountBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid pot account details.");

  return {
    ...parsed.data,
    mainAccountId: parsed.data.mainAccountId.toLowerCase(),
    name: parsed.data.name.trim(),
  };
}

export function parseUpdatePotAccount(body: UpdatePotAccountBody): UpdatePotAccountBody {
  const parsed = UpdatePotAccountBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid pot account changes.");

  const input = parsed.data;
  return { ...input, ...(input.name === undefined ? {} : { name: input.name.trim() }) };
}

export function parseAccountQuery(query: ListAccountsQuery) {
  const parsed = ListAccountsQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid account filters.");

  const input = parsed.data;
  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
    ...(input.kind === undefined ? {} : { kind: input.kind }),
  };
}
