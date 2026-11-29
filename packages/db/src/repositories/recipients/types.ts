import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { recipientColumns } from "./columns.js";

type RecipientRow = Selectable<Database["accounts"]>;

export type Recipient = Pick<RecipientRow, (typeof recipientColumns)[number]>;

export type RecipientCredentials = Recipient & Pick<RecipientRow, "rib_encrypted">;

export type RecipientStatus = Recipient["recipient_status"];

export interface RecipientScope {
  merchant_id: string;
}

export interface RecipientTarget extends RecipientScope {
  recipient_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateRecipientInput extends RecipientTarget, Audited {
  display_name: string;
  holder_name: string;
  bank_name: string | null;
  /** Ciphertext bound to this merchant and recipient id. */
  rib_encrypted: Buffer;
  rib_last4: string;
}

export interface ListRecipientsInput extends RecipientScope {
  status?: RecipientStatus;
  limit?: number;
  after_recipient_id?: string;
}

export interface RecipientPage {
  items: Recipient[];
  next_cursor: string | null;
}

export interface IssueRecipientChallengeInput extends RecipientTarget, Audited {
  /** The owner or admin who may consume this challenge. */
  user_id: string;
  /** SHA-256 digest of the high-entropy token returned once to that user. */
  token_hash: Buffer;
  ttl_seconds: number;
}

export interface RecipientChallenge {
  id: string;
  recipient_id: string;
  expires_at: Date;
}

export interface ConfirmRecipientInput extends RecipientTarget, Audited {
  user_id: string;
  token_hash: Buffer;
}

export type DisableRecipientInput = RecipientTarget & Audited;

export interface RecipientCommandResult {
  recipient: Recipient;
  replayed: boolean;
}
