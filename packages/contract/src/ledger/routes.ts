import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import { WalletParamsSchema } from "../wallets/requests.js";
import { LedgerTransactionParamsSchema } from "./requests.js";
import {
  LedgerTransactionListResponseSchema,
  LedgerTransactionResponseSchema,
  WalletLedgerEntryListResponseSchema,
} from "./responses.js";

export const ledgerContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/ledger/transactions",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "ledgerList",
      tags: ["ledger"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: LedgerTransactionListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/ledger/transactions/:transactionId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "ledgerGet",
      tags: ["ledger"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: LedgerTransactionParamsSchema,
      response: { ...authenticatedErrorResponses, 200: LedgerTransactionResponseSchema },
    },
  },
  walletEntries: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/wallets/:walletId/entries",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "wallets:read",
      },
    },
    schema: {
      operationId: "ledgerWalletEntries",
      tags: ["ledger"],
      summary: "Wallet entries",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: WalletParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: WalletLedgerEntryListResponseSchema },
    },
  },
} satisfies ContractGroup;
