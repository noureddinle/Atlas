import type { MemberRole } from "@atlas/contract";
import type { ApiKey, OauthAccess, Session, User } from "@atlas/db";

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
}

export interface McpPrincipal extends OauthAccess {
  kind: "mcp_token";
}

export type Principal = SessionPrincipal | ApiKeyPrincipal | CheckoutPrincipal | McpPrincipal;

export interface MerchantScope {
  merchantId: string;
  role?: MemberRole;
}

export interface AuthContext {
  principal: Principal;
  merchant?: MerchantScope;
}
