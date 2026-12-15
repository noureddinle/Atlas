import { z } from "zod";
import { SecretTokenSchema } from "../auth/schemas.js";
import { UuidSchema } from "../common/identifiers.js";
import {
  OauthRedirectUriSchema,
  OauthResourceSchema,
  OauthScopeParameterSchema,
} from "./schemas.js";

// OAuth parameters keep their standard names. Plain objects drop unknown parameters,
// which OAuth requires, and reject repeated ones because those arrive as arrays.

export const OauthAuthorizationRequestSchema = z.object({
  response_type: z.literal("code"),
  client_id: UuidSchema,
  redirect_uri: OauthRedirectUriSchema,
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal("S256"),
  resource: OauthResourceSchema,
  scope: OauthScopeParameterSchema.optional(),
  state: z.string().max(2048).optional(),
});
export type OauthAuthorizationRequest = z.infer<typeof OauthAuthorizationRequestSchema>;

/**
 * Checks only what decides whether the client may be redirected to. The service parses the
 * rest with OauthAuthorizationRequestSchema and sends any error back to the client.
 */
export const OauthAuthorizationQuerySchema = OauthAuthorizationRequestSchema.pick({
  client_id: true,
  redirect_uri: true,
}).loose();
export type OauthAuthorizationQuery = z.infer<typeof OauthAuthorizationQuerySchema>;

export const DecideOauthAuthorizationBodySchema = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("approve"),
    merchantId: UuidSchema,
    request: OauthAuthorizationRequestSchema,
  }),
  z.strictObject({
    decision: z.literal("deny"),
    request: OauthAuthorizationRequestSchema,
  }),
]);
export type DecideOauthAuthorizationBody = z.infer<typeof DecideOauthAuthorizationBodySchema>;

export const OauthTokenBodySchema = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    client_id: UuidSchema,
    code: SecretTokenSchema,
    code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
    redirect_uri: OauthRedirectUriSchema.optional(),
    resource: OauthResourceSchema.optional(),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    client_id: UuidSchema,
    refresh_token: SecretTokenSchema,
    resource: OauthResourceSchema.optional(),
    scope: OauthScopeParameterSchema.optional(),
  }),
]);
export type OauthTokenBody = z.infer<typeof OauthTokenBodySchema>;

/** An unknown token still succeeds (RFC 7009), so its format is not checked here. */
export const OauthRevokeBodySchema = z.object({
  client_id: UuidSchema,
  token: z.string().min(1).max(256),
});
export type OauthRevokeBody = z.infer<typeof OauthRevokeBodySchema>;
