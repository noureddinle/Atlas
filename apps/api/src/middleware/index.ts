export { createAuthentication } from "./authentication.js";
export { createAuthorization } from "./authorization.js";
export { requireSessionPrincipal } from "./context.js";
export {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  type MerchantOperationPolicy,
  requireMerchantActor,
} from "./merchant-access.js";
export {
  lockMerchantAccess,
  lockVerifiedUser,
  requireMerchantAccess,
  requireVerifiedUser,
} from "./merchant-membership.js";
export {
  createRateLimitMiddleware,
  type RateLimitMiddleware,
  type RateLimitPolicy,
} from "./rate-limit.js";
export {
  createAccessMiddleware,
  registerMiddleware,
} from "./register.js";
export type {
  ApiKeyPrincipal,
  AuthContext,
  AuthenticateRequest,
  AuthenticationInput,
  AuthorizeRequest,
  CheckoutPrincipal,
  MerchantScope,
  MiddlewareOptions,
  Principal,
  SessionPrincipal,
} from "./types.js";
