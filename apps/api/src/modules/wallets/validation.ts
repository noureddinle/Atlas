import { UuidSchema } from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseWalletId(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}
