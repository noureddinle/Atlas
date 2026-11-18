import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses, conflictErrorResponses } from "../common/responses.js";
import { ChatBodySchema, ChatRunParamsSchema, CreateChatRunBodySchema } from "./requests.js";
import { ChatResponseSchema, ChatRunResponseSchema } from "./responses.js";

export const chatContract = {
  createRun: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/chat/runs",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "chatRunsCreate",
      tags: ["chat"],
      summary: "Queue a chat request",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: CreateChatRunBodySchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        202: ChatRunResponseSchema,
      },
    },
  },
  getRun: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/chat/runs/:chatRunId",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "chatRunsGet",
      tags: ["chat"],
      summary: "Get your chat run and result",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: ChatRunParamsSchema,
      response: { ...authenticatedErrorResponses, 200: ChatRunResponseSchema },
    },
  },
  streamRun: {
    method: "GET",
    url: "/v1/merchants/:merchantId/:mode/chat/runs/:chatRunId/events",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "chatRunsStream",
      tags: ["chat"],
      summary: "Stream your chat run status and result",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: ChatRunParamsSchema,
      responseContentTypes: {
        200: "text/event-stream",
      },
      response: {
        ...authenticatedErrorResponses,
        200: z.string().describe("UTF-8 SSE stream containing ChatRunStreamEvent messages."),
      },
    },
  },
  chat: {
    method: "POST",
    url: "/v1/merchants/:merchantId/:mode/chat/messages",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin", "developer", "viewer"],
      },
    },
    schema: {
      operationId: "chat",
      tags: ["chat"],
      summary: "Chat",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: ChatBodySchema,
      response: { ...authenticatedErrorResponses, 200: ChatResponseSchema },
    },
  },
} satisfies ContractGroup;
