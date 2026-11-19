import { type Session as SessionDto, SessionSchema } from "@atlas/contract";
import type { Session } from "@atlas/db";

export function toSessionDto(session: Session): SessionDto {
  return SessionSchema.parse({
    id: session.id,
    createdAt: session.created_at.toISOString(),
    expiresAt: session.expires_at.toISOString(),
    idleExpiresAt: session.idle_expires_at.toISOString(),
    lastSeenAt: session.last_seen_at.toISOString(),
  });
}
