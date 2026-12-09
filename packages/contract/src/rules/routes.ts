import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  authenticatedErrorResponses,
  type ContractGroup,
  conflictErrorResponses,
  EmptyBodySchema,
  MerchantParamsSchema,
} from "../common/index.js";
import { ListMoneyRulesQuerySchema, MoneyRuleParamsSchema } from "./requests.js";
import { MoneyRuleListResponseSchema, MoneyRuleResponseSchema } from "./responses.js";

// Session-only: enabled rules move money without further confirmation.
export const moneyRulesContract = {
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/money-rules",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "moneyRulesList",
      tags: ["money-rules"],
      summary: "List money rules",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantParamsSchema,
      querystring: ListMoneyRulesQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: MoneyRuleListResponseSchema,
      },
    },
  },

  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/money-rules/:ruleId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "moneyRulesGet",
      tags: ["money-rules"],
      summary: "Get a money rule and its current state",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MoneyRuleParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: MoneyRuleResponseSchema,
      },
    },
  },

  disable: {
    method: "POST",
    url: "/v1/merchants/:merchantId/money-rules/:ruleId/disable",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "moneyRulesDisable",
      tags: ["money-rules"],
      summary: "Disable a money rule",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MoneyRuleParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: MoneyRuleResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
