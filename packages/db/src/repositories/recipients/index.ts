export { confirmRecipient, issueRecipientConfirmationChallenge } from "./challenges.js";
export { createRecipient, disableRecipient } from "./commands.js";
export { RecipientError } from "./errors.js";
export {
  findRecipientById,
  findRecipientCredentialsById,
  listRecipients,
  lockRecipientById,
} from "./queries.js";
export type {
  ConfirmRecipientInput,
  CreateRecipientInput,
  DisableRecipientInput,
  IssueRecipientChallengeInput,
  ListRecipientsInput,
  Recipient,
  RecipientChallenge,
  RecipientCommandResult,
  RecipientCredentials,
  RecipientPage,
  RecipientScope,
  RecipientStatus,
  RecipientTarget,
} from "./types.js";
