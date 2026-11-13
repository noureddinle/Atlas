import { createVerificationsProcessor } from "./processing.js";
import type { VerificationsServiceOptions } from "./types.js";

export type {
  AccountVerificationDispatch,
  AccountVerificationProviderResult,
  VerificationProcessingOutcome,
  VerificationsServiceOptions,
} from "./types.js";
export function createVerificationsService(options: VerificationsServiceOptions) {
  return createVerificationsProcessor(options);
}
export type VerificationsService = ReturnType<typeof createVerificationsService>;
