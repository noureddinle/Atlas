import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import {
  ListTransactionsQuerySchema,
  TransactionParamsSchema,
} from "./requests.js";
import {
  TransactionListResponseSchema,
  TransactionResponseSchema,
} from "./responses.js";

export const transactionsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/transactions",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "transactionsList",
      tags: ["transactions"],
      summary: "List business transactions",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListTransactionsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: TransactionListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/transactions/:kind/:resourceId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "transactionsGet",
      tags: ["transactions"],
      summary: "Get a business transaction",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: TransactionParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: TransactionResponseSchema,
      },
    },
  },
} satisfies ContractGroup;