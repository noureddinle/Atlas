import { z } from "zod";
import {
  AuthenticatedMutationHeadersSchema,
  AuthorizationHeadersSchema,
} from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  AcknowledgedResponseSchema,
  authenticatedErrorResponses,
  conflictErrorResponses,
} from "../common/responses.js";
import { ChatWorkerLeaseSchema, ChatWorkerStartResponseSchema } from "./internal.js";
import { ChatBodySchema, ChatRunParamsSchema, CreateChatRunBodySchema } from "./requests.js";
import {
  ChatResponseSchema,
  ChatRunResponseSchema,
  EnableChatMoneyRuleResponseSchema,
} from "./responses.js";
import { ChatActionRefSchema } from "./schemas.js";
import { ChatRunProgressEventSchema } from "./stream.js";

const chatWorkerHeadersSchema = z.looseObject({
  "x-internal-secret": z.string().regex(/^[!-~]{32,256}$/),
});

export const chatContract = {
  createRun: {
    method: "POST",
    url: "/v1/merchants/:merchantId/chat/runs",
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
      params: MerchantParamsSchema,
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
    url: "/v1/merchants/:merchantId/chat/runs/:chatRunId",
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
    url: "/v1/merchants/:merchantId/chat/runs/:chatRunId/events",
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
  enableMoneyRule: {
    method: "POST",
    url: "/v1/merchants/:merchantId/chat/money-rules/enable",
    config: {
      access: {
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      },
    },
    schema: {
      operationId: "chatMoneyRulesEnable",
      tags: ["chat"],
      summary: "Enable an earmark rule proposed in chat",
      security: [{ sessionBearer: [] }, { sessionCookie: [] }],
      headers: AuthenticatedMutationHeadersSchema,
      params: MerchantParamsSchema,
      body: ChatActionRefSchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: EnableChatMoneyRuleResponseSchema,
      },
    },
  },
  chat: {
    method: "POST",
    url: "/v1/merchants/:merchantId/chat/messages",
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
      params: MerchantParamsSchema,
      body: ChatBodySchema,
      response: { ...authenticatedErrorResponses, 200: ChatResponseSchema },
    },
  },
} satisfies ContractGroup;

export const chatWorkerContract = {
  start: {
    method: "POST",
    url: "/internal/chat/runs/start",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "chatWorkerStart",
      tags: ["chat"],
      summary: "Load a claimed chat run for the worker",
      security: [],
      headers: chatWorkerHeadersSchema,
      body: ChatWorkerLeaseSchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: ChatWorkerStartResponseSchema,
      },
    },
  },
  progress: {
    method: "POST",
    url: "/internal/chat/runs/progress",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "chatWorkerProgress",
      tags: ["chat"],
      summary: "Publish progress for a claimed chat run",
      security: [],
      headers: chatWorkerHeadersSchema,
      body: ChatWorkerLeaseSchema.extend(
        ChatRunProgressEventSchema.shape.data.pick({ sequence: true, text: true }).shape,
      ),
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        200: AcknowledgedResponseSchema,
      },
    },
  },
} satisfies ContractGroup;
