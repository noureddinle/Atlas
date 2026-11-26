import {
  type CreatePotBody,
  CreatePotBodySchema,
  type CreatePotTransferBody,
  CreatePotTransferBodySchema,
  type ListPotsQuery,
  ListPotsQuerySchema,
  type ListPotTransfersQuery,
  ListPotTransfersQuerySchema,
  type UpdatePotBody,
  UpdatePotBodySchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parsePotUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

export function parseCreatePot(body: CreatePotBody): CreatePotBody {
  const parsed = CreatePotBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pot details.");
  }

  return {
    ...parsed.data,
    walletId: parsed.data.walletId.toLowerCase(),
    name: parsed.data.name.trim(),
  };
}

export function parseUpdatePot(body: UpdatePotBody): UpdatePotBody {
  const parsed = UpdatePotBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pot changes.");
  }

  const input = parsed.data;

  return {
    ...input,
    ...(input.name === undefined ? {} : { name: input.name.trim() }),
  };
}

export function parsePotQuery(query: ListPotsQuery) {
  const parsed = ListPotsQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pot filters.");
  }

  const input = parsed.data;

  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
    ...(input.walletId === undefined
      ? {}
      : { walletId: input.walletId.toLowerCase() }),
    ...(input.status === undefined ? {} : { status: input.status }),
  };
}

export function parseCreatePotTransfer(
  body: CreatePotTransferBody,
): CreatePotTransferBody {
  const parsed = CreatePotTransferBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pot transfer details.");
  }

  return parsed.data;
}

export function parsePotTransferQuery(query: ListPotTransfersQuery) {
  const parsed = ListPotTransfersQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pot transfer filters.");
  }

  const input = parsed.data;

  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.direction === undefined ? {} : { direction: input.direction }),
  };
}