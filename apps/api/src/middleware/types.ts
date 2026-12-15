import type { AccessPolicy } from "@atlas/contract";
import type { ApiKeyHasher } from "@atlas/crypto";
import type { DatabaseClient, Session, User } from "@atlas/db";
import type { McpResource, SessionCookies } from "../http/index.js";
import type { AuthContext, CheckoutPrincipal, Principal } from "../modules/auth/identity/index.js";
import type { RateLimitMiddleware } from "./rate-limit.js";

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
  mcp?: McpResource;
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
