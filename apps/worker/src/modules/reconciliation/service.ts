import { createReconciliationProcessor } from "./processing.js";
import type { ReconciliationServiceOptions } from "./types.js";

export type { ProviderReconciliationStatement, ReconciliationServiceOptions } from "./types.js";
export function createReconciliationService(options: ReconciliationServiceOptions) {
  return createReconciliationProcessor(options);
}
export type ReconciliationService = ReturnType<typeof createReconciliationService>;
