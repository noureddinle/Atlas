import { UuidSchema } from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseTaxRateId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid tax rate identifier.");
  }

  return parsed.data.toLowerCase();
}
