import type { AccessPolicy, EnvironmentMode, MemberRole } from "@atlas/contract";
import type { ApiKeyHasher } from "@atlas/crypto";
import type { ApiKey, DatabaseClient, Session, User } from "@atlas/db";
import type { SessionCookies } from "../http/index.js";
import type { RateLimitMiddleware } from "./rate-limit.js";

export interface SessionPrincipal {
  kind: "session";
  transport?: "bearer" | "cookie";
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
  method?: string;
  headers: unknown;
  params: unknown;
}

export interface MiddlewareOptions {
  db: DatabaseClient;
  sessionCookies?: SessionCookies;
  sessions: {
    authenticate(token: string): Promise<{ user: User; session: Session }>;
  };
  rateLimit?: RateLimitMiddleware;
  merchantRateLimit?: RateLimitMiddleware;
  apiKeyRateLimit?: RateLimitMiddleware;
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
