import type { AssistantServiceOptions } from "./processing.js";
import { createAssistantProcessor } from "./processing.js";

export type { AssistantServiceOptions } from "./processing.js";

export function createAssistantService(options: AssistantServiceOptions) {
  return createAssistantProcessor(options);
}

export type AssistantService = ReturnType<typeof createAssistantService>;
