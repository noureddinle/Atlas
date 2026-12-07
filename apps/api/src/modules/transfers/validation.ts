import {
  type ChatActionCard,
  type CreateTransferBody,
  CreateTransferBodySchema,
  type ListTransfersQuery,
  ListTransfersQuerySchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseTransferUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

export function parseCreateTransfer(body: CreateTransferBody): CreateTransferBody {
  const parsed = CreateTransferBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid transfer details.");

  return {
    sourceAccountId: parsed.data.sourceAccountId.toLowerCase(),
    destinationAccountId: parsed.data.destinationAccountId.toLowerCase(),
    amountMinor: parsed.data.amountMinor,
  };
}

export function assertTransferMatchesChatAction(
  action: ChatActionCard,
  transfer: CreateTransferBody,
): void {
  if (
    action.type !== "transfer_proposal" ||
    action.sourceAccountId.toLowerCase() !== transfer.sourceAccountId.toLowerCase() ||
    action.destinationAccountId.toLowerCase() !== transfer.destinationAccountId.toLowerCase() ||
    action.amountMinor !== transfer.amountMinor
  ) {
    throw new AppError("conflict", "The transfer details do not match the chat proposal.");
  }
}

export function parseTransferQuery(query: ListTransfersQuery) {
  const parsed = ListTransfersQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid transfer filters.");

  const input = parsed.data;

  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.accountId === undefined ? {} : { accountId: input.accountId.toLowerCase() }),
  };
}
