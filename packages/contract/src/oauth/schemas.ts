import { z } from "zod";

export const OauthRedirectUriSchema = z.url({ protocol: /^https?$/ }).max(2048);

/** The canonical URL of the MCP server that a token is for (RFC 8707). */
export const OauthResourceSchema = z.url({ protocol: /^https?$/ }).max(2048);

/** Space-separated scope names. The service checks each one. */
export const OauthScopeParameterSchema = z
  .string()
  .max(512)
  .regex(/^[!#-[\]-~]+(?: [!#-[\]-~]+)*$/);

export const OauthErrorCodeSchema = z.enum([
  "invalid_request",
  "invalid_client",
  "invalid_grant",
  "invalid_scope",
  "invalid_target",
  "unsupported_grant_type",
  "temporarily_unavailable",
  "server_error",
]);
export type OauthErrorCode = z.infer<typeof OauthErrorCodeSchema>;
