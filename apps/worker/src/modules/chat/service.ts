import type { ChatServiceOptions } from "./processing.js";
import { createChatProcessor } from "./processing.js";

export type { ChatServiceOptions } from "./processing.js";

export function createChatService(options: ChatServiceOptions) {
  return createChatProcessor(options);
}

export type ChatService = ReturnType<typeof createChatService>;
