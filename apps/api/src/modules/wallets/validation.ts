import { UuidSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseWalletId(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}
