import { AuthorizationHeadersSchema } from "../common/headers.js";
import type { ContractGroup } from "../common/http.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { authenticatedErrorResponses } from "../common/responses.js";
import { AssistantChatBodySchema } from "./requests.js";
import { AssistantChatResponseSchema } from "./responses.js";

export const assistantContract = {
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
      security: [{ sessionBearer: [] }],
      headers: AuthorizationHeadersSchema,
      params: MerchantModeParamsSchema,
      body: AssistantChatBodySchema,
      response: { ...authenticatedErrorResponses, 200: AssistantChatResponseSchema },
    },
  },
} satisfies ContractGroup;
