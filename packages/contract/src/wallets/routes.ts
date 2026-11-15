import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import { WalletParamsSchema } from "./requests.js";
import {
  WalletBalanceResponseSchema,
  WalletLimitsResponseSchema,
  WalletListResponseSchema,
  WalletResponseSchema,
} from "./responses.js";

export const walletsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/wallets",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "wallets:read",
      },
    },
    schema: {
      operationId: "walletsList",
      tags: ["wallets"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: WalletListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/wallets/:walletId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "wallets:read",
      },
    },
    schema: {
      operationId: "walletsGet",
      tags: ["wallets"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WalletParamsSchema,
      response: { ...authenticatedErrorResponses, 200: WalletResponseSchema },
    },
  },
  balance: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/wallets/:walletId/balance",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "wallets:read",
      },
    },
    schema: {
      operationId: "walletsBalance",
      tags: ["wallets"],
      summary: "Balance",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WalletParamsSchema,
      response: { ...authenticatedErrorResponses, 200: WalletBalanceResponseSchema },
    },
  },
  limits: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/wallets/:walletId/limits",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "wallets:read",
      },
    },
    schema: {
      operationId: "walletsLimits",
      tags: ["wallets"],
      summary: "Limits",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WalletParamsSchema,
      response: { ...authenticatedErrorResponses, 200: WalletLimitsResponseSchema },
    },
  },
} satisfies ContractGroup;
