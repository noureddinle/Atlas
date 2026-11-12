import { UuidSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseProductId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid product identifier.",
    );
  }

  return parsed.data.toLowerCase();
}

export function parsePlanId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid plan identifier.",
    );
  }

  return parsed.data.toLowerCase();
}