export { createAuthentication } from "./authentication.js";
export { createAuthorization } from "./authorization.js";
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