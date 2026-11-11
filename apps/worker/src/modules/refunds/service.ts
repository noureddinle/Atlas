import { createRefundsProcessor } from "./processing.js";
import type { RefundsServiceOptions } from "./types.js";

export type {
  RefundProcessingOutcome,
  RefundProviderResult,
  RefundsServiceOptions,
} from "./types.js";

export function createRefundsService(options: RefundsServiceOptions) {
  return createRefundsProcessor(options);
}

export type RefundsService = ReturnType<typeof createRefundsService>;
