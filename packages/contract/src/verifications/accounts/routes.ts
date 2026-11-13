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
  AccountVerificationCollectionParamsSchema,
  AccountVerificationParamsSchema,
  StartAccountVerificationBodySchema,
} from "./requests.js";
import {
  AccountVerificationListResponseSchema,
  AccountVerificationResponseSchema,
} from "./responses.js";

export const accountVerificationsContract = {
  start: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/accounts/:accountId/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountVerificationsStart",
      tags: ["account-verifications"],
      summary: "Start",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountVerificationCollectionParamsSchema,
      body: StartAccountVerificationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        ...gatewayErrorResponses,
        201: AccountVerificationResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/accounts/:accountId/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountVerificationsList",
      tags: ["account-verifications"],
      summary: "List",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: AccountVerificationCollectionParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: AccountVerificationListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/accounts/:accountId/verifications/:verificationId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "accountVerificationsGet",
      tags: ["account-verifications"],
      summary: "Get",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: AccountVerificationParamsSchema,
      response: { ...authenticatedErrorResponses, 200: AccountVerificationResponseSchema },
    },
  },
} satisfies ContractGroup;
