import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { AccessPolicy, ContractGroup } from "../common/http.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import {
  AccountParamsSchema,
  CreatePotAccountBodySchema,
  ListAccountsQuerySchema,
  UpdatePotAccountBodySchema,
} from "./requests.js";
import {
  AccountBalanceResponseSchema,
  AccountListResponseSchema,
  AccountResponseSchema,
} from "./responses.js";

// Main and pot account management is session-only in this phase.
const readAccess = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin", "developer", "viewer"],
} satisfies AccessPolicy;

const writeAccess = {
  kind: "merchant",
  verifiedEmail: true,
  roles: ["owner", "admin"],
} satisfies AccessPolicy;

const security: Record<string, string[]>[] = [{ sessionBearer: [] }, { sessionCookie: [] }];

const mutationErrors = { ...authenticatedErrorResponses, ...conflictErrorResponses };

/**
 * Accounts are a merchant's Main and pot accounts. Outgoing destinations are
 * recipients; the former destination operations under this path are retired.
 */
export const accountsContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts",
    config: { access: readAccess },
    schema: {
      operationId: "accountsList",
      tags: ["accounts"],
      summary: "List Main and pot accounts",
      security,
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListAccountsQuerySchema,
      response: { ...authenticatedErrorResponses, 200: AccountListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts/:accountId",
    config: { access: readAccess },
    schema: {
      operationId: "accountsGet",
      tags: ["accounts"],
      summary: "Get a Main or pot account",
      security,
      headers: AuthorizationHeadersSchema,
      params: AccountParamsSchema,
      response: { ...authenticatedErrorResponses, 200: AccountResponseSchema },
    },
  },
  balance: {
    method: "GET",
    url: "/v1/merchants/:merchantId/accounts/:accountId/balance",
    config: { access: readAccess },
    schema: {
      operationId: "accountsBalance",
      tags: ["accounts"],
      summary: "Get an account's ledger balance",
      security,
      headers: AuthorizationHeadersSchema,
      params: AccountParamsSchema,
      response: { ...authenticatedErrorResponses, 200: AccountBalanceResponseSchema },
    },
  },
  createPot: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts",
    config: { access: writeAccess },
    schema: {
      operationId: "accountsCreatePot",
      tags: ["accounts"],
      summary: "Open a pot account with the partner",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: CreatePotAccountBodySchema,
      response: { ...mutationErrors, 201: AccountResponseSchema },
    },
  },
  updatePot: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/accounts/:accountId",
    config: { access: writeAccess },
    schema: {
      operationId: "accountsUpdatePot",
      tags: ["accounts"],
      summary: "Rename a pot account or change its target",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountParamsSchema,
      body: UpdatePotAccountBodySchema,
      response: { ...mutationErrors, 200: AccountResponseSchema },
    },
  },
  closePot: {
    method: "POST",
    url: "/v1/merchants/:merchantId/accounts/:accountId/close",
    config: { access: writeAccess },
    schema: {
      operationId: "accountsClosePot",
      tags: ["accounts"],
      summary: "Close an empty pot account with the partner",
      security,
      headers: AuthenticatedMutationHeadersSchema,
      params: AccountParamsSchema,
      body: EmptyBodySchema,
      response: { ...mutationErrors, 200: AccountResponseSchema },
    },
  },
} satisfies ContractGroup;
