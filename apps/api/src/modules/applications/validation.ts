import {
  type CreateAccountApplicationBody,
  CreateAccountApplicationBodySchema,
  type UpdateAccountApplicationBody,
  UpdateAccountApplicationBodySchema,
  UuidSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseApplicationUuid(value: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", "Invalid application identifier.");
  return parsed.data.toLowerCase();
}

export function parseCreateApplication(
  body: CreateAccountApplicationBody,
): CreateAccountApplicationBody {
  const parsed = CreateAccountApplicationBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid application details.");

  const input = parsed.data;
  return {
    addressLine: input.addressLine.trim(),
    expectedMonthlyVolumeMinor: input.expectedMonthlyVolumeMinor,
    ...(input.activity === undefined ? {} : { activity: input.activity.trim() }),
    ...(input.city === undefined ? {} : { city: input.city.trim() }),
  };
}

export function parseUpdateApplication(
  body: UpdateAccountApplicationBody,
): UpdateAccountApplicationBody {
  const parsed = UpdateAccountApplicationBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid application changes.");

  const input = parsed.data;
  return {
    ...(input.activity === undefined ? {} : { activity: input.activity.trim() }),
    ...(input.addressLine === undefined ? {} : { addressLine: input.addressLine.trim() }),
    ...(input.city === undefined ? {} : { city: input.city.trim() }),
    ...(input.expectedMonthlyVolumeMinor === undefined
      ? {}
      : { expectedMonthlyVolumeMinor: input.expectedMonthlyVolumeMinor }),
  };
}
