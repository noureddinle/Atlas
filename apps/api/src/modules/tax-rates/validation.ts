import { UuidSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseTaxRateId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid tax rate identifier.",
    );
  }

  return parsed.data.toLowerCase();
}