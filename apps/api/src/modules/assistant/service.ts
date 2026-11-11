import type { AssistantClient } from "../../clients/index.js";
import type { AssistantAccess } from "./access.js";
import { createAssistantConversations } from "./conversations.js";
import { createAssistantToolCalls } from "./tool-calls.js";
import type { AssistantToolsService } from "./tools.js";

export interface AssistantServiceOptions {
  client: AssistantClient;
  access: AssistantAccess;
  tools: AssistantToolsService;
}

export function createAssistantService({ client, access, tools }: AssistantServiceOptions) {
  const conversations = createAssistantConversations({ client, access });
  const toolCalls = createAssistantToolCalls({ access, tools });

  return {
    chat: conversations.chat,
    createVoiceToken: conversations.createVoiceToken,
    executeTool: toolCalls.executeTool,
  };
}

export type AssistantService = ReturnType<typeof createAssistantService>;
