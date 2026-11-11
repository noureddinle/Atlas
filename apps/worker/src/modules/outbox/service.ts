import type { OutboxServiceOptions } from "./processing.js";
import { createOutboxProcessor } from "./processing.js";

export type { OutboxServiceOptions } from "./processing.js";

export function createOutboxService(options: OutboxServiceOptions) {
  return createOutboxProcessor(options);
}

export type OutboxService = ReturnType<typeof createOutboxService>;
