import { UuidSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseInvoiceId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid invoice identifier.",
    );
  }

  return parsed.data.toLowerCase();
}