import type { AccessPolicy, EnvironmentMode, MemberRole } from "@software/contract";
import type { ApiKeyHasher } from "@software/crypto";
import type { ApiKey, DatabaseClient, Session, User } from "@software/db";
import type { RateLimitMiddleware } from "./rate-limit.js";

export interface SessionPrincipal {
  kind: "session";
  user: User;
  session: Session;
}

export interface ApiKeyPrincipal {
  kind: "api_key";
  apiKey: ApiKey;
  keyHash: string;
}

export interface CheckoutPrincipal {
  kind: "checkout_token";
  checkoutSessionId: string;
  mode: EnvironmentMode;
}

export type Principal = SessionPrincipal | ApiKeyPrincipal | CheckoutPrincipal;

export interface MerchantScope {
  merchantId: string;
  mode?: EnvironmentMode;
  role?: MemberRole;
}

export interface AuthContext {
  principal: Principal;
  merchant?: MerchantScope;
}

export interface AuthenticationInput {
  headers: unknown;
  params: unknown;
}

export interface MiddlewareOptions {
  db: DatabaseClient;
  sessions: { authenticate(token: string): Promise<{ user: User; session: Session }> };
  rateLimit?: RateLimitMiddleware;
  apiKeyHasher: Pick<ApiKeyHasher, "hash">;
  checkout?: {
    authenticate(token: string): Promise<CheckoutPrincipal>;
  };
}

export type AuthenticateRequest = (
  input: AuthenticationInput,
  policy: AccessPolicy,
) => Promise<Principal | null>;

export type AuthorizeRequest = (
  principal: Principal | null,
  policy: AccessPolicy,
  params: unknown,
) => Promise<AuthContext | null>;
