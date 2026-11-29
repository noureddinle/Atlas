import {
  type ConfirmRecipientBody,
  ConfirmRecipientBodySchema,
  type CreateRecipientBody,
  CreateRecipientBodySchema,
  type ListRecipientsQuery,
  ListRecipientsQuerySchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseRecipientUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}

/** Includes the Moroccan RIB format and control-key check (BAM 321/W/2018). */
export function parseCreateRecipient(body: CreateRecipientBody): CreateRecipientBody {
  const parsed = CreateRecipientBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid recipient details.");

  const input = parsed.data;
  return {
    displayName: input.displayName.trim(),
    holderName: input.holderName.trim(),
    rib: input.rib,
    ...(input.bankName === undefined ? {} : { bankName: input.bankName.trim() }),
  };
}

export function parseConfirmRecipient(body: ConfirmRecipientBody): ConfirmRecipientBody {
  const parsed = ConfirmRecipientBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid confirmation.");
  return parsed.data;
}

export function parseRecipientQuery(query: ListRecipientsQuery) {
  const parsed = ListRecipientsQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid recipient filters.");

  const input = parsed.data;
  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
    ...(input.status === undefined ? {} : { status: input.status }),
  };
}
