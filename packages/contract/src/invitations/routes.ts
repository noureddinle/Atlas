import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  AcknowledgedResponseSchema,
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import { MembershipResponseSchema } from "../memberships/responses.js";
import {
  AcceptInvitationBodySchema,
  CreateInvitationBodySchema,
  InvitationParamsSchema,
} from "./requests.js";
import { InvitationListResponseSchema, InvitationResponseSchema } from "./responses.js";

export const invitationsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/invitations",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } },
    schema: {
      operationId: "invitationsCreate",
      tags: ["invitations"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateInvitationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: InvitationResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/invitations",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "invitationsList",
      tags: ["invitations"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: InvitationListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/invitations/:invitationId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "invitationsGet",
      tags: ["invitations"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: InvitationParamsSchema,
      response: { ...authenticatedErrorResponses, 200: InvitationResponseSchema },
    },
  },
  revoke: {
    method: "POST",
    url: "/v1/merchants/:merchantId/invitations/:invitationId/revoke",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } },
    schema: {
      operationId: "invitationsRevoke",
      tags: ["invitations"],
      summary: "Revoke",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvitationParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: InvitationResponseSchema,
      },
    },
  },
  resend: {
    method: "POST",
    url: "/v1/merchants/:merchantId/invitations/:invitationId/resend",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } },
    schema: {
      operationId: "invitationsResend",
      tags: ["invitations"],
      summary: "Resend",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: InvitationParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        202: AcknowledgedResponseSchema,
      },
    },
  },
  accept: {
    method: "POST",
    url: "/v1/invitations/accept",
    config: { access: { kind: "session", verifiedEmail: true } },
    schema: {
      operationId: "invitationsAccept",
      tags: ["invitations"],
      summary: "Accept",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      body: AcceptInvitationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MembershipResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
