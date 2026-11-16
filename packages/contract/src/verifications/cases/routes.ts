import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../../common/headers.js";
import type { ContractGroup } from "../../common/http.js";
import {
  authenticatedErrorResponses,
  conflictErrorResponses,
  gatewayErrorResponses,
  requestErrorResponses,
} from "../../common/responses.js";
import {
  AcceptedVerificationCaseResponseSchema,
  HostedVerificationCaseResponseSchema,
  MerchantKybResponseSchema,
  StartVerificationCaseBodySchema,
  VerificationCaseCollectionParamsSchema,
  VerificationCaseParamsSchema,
} from "./schemas.js";

const access = { kind: "merchant", verifiedEmail: true, roles: ["owner", "admin"] } as const;
const errors = {
  ...authenticatedErrorResponses,
  ...conflictErrorResponses,
  ...gatewayErrorResponses,
};
export const verificationCasesContract = {
  start: {
    method: "POST",
    url: "/v1/merchants/:merchantId/verifications/cases",
    config: { access: { ...access, roles: ["owner", "admin"] } },
    schema: {
      operationId: "verificationCasesStart",
      tags: ["verifications"],
      summary: "Queue hosted business or personal verification",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: VerificationCaseCollectionParamsSchema,
      body: StartVerificationCaseBodySchema,
      response: { ...errors, 202: AcceptedVerificationCaseResponseSchema },
    },
  },
  get: {
    method: "GET",
    url: "/v1/merchants/:merchantId/verifications/cases/:verificationId",
    config: { access: { ...access, roles: ["owner", "admin"] } },
    schema: {
      operationId: "verificationCasesGet",
      tags: ["verifications"],
      summary: "Get case status and an unexpired hosted link",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: VerificationCaseParamsSchema,
      response: { ...errors, 200: HostedVerificationCaseResponseSchema },
    },
  },
  stream: {
    method: "GET",
    url: "/v1/merchants/:merchantId/verifications/cases/:verificationId/stream",
    config: {
      access: {
        ...access,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "verificationCasesStream",
      tags: ["verifications"],
      summary: "Stream hosted verification case status",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: VerificationCaseParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z
          .string()
          .describe("UTF-8 SSE stream containing VerificationCaseStreamEvent messages."),
      },
    },
  },
  kyb: {
    method: "GET",
    url: "/v1/merchants/:merchantId/verifications/kyb",
    config: { access: { ...access, roles: ["owner", "admin"] } },
    schema: {
      operationId: "merchantKybGet",
      tags: ["verifications"],
      summary: "Get merchant business verification state",
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: VerificationCaseCollectionParamsSchema,
      response: { ...errors, 200: MerchantKybResponseSchema },
    },
  },
  resubmit: {
    method: "POST",
    url: "/v1/merchants/:merchantId/verifications/cases/:verificationId/resubmit",
    config: { access: { ...access, roles: ["owner", "admin"] } },
    schema: {
      operationId: "verificationCasesResubmit",
      tags: ["verifications"],
      summary: "Request a new link for a correctable case",
      security: [{ sessionBearer: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: VerificationCaseParamsSchema,
      body: z.strictObject({}),
      response: { ...errors, 202: AcceptedVerificationCaseResponseSchema },
    },
  },
} satisfies ContractGroup;

export const verificationCallbacksContract = {
  receive: {
    method: "POST",
    url: "/webhooks/vove",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "verificationCallbacksReceive",
      tags: ["verifications"],
      summary: "Receive a signed verification-provider notification",
      security: [],
      // Original bytes are verified by the scoped raw-body handler.
      response: { ...requestErrorResponses, 204: z.null() },
    },
  },
} satisfies ContractGroup;
