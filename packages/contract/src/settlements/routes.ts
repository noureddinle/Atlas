import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import { SettlementParamsSchema } from "./requests.js";
import {
  SettlementLineListResponseSchema,
  SettlementListResponseSchema,
  SettlementResponseSchema,
} from "./responses.js";

export const settlementsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/settlements",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "settlementsList",
      tags: ["settlements"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: SettlementListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/settlements/:settlementId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "settlementsGet",
      tags: ["settlements"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: SettlementParamsSchema,
      response: { ...authenticatedErrorResponses, 200: SettlementResponseSchema },
    },
  },
  lines: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/settlements/:settlementId/lines",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "settlementsLines",
      tags: ["settlements"],
      summary: "Lines",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: SettlementParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: SettlementLineListResponseSchema },
    },
  },
} satisfies ContractGroup;
