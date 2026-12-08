import type { ResourceChangeSource } from "@atlas/infra";
import type { ChatClient } from "../../clients/index.js";
import type { ChatAccess } from "./access.js";
import { createChatConversations } from "./conversations.js";
import { type ChatReadServiceOptions, createChatReadService } from "./reads.js";
import { createChatStreamService } from "./stream.js";
import { createChatToolCalls } from "./tools/calls.js";
import type { ChatToolsService } from "./tools/reads.js";
import type { ChatWriteServiceOptions } from "./writes.js";
import { createChatWriteService } from "./writes.js";

export interface ChatServiceOptions extends ChatWriteServiceOptions, ChatReadServiceOptions {
  client: ChatClient;
  access: ChatAccess;
  tools: ChatToolsService;
  changes?: ResourceChangeSource;
}

export function createChatService(options: ChatServiceOptions) {
  const { db, client, access, tools } = options;
  const conversations = createChatConversations({ client, access });
  const toolCalls = createChatToolCalls({ db, access, tools });
  const reads = createChatReadService(options);
  const writes = createChatWriteService({ ...options, getRunAction: reads.getRunAction });
  const streams = createChatStreamService({
    ...reads,
    ...(options.changes ? { changes: options.changes } : {}),
  });

  return {
    chat: conversations.chat,
    createVoiceToken: conversations.createVoiceToken,
    executeTool: toolCalls.executeTool,
    createRun: writes.createRun,
    getRun: reads.getRun,
    getRunAction: reads.getRunAction,
    streamRun: streams.streamRun,
    enableMoneyRule: writes.enableMoneyRule,
  };
}

export type ChatService = Omit<ReturnType<typeof createChatService>, "getRunAction">;
