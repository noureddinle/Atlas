import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { AccessPolicy, ContractGroup } from "../common/http.js";
import {
  authenticatedErrorResponses,
  EmptyBodySchema,
  requestErrorResponses,
} from "../common/responses.js";
import {
  DecideOauthAuthorizationBodySchema,
  OauthAuthorizationQuerySchema,
  OauthRevokeBodySchema,
  OauthTokenBodySchema,
} from "./requests.js";
import {
  OauthAuthorizationResponseSchema,
  OauthErrorResponseSchema,
  OauthRedirectResponseSchema,
  OauthServerMetadataSchema,
  OauthTokenResponseSchema,
} from "./responses.js";

const consentAccess = { kind: "session", verifiedEmail: true } satisfies AccessPolicy;
const consentSecurity: Record<string, string[]>[] = [{ sessionBearer: [] }, { sessionCookie: [] }];

const oauthErrorResponses = {
  400: OauthErrorResponseSchema,
  429: OauthErrorResponseSchema,
  500: OauthErrorResponseSchema,
  503: OauthErrorResponseSchema,
};

/**
 * The web app hosts the consent page and calls `authorization` and `decide` with the
 * user's session. MCP clients call the other routes directly.
 */
export const oauthContract = {
  metadata: {
    method: "GET",
    url: "/.well-known/oauth-authorization-server",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "oauthMetadata",
      tags: ["oauth"],
      summary: "Describe the authorization server",
      security: [],
      response: { ...requestErrorResponses, 200: OauthServerMetadataSchema },
    },
  },
  authorization: {
    method: "GET",
    url: "/v1/oauth/authorization",
    config: { access: consentAccess },
    schema: {
      operationId: "oauthAuthorization",
      tags: ["oauth"],
      summary: "Check an authorization request before asking for consent",
      security: consentSecurity,
      headers: AuthorizationHeadersSchema,
      querystring: OauthAuthorizationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: OauthAuthorizationResponseSchema },
    },
  },
  decide: {
    method: "POST",
    url: "/v1/oauth/authorization",
    config: { access: consentAccess },
    schema: {
      operationId: "oauthDecide",
      tags: ["oauth"],
      summary: "Approve or deny an authorization request",
      security: consentSecurity,
      headers: AuthorizationHeadersSchema,
      body: DecideOauthAuthorizationBodySchema,
      response: { ...authenticatedErrorResponses, 200: OauthRedirectResponseSchema },
    },
  },
  token: {
    method: "POST",
    url: "/oauth/token",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "oauthToken",
      tags: ["oauth"],
      summary: "Exchange a code or refresh token for new tokens",
      security: [],
      consumes: ["application/x-www-form-urlencoded"],
      body: OauthTokenBodySchema,
      response: { ...oauthErrorResponses, 200: OauthTokenResponseSchema },
    },
  },
  revoke: {
    method: "POST",
    url: "/oauth/revoke",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "oauthRevoke",
      tags: ["oauth"],
      summary: "Disconnect a client using one of its tokens",
      security: [],
      consumes: ["application/x-www-form-urlencoded"],
      body: OauthRevokeBodySchema,
      response: { ...oauthErrorResponses, 200: EmptyBodySchema },
    },
  },
} satisfies ContractGroup;
