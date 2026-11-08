import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import {
  BankAccountParamsSchema,
  CreateBankAccountBodySchema,
  ListBankAccountsQuerySchema,
} from "./requests.js";
import { BankAccountListResponseSchema, BankAccountResponseSchema } from "./responses.js";

export const bankAccountsContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/bank-accounts",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankAccountsCreate",
      tags: ["bank-accounts"],
      summary: "Create",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreateBankAccountBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: BankAccountResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/bank-accounts",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankAccountsList",
      tags: ["bank-accounts"],
      summary: "List",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListBankAccountsQuerySchema,
      response: { ...authenticatedErrorResponses, 200: BankAccountListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/bank-accounts/:bankAccountId",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankAccountsGet",
      tags: ["bank-accounts"],
      summary: "Get",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: BankAccountParamsSchema,
      response: { ...authenticatedErrorResponses, 200: BankAccountResponseSchema },
    },
  },
  setDefault: {
    method: "POST",
    url: "/v1/merchants/:merchantId/bank-accounts/:bankAccountId/default",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankAccountsSetDefault",
      tags: ["bank-accounts"],
      summary: "Set default",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: BankAccountParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: BankAccountResponseSchema,
      },
    },
  },
  disable: {
    method: "POST",
    url: "/v1/merchants/:merchantId/bank-accounts/:bankAccountId/disable",
    config: { access: { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } },
    schema: {
      operationId: "bankAccountsDisable",
      tags: ["bank-accounts"],
      summary: "Disable",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: BankAccountParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: BankAccountResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
