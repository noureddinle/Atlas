import { UuidSchema } from "@software/contract";
import { AppError } from "@software/shared";

function parseUuid(
  value: string,
  label: "product" | "plan" | "price",
): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      `Invalid ${label} identifier.`,
    );
  }

  return parsed.data.toLowerCase();
}

export function parseProductId(value: string): string {
  return parseUuid(value, "product");
}

export function parsePlanId(value: string): string {
  return parseUuid(value, "plan");
}

export function parsePriceId(value: string): string {
  return parseUuid(value, "price");
}