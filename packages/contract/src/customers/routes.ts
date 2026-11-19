import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  EmptyBodySchema,
} from "../common/responses.js";
import { PaymentListResponseSchema } from "../payments/responses.js";
import {
  CreateCustomerBodySchema,
  CustomerParamsSchema,
  ListCustomerPaymentsQuerySchema,
  ListCustomersQuerySchema,
  UpdateCustomerBodySchema,
} from "./requests.js";
import {
  CustomerDetailsResponseSchema,
  CustomerListResponseSchema,
  CustomerResponseSchema,
} from "./responses.js";

export const customersContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/customers",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "customers:write",
      },
    },
    schema: {
      operationId: "customersCreate",
      tags: ["customers"],
      summary: "Create customer",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateCustomerBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: CustomerResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/customers",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "customers:read",
      },
    },
    schema: {
      operationId: "customersList",
      tags: ["customers"],
      summary: "List customers",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: ListCustomersQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: CustomerListResponseSchema,
      },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/customers/:customerId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "customers:read",
      },
    },
    schema: {
      operationId: "customersGet",
      tags: ["customers"],
      summary: "Get customer details",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: CustomerParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: CustomerDetailsResponseSchema,
      },
    },
  },
  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/customers/:customerId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "customers:write",
      },
    },
    schema: {
      operationId: "customersUpdate",
      tags: ["customers"],
      summary: "Update customer",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: CustomerParamsSchema,
      body: UpdateCustomerBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: CustomerResponseSchema,
      },
    },
  },
  anonymize: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/customers/:customerId/anonymize",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
        apiKeyPermission: "customers:write",
      },
    },
    schema: {
      operationId: "customersAnonymize",
      tags: ["customers"],
      summary: "Anonymize customer record",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: CustomerParamsSchema,
      body: EmptyBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: CustomerResponseSchema,
      },
    },
  },
  payments: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/customers/:customerId/payments",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payments:read",
      },
    },
    schema: {
      operationId: "customersPayments",
      tags: ["customers"],
      summary: "List customer payments",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: CustomerParamsSchema,
      querystring: ListCustomerPaymentsQuerySchema,
      response: {
        ...authenticatedErrorResponses,
        200: PaymentListResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
