export {
  claimMainAccountOpening,
  confirmMainAccountOpeningActivated,
  confirmMainAccountOpeningFailed,
  recordMainAccountOpeningSubmission,
  rejectMainAccountOpeningBeforeDispatch,
} from "./commands.js";
export { MainAccountOpeningError, MainAccountOpeningOutcomeConflictError } from "./errors.js";
export {
  findMainAccountOpeningById,
  findMainAccountOpeningsByApplications,
} from "./queries.js";
export type { ListRecoverableMainAccountOpeningsInput } from "./recovery.js";
export { listRecoverableMainAccountOpenings } from "./recovery.js";
export type {
  ConfirmMainAccountOpeningActivatedInput,
  MainAccountOpening,
  MainAccountOpeningClaim,
  MainAccountOpeningCommandResult,
  MainAccountOpeningInput,
  MainAccountOpeningTarget,
  PaymentProviderMainAccountOpeningResultInput,
  RecordMainAccountOpeningSubmissionInput,
} from "./types.js";
