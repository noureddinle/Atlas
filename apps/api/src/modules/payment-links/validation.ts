import { PaymentLinkSlugSchema, UuidSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseLinkId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid payment link identifier.");
  }

  return parsed.data.toLowerCase();
}

export function parseSlug(value: string): string {
  const parsed = PaymentLinkSlugSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid payment link slug.");
  }

  return parsed.data;
}
