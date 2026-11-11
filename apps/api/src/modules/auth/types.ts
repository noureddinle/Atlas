import type { PasswordHasher } from "@software/crypto";
import type { DatabaseClient, Session, User } from "@software/db";
import type { AuthEmailScheduler } from "./email.js";

export interface AuthenticatedSession {
  user: User;
  session: Session;
}

export interface LoginResult extends AuthenticatedSession {
  token: string;
}

export interface AuthServiceOptions {
  db: DatabaseClient;
  passwords: Pick<PasswordHasher, "hash" | "verify">;
  /** Required for registration and email-token requests; missing delivery fails closed. */
  emails?: AuthEmailScheduler;
  idleTtlSeconds?: number;
  absoluteTtlSeconds?: number;
  verificationTtlSeconds?: number;
  resetTtlSeconds?: number;
  tokenCooldownSeconds?: number;
}
