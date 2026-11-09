import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../../common/headers.js";
import type { ContractGroup } from "../../common/http.js";
import { PaginationQuerySchema } from "../../common/pagination.js";
import { MerchantModeParamsSchema } from "../../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  gatewayErrorResponses,
} from "../../common/responses.js";
import { StartVerificationBodySchema, VerificationParamsSchema } from "./requests.js";
import {
  StartVerificationResponseSchema,
  VerificationListResponseSchema,
  VerificationResponseSchema,
} from "./responses.js";

export const verificationsContract = {
  start: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "verificationsStart",
      tags: ["verifications"],
      summary: "Start",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: StartVerificationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        ...gatewayErrorResponses,
        201: StartVerificationResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "verificationsList",
      tags: ["verifications"],
      summary: "List",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: VerificationListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/verifications/:verificationId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "verificationsGet",
      tags: ["verifications"],
      summary: "Get",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: VerificationParamsSchema,
      response: { ...authenticatedErrorResponses, 200: VerificationResponseSchema },
    },
  },
} satisfies ContractGroup;
