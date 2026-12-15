import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { McpReadScopeSchema } from "../mcp/schemas.js";
import { OauthErrorCodeSchema } from "./schemas.js";

/** Authorization server metadata (RFC 8414). */
export const OauthServerMetadataSchema = z.strictObject({
  issuer: z.url(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  revocation_endpoint: z.url(),
  scopes_supported: z.array(McpReadScopeSchema),
  response_types_supported: z.tuple([z.literal("code")]),
  grant_types_supported: z.tuple([z.literal("authorization_code"), z.literal("refresh_token")]),
  token_endpoint_auth_methods_supported: z.tuple([z.literal("none")]),
  revocation_endpoint_auth_methods_supported: z.tuple([z.literal("none")]),
  code_challenge_methods_supported: z.tuple([z.literal("S256")]),
  authorization_response_iss_parameter_supported: z.literal(true),
});
export type OauthServerMetadata = z.infer<typeof OauthServerMetadataSchema>;

export const OauthRedirectResponseSchema = z.strictObject({ redirectUrl: z.url() });
export type OauthRedirectResponse = z.infer<typeof OauthRedirectResponseSchema>;

/** Either ask the user, or return to the client with the error already in the URL. */
export const OauthAuthorizationResponseSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("consent"),
    client: z.strictObject({ id: UuidSchema, name: z.string() }),
    /** Show this to the user, so they can see where access is going. */
    redirectHost: z.string(),
    scopes: z.array(McpReadScopeSchema).min(1),
  }),
  OauthRedirectResponseSchema.extend({ outcome: z.literal("redirect") }),
]);
export type OauthAuthorizationResponse = z.infer<typeof OauthAuthorizationResponseSchema>;

export const OauthTokenResponseSchema = z.strictObject({
  access_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in: z.int().positive(),
  refresh_token: z.string(),
  scope: z.string(),
});
export type OauthTokenResponse = z.infer<typeof OauthTokenResponseSchema>;

/** OAuth clients expect this shape instead of the usual API error envelope. */
export const OauthErrorResponseSchema = z.strictObject({
  error: OauthErrorCodeSchema,
  error_description: z.string().optional(),
});
export type OauthErrorResponse = z.infer<typeof OauthErrorResponseSchema>;
