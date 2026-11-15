import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  DeletedResponseSchema,
} from "../common/responses.js";
import {
  AddMemberBodySchema,
  ChangeMemberRoleBodySchema,
  MembershipParamsSchema,
  RemoveMemberBodySchema,
} from "./requests.js";
import { MembershipListResponseSchema, MembershipResponseSchema } from "./responses.js";

export const membershipsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/members",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "membershipsList",
      tags: ["memberships"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: MembershipListResponseSchema },
    },
  },
  add: {
    method: "POST",
    url: "/v1/merchants/:merchantId/members",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } },
    schema: {
      operationId: "membershipsAdd",
      tags: ["memberships"],
      summary: "Add",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: AddMemberBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: MembershipResponseSchema,
      },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/members/:userId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "membershipsGet",
      tags: ["memberships"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MembershipParamsSchema,
      response: { ...authenticatedErrorResponses, 200: MembershipResponseSchema },
    },
  },
  changeRole: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/members/:userId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } },
    schema: {
      operationId: "membershipsChangeRole",
      tags: ["memberships"],
      summary: "Change role",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MembershipParamsSchema,
      body: ChangeMemberRoleBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MembershipResponseSchema,
      },
    },
  },
  remove: {
    method: "DELETE",
    url: "/v1/merchants/:merchantId/members/:userId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner"] } },
    schema: {
      operationId: "membershipsRemove",
      tags: ["memberships"],
      summary: "Remove",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MembershipParamsSchema,
      body: RemoveMemberBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: DeletedResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
