import { createPayoutsProcessor } from "./processing.js";
import type { PayoutsServiceOptions } from "./types.js";

export type {
  PayoutProcessingOutcome,
  PayoutProviderResult,
  PayoutsServiceOptions,
} from "./types.js";

export function createPayoutsService(options: PayoutsServiceOptions) {
  return createPayoutsProcessor(options);
}
export type PayoutsService = ReturnType<typeof createPayoutsService>;
