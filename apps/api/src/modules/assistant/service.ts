import type { ResourceChangeSource } from "@software/infra";
import type { AssistantClient } from "../../clients/index.js";
import type { AssistantAccess } from "./access.js";
import { createAssistantConversations } from "./conversations.js";
import { type AssistantReadServiceOptions, createAssistantReadService } from "./reads.js";
import { createAssistantStreamService } from "./stream.js";
import { createAssistantToolCalls } from "./tool-calls.js";
import type { AssistantToolsService } from "./tools.js";
import type { AssistantWriteServiceOptions } from "./writes.js";
import { createAssistantWriteService } from "./writes.js";

export interface AssistantServiceOptions
  extends AssistantWriteServiceOptions,
    AssistantReadServiceOptions {
  client: AssistantClient;
  access: AssistantAccess;
  tools: AssistantToolsService;
  changes?: ResourceChangeSource;
}

export function createAssistantService(options: AssistantServiceOptions) {
  const { client, access, tools } = options;
  const conversations = createAssistantConversations({ client, access });
  const toolCalls = createAssistantToolCalls({ access, tools });
  const reads = createAssistantReadService(options);
  const writes = createAssistantWriteService(options);
  const streams = createAssistantStreamService({
    ...reads,
    ...(options.changes ? { changes: options.changes } : {}),
  });

  return {
    chat: conversations.chat,
    createVoiceToken: conversations.createVoiceToken,
    executeTool: toolCalls.executeTool,
    createJob: writes.createJob,
    getJob: reads.getJob,
    streamJob: streams.streamJob,
  };
}

export type AssistantService = ReturnType<typeof createAssistantService>;
