import { z } from "zod";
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

  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/transactions/stream",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "transactionsStream",
      tags: ["transactions"],
      summary: "Stream transaction-feed refresh hints",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z
          .string()
          .describe(
            "UTF-8 SSE stream containing TransactionsStreamEvent messages.",
          ),
      },
    },
  },
} satisfies ContractGroup;