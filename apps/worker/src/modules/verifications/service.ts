import { createVerificationsProcessor } from "./processing.js";
import type { VerificationsServiceOptions } from "./types.js";

export type {
  BankVerificationDispatch,
  BankVerificationProviderResult,
  VerificationProcessingOutcome,
  VerificationsServiceOptions,
} from "./types.js";
export function createVerificationsService(options: VerificationsServiceOptions) {
  return createVerificationsProcessor(options);
}
export type VerificationsService = ReturnType<typeof createVerificationsService>;
