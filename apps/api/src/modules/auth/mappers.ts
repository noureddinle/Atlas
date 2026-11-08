import {
  type Session as SessionDto,
  SessionSchema,
  type User as UserDto,
  UserSchema,
} from "@software/contract";
import type { Session as SessionRecord, User as UserRecord } from "@software/db";

export function toUserDto(user: UserRecord): UserDto {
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

export function toSessionDto(session: SessionRecord): SessionDto {
  return SessionSchema.parse({
    id: session.id,
    createdAt: session.created_at.toISOString(),
    expiresAt: session.expires_at.toISOString(),
    idleExpiresAt: session.idle_expires_at.toISOString(),
    lastSeenAt: session.last_seen_at.toISOString(),
  });
}
