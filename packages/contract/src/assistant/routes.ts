import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import {
  AssistantChatBodySchema,
  AssistantJobParamsSchema,
  CreateAssistantJobBodySchema,
} from "./requests.js";
import { AssistantChatResponseSchema, AssistantJobResponseSchema } from "./responses.js";

export const assistantContract = {
  createJob: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/assistant/jobs",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "assistantJobsCreate",
      tags: ["assistant"],
      summary: "Queue an assistant request",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateAssistantJobBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        202: AssistantJobResponseSchema,
      },
    },
  },
  getJob: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/assistant/jobs/:assistantJobId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "assistantJobsGet",
      tags: ["assistant"],
      summary: "Get your assistant job and result",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: AssistantJobParamsSchema,
      response: { ...authenticatedErrorResponses, 200: AssistantJobResponseSchema },
    },
  },
  streamJob: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/assistant/jobs/:assistantJobId/events",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "assistantJobsStream",
      tags: ["assistant"],
      summary: "Stream your assistant job status and result",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: AssistantJobParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing AssistantJobStreamEvent messages."),
      },
    },
  },
  chat: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/assistant/chat",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "assistantChat",
      tags: ["assistant"],
      summary: "Chat",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: AssistantChatBodySchema,
      response: { ...authenticatedErrorResponses, 200: AssistantChatResponseSchema },
    },
  },
} satisfies ContractGroup;
