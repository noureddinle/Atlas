import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../../common/headers.js";
import type { ContractGroup } from "../../common/http.js";
import { PaginationQuerySchema } from "../../common/pagination.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  gatewayErrorResponses,
} from "../../common/responses.js";
import {
  RecipientVerificationCollectionParamsSchema,
  RecipientVerificationParamsSchema,
  StartRecipientVerificationBodySchema,
} from "./requests.js";
import {
  RecipientVerificationListResponseSchema,
  RecipientVerificationResponseSchema,
} from "./responses.js";

export const recipientVerificationsContract = {
  start: {
    method: "POST",
    url: "/v1/merchants/:merchantId/recipients/:recipientId/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "recipientVerificationsStart",
      tags: ["recipient-verifications"],
      summary: "Start",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: RecipientVerificationCollectionParamsSchema,
      body: StartRecipientVerificationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        ...gatewayErrorResponses,
        201: RecipientVerificationResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/recipients/:recipientId/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "recipientVerificationsList",
      tags: ["recipient-verifications"],
      summary: "List",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: RecipientVerificationCollectionParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: RecipientVerificationListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/recipients/:recipientId/verifications/:verificationId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "recipientVerificationsGet",
      tags: ["recipient-verifications"],
      summary: "Get",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: RecipientVerificationParamsSchema,
      response: { ...authenticatedErrorResponses, 200: RecipientVerificationResponseSchema },
    },
  },
} satisfies ContractGroup;
