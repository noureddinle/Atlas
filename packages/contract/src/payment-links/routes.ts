import { errorResponseSchema } from "../common/errors.js";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
  PublicMutationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  requestErrorResponses,
} from "../common/responses.js";
import {
  CreatePaymentLinkBodySchema,
  OpenPaymentLinkBodySchema,
  PaymentLinkParamsSchema,
  PublicPaymentLinkParamsSchema,
  UpdatePaymentLinkBodySchema,
} from "./requests.js";
import {
  OpenPaymentLinkResponseSchema,
  PaymentLinkListResponseSchema,
  PaymentLinkResponseSchema,
  PublicPaymentLinkResponseSchema,
} from "./responses.js";

export const paymentLinksContract = {
  create: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/payment-links",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "payment_links:write",
      },
    },
    schema: {
      operationId: "paymentLinksCreate",
      tags: ["payment-links"],
      summary: "Create",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreatePaymentLinkBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        201: PaymentLinkResponseSchema,
      },
    },
  },
  list: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payment-links",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payment_links:read",
      },
    },
    schema: {
      operationId: "paymentLinksList",
      tags: ["payment-links"],
      summary: "List",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      querystring: PaginationQuerySchema,
      response: { ...authenticatedErrorResponses, 200: PaymentLinkListResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/payment-links/:paymentLinkId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
        apiKeyPermission: "payment_links:read",
      },
    },
    schema: {
      operationId: "paymentLinksGet",
      tags: ["payment-links"],
      summary: "Get",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthorizationHeadersSchema,
      params: PaymentLinkParamsSchema,
      response: {
        ...authenticatedErrorResponses,
        200: PaymentLinkResponseSchema,
      },
    },
  },
  update: {
    method: "PATCH",
    url: "/v1/merchants/:merchantId/:mode/payment-links/:paymentLinkId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer"],
        apiKeyPermission: "payment_links:write",
      },
    },
    schema: {
      operationId: "paymentLinksUpdate",
      tags: ["payment-links"],
      summary: "Update",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }, { merchantApiKey: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: PaymentLinkParamsSchema,
      body: UpdatePaymentLinkBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: PaymentLinkResponseSchema,
      },
    },
  },
  publicGet: {
    method: "GET",
    url: "/v1/public/payment-links/:slug",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "paymentLinksPublicGet",
      tags: ["payment-links"],
      summary: "Public get",
      security: [],
      params: PublicPaymentLinkParamsSchema,
      response: {
        ...requestErrorResponses,
        404: errorResponseSchema("not_found"),
        200: PublicPaymentLinkResponseSchema,
      },
    },
  },
  openCheckout: {
    method: "POST",
    url: "/v1/public/payment-links/:slug/checkout",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "paymentLinksOpenCheckout",
      tags: ["payment-links"],
      summary: "Open checkout",
      security: [],
      headers: PublicMutationHeadersSchema,
      params: PublicPaymentLinkParamsSchema,
      body: OpenPaymentLinkBodySchema,
      response: {
        ...requestErrorResponses,
        ...conflictErrorResponses,
        404: errorResponseSchema("not_found"),
        201: OpenPaymentLinkResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
