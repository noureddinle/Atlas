import {
  type UpdateUserProfileBody,
  type User as UserDto,
  UserSchema,
} from "@software/contract";
import type {
  UpdateUserProfileInput,
  User,
} from "@software/db";

export function toUserDto(user: User): UserDto {
  return UserSchema.parse({
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    preferredLang: user.preferred_lang,
    emailVerifiedAt: user.email_verified_at?.toISOString() ?? null,
    createdAt: user.created_at.toISOString(),
    updatedAt: user.updated_at.toISOString(),
  });
}

export function toUserProfileChanges(
  input: UpdateUserProfileBody,
): UpdateUserProfileInput {
  const changes: UpdateUserProfileInput = {};

  if (input.fullName !== undefined) {
    changes.full_name = input.fullName;
  }

  if (input.phone !== undefined) {
    changes.phone = input.phone;
  }

  if (input.preferredLang !== undefined) {
    changes.preferred_lang = input.preferredLang;
  }

  return changes;
}