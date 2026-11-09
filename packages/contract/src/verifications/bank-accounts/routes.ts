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
  BankVerificationCollectionParamsSchema,
  BankVerificationParamsSchema,
  StartBankVerificationBodySchema,
} from "./requests.js";
import { BankVerificationListResponseSchema, BankVerificationResponseSchema } from "./responses.js";

export const bankVerificationsContract = {
  start: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/bank-accounts/:bankAccountId/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankVerificationsStart",
      tags: ["bank-verifications"],
      summary: "Start",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: BankVerificationCollectionParamsSchema,
      body: StartBankVerificationBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        ...gatewayErrorResponses,
        201: BankVerificationResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/bank-accounts/:bankAccountId/verifications",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankVerificationsList",
      tags: ["bank-verifications"],
      summary: "List",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: BankVerificationCollectionParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: BankVerificationListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/bank-accounts/:bankAccountId/verifications/:verificationId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankVerificationsGet",
      tags: ["bank-verifications"],
      summary: "Get",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: BankVerificationParamsSchema,
      response: { ...authenticatedErrorResponses, 200: BankVerificationResponseSchema },
    },
  },
} satisfies ContractGroup;
