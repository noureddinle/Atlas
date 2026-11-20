import type { EnvironmentMode, MemberRole } from "@atlas/contract";
import type { ApiKey, Session, User } from "@atlas/db";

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
